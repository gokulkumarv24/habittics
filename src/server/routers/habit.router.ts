import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { createTRPCRouter, protectedProcedure } from "@/server/trpc";
import { ARCHETYPES } from "@/lib/characters";

const ARCHETYPE_IDS: string[] = ARCHETYPES.map((a) => a.id);
import { DATE_KEY_REGEX, dateKeyToUtcDate, localDateKey } from "@/lib/dates";
import { isSpeciesUnlocked } from "@/lib/garden";
import { setHabitLog, updateStreak } from "@/server/services/habit-log";
import { getHabitViews, userTodayKey, vacationOf } from "@/server/services/habit-view";
import { getGardenStats } from "@/server/services/garden";

const dateKeySchema = z.string().regex(DATE_KEY_REGEX, "Expected yyyy-MM-dd");

export const habitRouter = createTRPCRouter({
  getAll: protectedProcedure
    .input(
      z.object({
        includeArchived: z.boolean().default(false),
        categoryId: z.string().optional(),
        todayOnly: z.boolean().default(false),
        // The client's local calendar date; falls back to the server's.
        dateKey: dateKeySchema.optional(),
      }).optional()
    )
    .query(async ({ ctx, input }) => {
      const userId = ctx.session.user.id!;
      const todayKey = input?.dateKey ?? localDateKey();
      const views = await getHabitViews(ctx.db, userId, todayKey, {
        isArchived: input?.includeArchived ? undefined : false,
        categoryId: input?.categoryId || undefined,
      });
      return input?.todayOnly ? views.filter((h) => h.kind === "QUIT" || h.dueToday) : views;
    }),

  getById: protectedProcedure
    .input(z.object({ id: z.string() }))
    .query(async ({ ctx, input }) => {
      const habit = await ctx.db.habit.findFirst({
        where: { id: input.id, userId: ctx.session.user.id! },
        include: {
          category: true,
          streak: true,
          stackAfter: { select: { id: true, title: true } },
          stackedNext: { select: { id: true, title: true }, where: { isArchived: false } },
          logs: { orderBy: { date: "desc" }, take: 120 },
        },
      });
      if (!habit) throw new TRPCError({ code: "NOT_FOUND", message: "Habit not found" });
      const [settings, [view]] = await Promise.all([
        ctx.db.userSettings.findUnique({ where: { userId: habit.userId } }),
        getHabitViews(ctx.db, habit.userId, await userTodayKey(ctx.db, habit.userId), { id: habit.id }),
      ]);
      return { ...habit, streak: view.streak, streakDays: view.streakDays, momentum: view.momentum, vacation: vacationOf(settings) };
    }),

  create: protectedProcedure
    .input(
      z.object({
        title: z.string().min(1).max(100),
        description: z.string().max(500).optional(),
        icon: z.string().default("check-circle"),
        color: z.string().default("#10b981"),
        frequency: z.enum(["DAILY", "WEEKDAYS", "WEEKENDS", "CUSTOM"]).default("DAILY"),
        customDays: z.array(z.number().min(0).max(6)).default([]),
        targetPerDay: z.number().min(1).default(1),
        weeklyTarget: z.number().int().min(1).max(7).nullable().optional(),
        unit: z.string().optional(),
        reminderTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
        scheduledTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
        categoryId: z.string().optional(),
        startDate: z.date().optional(),
        kind: z.enum(["BUILD", "QUIT", "TIMER"]).default("BUILD"),
        plantSpecies: z.string().default("sprout"),
        stackAfterId: z.string().optional(),
        cue: z.string().trim().max(120).optional(),
        archetype: z.string().max(20).optional().refine((v) => !v || ARCHETYPE_IDS.includes(v), "Unknown character"),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.user.id!;
      await assertHabitExtras(ctx.db, userId, input.plantSpecies, input.stackAfterId);
      const maxOrder = await ctx.db.habit.aggregate({
        where: { userId },
        _max: { order: true },
      });

      const habit = await ctx.db.habit.create({
        data: {
          ...input,
          userId,
          order: (maxOrder._max.order ?? 0) + 1,
        },
      });

      // Create initial streak record
      await ctx.db.habitStreak.create({
        data: { habitId: habit.id },
      });

      return habit;
    }),

  update: protectedProcedure
    .input(
      z.object({
        id: z.string(),
        title: z.string().min(1).max(100).optional(),
        description: z.string().max(500).optional(),
        icon: z.string().optional(),
        color: z.string().optional(),
        frequency: z.enum(["DAILY", "WEEKDAYS", "WEEKENDS", "CUSTOM"]).optional(),
        customDays: z.array(z.number().min(0).max(6)).optional(),
        targetPerDay: z.number().min(1).optional(),
        weeklyTarget: z.number().int().min(1).max(7).nullable().optional(),
        unit: z.string().optional(),
        reminderTime: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),
        scheduledTime: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),
        categoryId: z.string().nullable().optional(),
        kind: z.enum(["BUILD", "QUIT", "TIMER"]).optional(),
        plantSpecies: z.string().optional(),
        stackAfterId: z.string().nullable().optional(),
        cue: z.string().trim().max(120).nullable().optional(),
        archetype: z.string().max(20).nullable().optional().refine((v) => !v || ARCHETYPE_IDS.includes(v), "Unknown character"),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const { id, ...data } = input;
      if (data.stackAfterId === id) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "A habit can't stack after itself" });
      }
      await assertHabitExtras(ctx.db, ctx.session.user.id!, data.plantSpecies, data.stackAfterId);
      const userId = ctx.session.user.id!;
      const before = await ctx.db.habit.findFirst({ where: { id, userId }, include: { streak: true } });
      if (!before) throw new TRPCError({ code: "NOT_FOUND", message: "Habit not found" });
      const habit = await ctx.db.habit.update({ where: { id, userId }, data });

      const rescheduled =
        before.weeklyTarget !== habit.weeklyTarget || before.frequency !== habit.frequency || before.kind !== habit.kind || before.customDays.join() !== habit.customDays.join();
      if (rescheduled) {
        // Records are kept in the habit's own unit: convert days <-> weeks when it changes
        const was = !!before.weeklyTarget, now = !!habit.weeklyTarget;
        if (before.streak && was !== now) {
          const longest = before.streak.longestStreak;
          await ctx.db.habitStreak.update({ where: { habitId: id }, data: { longestStreak: now ? Math.floor(longest / 7) : longest * 7 } });
        }
        await updateStreak(ctx.db, id, await userTodayKey(ctx.db, userId));
      }
      return habit;
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      return ctx.db.habit.update({
        where: { id: input.id, userId: ctx.session.user.id! },
        data: { isArchived: true },
      });
    }),

  /** Legacy toggle, kept for older cached clients. Prefer `setLog`. */
  toggleComplete: protectedProcedure
    .input(
      z.object({
        habitId: z.string(),
        dateKey: dateKeySchema,
        todayKey: dateKeySchema.optional(),
        value: z.number().optional(),
        note: z.string().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.user.id!;
      const existing = await ctx.db.habitLog.findFirst({
        where: { habitId: input.habitId, date: dateKeyToUtcDate(input.dateKey), habit: { userId } },
      });
      return setHabitLog(ctx.db, userId, {
        ...input,
        status: existing?.completed ? "none" : "done",
      });
    }),

  /** Idempotent: set a day's log to an explicit state (offline-queue safe). */
  setLog: protectedProcedure
    .input(
      z.object({
        habitId: z.string(),
        dateKey: dateKeySchema,
        todayKey: dateKeySchema.optional(),
        status: z.enum(["done", "skipped", "slipped", "none"]),
        value: z.number().int().min(0).max(100000).optional(),
        note: z.string().max(500).optional(),
      })
    )
    .mutation(({ ctx, input }) => setHabitLog(ctx.db, ctx.session.user.id!, input)),

  restore: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(({ ctx, input }) =>
      ctx.db.habit.update({
        where: { id: input.id, userId: ctx.session.user.id! },
        data: { isArchived: false },
      })
    ),

  getLogsForRange: protectedProcedure
    .input(
      z.object({
        habitId: z.string(),
        startKey: dateKeySchema,
        endKey: dateKeySchema,
      })
    )
    .query(async ({ ctx, input }) => {
      const habit = await ctx.db.habit.findFirst({
        where: { id: input.habitId, userId: ctx.session.user.id! },
      });
      if (!habit) throw new TRPCError({ code: "NOT_FOUND", message: "Habit not found" });

      return ctx.db.habitLog.findMany({
        where: {
          habitId: input.habitId,
          date: {
            gte: dateKeyToUtcDate(input.startKey),
            lte: dateKeyToUtcDate(input.endKey),
          },
        },
        orderBy: { date: "asc" },
      });
    }),
});

type DbClient = typeof import("@/server/db/client").db;

/** Validates species unlocks and that a stack anchor belongs to the user. */
async function assertHabitExtras(
  db: DbClient,
  userId: string,
  plantSpecies?: string,
  stackAfterId?: string | null
) {
  if (plantSpecies && plantSpecies !== "sprout") {
    const { level } = await getGardenStats(db, userId);
    if (!isSpeciesUnlocked(plantSpecies, level)) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "That plant species isn't unlocked yet" });
    }
  }
  if (stackAfterId) {
    const anchor = await db.habit.findFirst({ where: { id: stackAfterId, userId } });
    if (!anchor) throw new TRPCError({ code: "BAD_REQUEST", message: "Stack anchor not found" });
  }
}
