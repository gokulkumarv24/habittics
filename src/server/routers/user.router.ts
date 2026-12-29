import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { createTRPCRouter, protectedProcedure } from "@/server/trpc";
import { readPrefs } from "@/lib/notify";
import { updateStreak } from "@/server/services/habit-log";
import { preserveVacation, userTodayKey, vacationOf } from "@/server/services/habit-view";
import { addDaysToKey, DATE_KEY_REGEX, dateKeyToUtcDate } from "@/lib/dates";

const dateKeySchema = z.string().regex(DATE_KEY_REGEX, "Expected yyyy-MM-dd");

export const userRouter = createTRPCRouter({
  getProfile: protectedProcedure.query(async ({ ctx }) => {
    return ctx.db.user.findUnique({
      where: { id: ctx.session.user.id! },
      select: {
        id: true,
        name: true,
        email: true,
        image: true,
        createdAt: true,
      },
    });
  }),

  updateProfile: protectedProcedure
    .input(
      z.object({
        name: z.string().min(1).max(100).optional(),
        image: z.string().url().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      return ctx.db.user.update({
        where: { id: ctx.session.user.id! },
        data: input,
      });
    }),

  getSettings: protectedProcedure.query(async ({ ctx }) => {
    let settings = await ctx.db.userSettings.findUnique({
      where: { userId: ctx.session.user.id! },
    });
    if (!settings) {
      settings = await ctx.db.userSettings.create({
        data: { userId: ctx.session.user.id! },
      });
    }
    return settings;
  }),

  /** Marks the first-run welcome flow as finished (or skipped). */
  completeOnboarding: protectedProcedure.mutation(({ ctx }) =>
    ctx.db.userSettings.upsert({
      where: { userId: ctx.session.user.id! },
      update: { onboardedAt: new Date() },
      create: { userId: ctx.session.user.id!, onboardedAt: new Date() },
    })
  ),

  /** Full account data export — habits, logs, goals, plans, categories, settings. */
  exportData: protectedProcedure.query(async ({ ctx }) => {
    const userId = ctx.session.user.id!;
    const [profile, habits, goals, dayPlans, categories, settings, checkIns, weeklyReviews, focusSessions, tasks, ideas, planRepeats] = await Promise.all([
      ctx.db.user.findUnique({
        where: { id: userId },
        select: { name: true, email: true, createdAt: true },
      }),
      ctx.db.habit.findMany({
        where: { userId },
        include: { logs: { orderBy: { date: "asc" } }, streak: true, category: true },
        orderBy: { order: "asc" },
      }),
      ctx.db.goal.findMany({
        where: { userId },
        include: { actions: { orderBy: { order: "asc" } }, category: true },
        orderBy: { createdAt: "asc" },
      }),
      ctx.db.dayPlan.findMany({
        where: { userId },
        include: { items: { orderBy: { order: "asc" } } },
        orderBy: { date: "asc" },
      }),
      ctx.db.category.findMany({ where: { userId }, orderBy: { order: "asc" } }),
      ctx.db.userSettings.findUnique({ where: { userId } }),
      ctx.db.dailyCheckIn.findMany({ where: { userId }, orderBy: { date: "asc" } }),
      ctx.db.weeklyReview.findMany({ where: { userId }, orderBy: { weekStart: "asc" } }),
      ctx.db.focusSession.findMany({ where: { userId }, orderBy: { createdAt: "asc" } }),
      ctx.db.task.findMany({ where: { userId }, orderBy: { createdAt: "asc" } }),
      ctx.db.idea.findMany({ where: { userId }, orderBy: { createdAt: "asc" } }),
      ctx.db.planRepeat.findMany({ where: { userId } }),
    ]);

    return {
      exportedAt: new Date().toISOString(),
      profile,
      habits,
      goals,
      dayPlans,
      categories,
      settings,
      checkIns,
      weeklyReviews,
      focusSessions,
      tasks,
      ideas,
      planRepeats,
    };
  }),

  updateSettings: protectedProcedure
    .input(
      z.object({
        theme: z.string().optional(),
        timezone: z.string().optional(),
        weekStartDay: z.number().min(0).max(6).optional(),
        reminderTime: z.string().optional(),
        emailNotify: z.boolean().optional(),
        pushNotify: z.boolean().optional(),
        language: z.string().optional(),
        /** Which notifications, how early, quiet hours; unknown values fall back to the defaults */
        notify: z.record(z.string(), z.union([z.boolean(), z.number(), z.string().max(5)])).transform((v) => ({ ...readPrefs(v) })).optional(),
        /** Vacation mode: scheduled days inside [start, until] are forgiven. */
        vacationStart: dateKeySchema.nullable().optional(),
        vacationUntil: dateKeySchema.nullable().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const { vacationStart, vacationUntil, ...rest } = input;
      const vacationData = {
        ...(vacationStart !== undefined && {
          vacationStart: vacationStart ? dateKeyToUtcDate(vacationStart) : null,
        }),
        ...(vacationUntil !== undefined && {
          vacationUntil: vacationUntil ? dateKeyToUtcDate(vacationUntil) : null,
        }),
      };
      const userId = ctx.session.user.id!;
      const before = await ctx.db.userSettings.findUnique({ where: { userId } });
      const old = vacationOf(before);
      const merged = { vacationStart: before?.vacationStart ?? null, vacationUntil: before?.vacationUntil ?? null, ...vacationData };
      const next = vacationOf(merged);
      const vacationChanged = old?.start !== next?.start || old?.until !== next?.until;
      if (vacationChanged && next) {
        if (next.until < next.start) throw new TRPCError({ code: "BAD_REQUEST", message: "The vacation must end on or after the day it starts" });
        if (next.until > addDaysToKey(next.start, 366)) throw new TRPCError({ code: "BAD_REQUEST", message: "A vacation can be up to one year" });
      }

      const todayKey = await userTodayKey(ctx.db, userId);
      if (vacationChanged) await preserveVacation(ctx.db, userId, old, next, todayKey);
      const saved = await ctx.db.userSettings.upsert({
        where: { userId },
        update: { ...rest, ...vacationData },
        create: { userId, ...rest, ...vacationData },
      });
      if (vacationChanged || (rest.weekStartDay !== undefined && rest.weekStartDay !== before?.weekStartDay)) {
        const habits = await ctx.db.habit.findMany({ where: { userId, isArchived: false }, select: { id: true } });
        for (const h of habits) await updateStreak(ctx.db, h.id, todayKey);
      }
      return saved;
    }),
});
