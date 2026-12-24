import { z } from "zod";
import { createTRPCRouter, protectedProcedure } from "@/server/trpc";
import { makeScheduler } from "@/server/services/schedule";
import { userTodayKey, vacationOf } from "@/server/services/habit-view";
import { isOnVacationKey } from "@/lib/streak";
import {
  DATE_KEY_REGEX,
  addDaysToKey,
  dateKeyToUtcDate,
  utcDateToKey,
  type DateKey,
} from "@/lib/dates";
import { getGardenStats } from "@/server/services/garden";
import { addHabitMinutes } from "@/server/services/habit-log";
import { spawnNextOccurrence } from "@/server/services/tasks";

const dateKeySchema = z.string().regex(DATE_KEY_REGEX, "Expected yyyy-MM-dd");

/** Mood check-ins + journal, with mood ↔ habit insights. */
export const checkInRouter = createTRPCRouter({
  get: protectedProcedure
    .input(z.object({ dateKey: dateKeySchema }))
    .query(({ ctx, input }) =>
      ctx.db.dailyCheckIn.findUnique({
        where: {
          userId_date: { userId: ctx.session.user.id!, date: dateKeyToUtcDate(input.dateKey) },
        },
      })
    ),

  upsert: protectedProcedure
    .input(
      z.object({
        dateKey: dateKeySchema,
        mood: z.number().int().min(1).max(5),
        energy: z.number().int().min(1).max(5).nullable().optional(),
        note: z.string().max(2000).nullable().optional(),
        tags: z.array(z.string().max(24)).max(8).optional(),
      })
    )
    .mutation(({ ctx, input }) => {
      const userId = ctx.session.user.id!;
      const date = dateKeyToUtcDate(input.dateKey);
      const data = {
        mood: input.mood,
        energy: input.energy ?? null,
        note: input.note ?? null,
        tags: input.tags ?? [],
      };
      return ctx.db.dailyCheckIn.upsert({
        where: { userId_date: { userId, date } },
        update: data,
        create: { userId, date, ...data },
      });
    }),

  list: protectedProcedure
    .input(z.object({ endKey: dateKeySchema, days: z.number().int().min(1).max(366).default(60) }))
    .query(({ ctx, input }) =>
      ctx.db.dailyCheckIn.findMany({
        where: {
          userId: ctx.session.user.id!,
          date: {
            gte: dateKeyToUtcDate(addDaysToKey(input.endKey, -(input.days - 1))),
            lte: dateKeyToUtcDate(input.endKey),
          },
        },
        orderBy: { date: "desc" },
      })
    ),

  /**
   * For each habit: average mood on days it was completed vs scheduled-but-missed.
   * Only habits with ≥3 samples on each side are reported, to avoid noise.
   */
  insights: protectedProcedure
    .input(z.object({ endKey: dateKeySchema }))
    .query(async ({ ctx, input }) => {
      const userId = ctx.session.user.id!;
      const scheduledFor = await makeScheduler(ctx.db, userId);
      const startKey = addDaysToKey(input.endKey, -89);
      const range = { gte: dateKeyToUtcDate(startKey), lte: dateKeyToUtcDate(input.endKey) };

      const [checkIns, habits] = await Promise.all([
        ctx.db.dailyCheckIn.findMany({ where: { userId, date: range } }),
        ctx.db.habit.findMany({
          where: { userId, isArchived: false, kind: { not: "QUIT" } },
          include: { logs: { where: { date: range } } },
        }),
      ]);

      const moodByKey = new Map<DateKey, number>(
        checkIns.map((c) => [utcDateToKey(new Date(c.date)), c.mood])
      );
      const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

      const results = [];
      for (const habit of habits) {
        const doneKeys = new Set(
          habit.logs.filter((l) => l.completed).map((l) => utcDateToKey(new Date(l.date)))
        );
        const skippedKeys = new Set(
          habit.logs.filter((l) => l.skipped).map((l) => utcDateToKey(new Date(l.date)))
        );
        const withMood: number[] = [];
        const withoutMood: number[] = [];
        for (const [key, mood] of moodByKey) {
          if (!scheduledFor(habit, key)) continue;
          if (skippedKeys.has(key)) continue;
          (doneKeys.has(key) ? withMood : withoutMood).push(mood);
        }
        if (withMood.length >= 3 && withoutMood.length >= 3) {
          const diff = avg(withMood) - avg(withoutMood);
          results.push({
            habitId: habit.id,
            title: habit.title,
            color: habit.color,
            moodWhenDone: Math.round(avg(withMood) * 10) / 10,
            moodWhenMissed: Math.round(avg(withoutMood) * 10) / 10,
            diff: Math.round(diff * 10) / 10,
            samples: withMood.length + withoutMood.length,
          });
        }
      }
      results.sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));

      return {
        averageMood: checkIns.length ? Math.round(avg(checkIns.map((c) => c.mood)) * 10) / 10 : null,
        checkInCount: checkIns.length,
        correlations: results.slice(0, 6),
      };
    }),
});

/** Weekly review: recap of a week + reflection. */
export const reviewRouter = createTRPCRouter({
  getWeek: protectedProcedure
    .input(z.object({ weekStartKey: dateKeySchema }))
    .query(async ({ ctx, input }) => {
      const userId = ctx.session.user.id!;
      const scheduledFor = await makeScheduler(ctx.db, userId);
      const endKey = addDaysToKey(input.weekStartKey, 6);
      const vacation = vacationOf(await ctx.db.userSettings.findUnique({ where: { userId } }));
      const todayKey = await userTodayKey(ctx.db, userId);
      const range = {
        gte: dateKeyToUtcDate(input.weekStartKey),
        lte: dateKeyToUtcDate(endKey),
      };

      const [habits, checkIns, focus, review, goalsDone, tasksCompleted] = await Promise.all([
        ctx.db.habit.findMany({
          where: { userId, isArchived: false },
          include: { logs: { where: { date: range } }, streak: true },
        }),
        ctx.db.dailyCheckIn.findMany({ where: { userId, date: range } }),
        ctx.db.focusSession.aggregate({ where: { userId, date: range }, _sum: { minutes: true } }),
        ctx.db.weeklyReview.findUnique({
          where: { userId_weekStart: { userId, weekStart: dateKeyToUtcDate(input.weekStartKey) } },
        }),
        ctx.db.goal.count({
          where: { userId, status: "COMPLETED", updatedAt: { gte: range.gte, lte: new Date(`${endKey}T23:59:59Z`) } },
        }),
        ctx.db.task.count({
          where: { userId, status: "DONE", completedAt: { gte: range.gte, lte: new Date(`${endKey}T23:59:59Z`) } },
        }),
      ]);

      let scheduled = 0;
      let completed = 0;
      const perHabit = habits
        .filter((h) => h.kind !== "QUIT")
        .map((h) => ({
          ...h,
          weekOpen: Array.from({ length: 7 }, (_, i) => addDaysToKey(input.weekStartKey, i)).filter(
            (k) => k <= todayKey && k >= utcDateToKey(h.startDate) && !isOnVacationKey(k, vacation) && !h.logs.some((l) => l.skipped && utcDateToKey(l.date) === k)
          ).length,
        }))
        .map((h) => {
          let s = 0;
          let c = 0;
          for (let i = 0; i < 7; i++) {
            const key = addDaysToKey(input.weekStartKey, i);
            if (!scheduledFor(h, key)) continue;
            const log = h.logs.find((l) => utcDateToKey(new Date(l.date)) === key);
            if (log?.skipped) continue;
            s++;
            if (log?.completed) c++;
          }
          if (h.weeklyTarget && (s > 0 || h.weekOpen > 0)) {
            // Measured against the week's target, shrunk for days off or before it existed
            s = Math.max(c, Math.floor((h.weeklyTarget * h.weekOpen) / 7));
          }
          scheduled += s;
          completed += c;
          return { id: h.id, title: h.title, color: h.color, scheduled: s, completed: c, rate: s ? Math.round((c / s) * 100) : 0 };
        })
        .filter((h) => h.scheduled > 0)
        .sort((a, b) => b.rate - a.rate);

      const moods = checkIns.map((c) => c.mood);
      return {
        weekStartKey: input.weekStartKey,
        endKey,
        completionRate: scheduled ? Math.round((completed / scheduled) * 100) : 0,
        completed,
        scheduled,
        best: perHabit[0] ?? null,
        needsLove: perHabit.length > 1 ? perHabit[perHabit.length - 1] : null,
        perHabit,
        averageMood: moods.length ? Math.round((moods.reduce((a, b) => a + b, 0) / moods.length) * 10) / 10 : null,
        focusMinutes: focus._sum.minutes ?? 0,
        goalsCompleted: goalsDone,
        tasksCompleted,
        quitHabits: habits
          .filter((h) => h.kind === "QUIT")
          .map((h) => ({ id: h.id, title: h.title, slips: h.logs.filter((l) => l.slipped).length })),
        review,
      };
    }),

  save: protectedProcedure
    .input(
      z.object({
        weekStartKey: dateKeySchema,
        rating: z.number().int().min(1).max(5).nullable().optional(),
        wins: z.string().max(2000).nullable().optional(),
        challenges: z.string().max(2000).nullable().optional(),
        nextFocus: z.string().max(2000).nullable().optional(),
      })
    )
    .mutation(({ ctx, input }) => {
      const userId = ctx.session.user.id!;
      const { weekStartKey, ...rest } = input;
      const weekStart = dateKeyToUtcDate(weekStartKey);
      return ctx.db.weeklyReview.upsert({
        where: { userId_weekStart: { userId, weekStart } },
        update: rest,
        create: { userId, weekStart, ...rest },
      });
    }),

  hasReviewed: protectedProcedure
    .input(z.object({ weekStartKey: dateKeySchema }))
    .query(async ({ ctx, input }) => {
      const r = await ctx.db.weeklyReview.findUnique({
        where: {
          userId_weekStart: {
            userId: ctx.session.user.id!,
            weekStart: dateKeyToUtcDate(input.weekStartKey),
          },
        },
        select: { id: true },
      });
      return !!r;
    }),
});

/** Focus timer sessions (Pomodoro). */
export const focusRouter = createTRPCRouter({
  complete: protectedProcedure
    .input(
      z.object({
        minutes: z.number().int().min(1).max(240),
        dateKey: dateKeySchema,
        todayKey: dateKeySchema,
        habitId: z.string().optional(),
        planItemId: z.string().optional(),
        taskId: z.string().optional(),
        label: z.string().max(100).optional(),
        completePlanItem: z.boolean().default(false),
        completeTask: z.boolean().default(false),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.user.id!;
      const session = await ctx.db.focusSession.create({
        data: {
          userId,
          minutes: input.minutes,
          date: dateKeyToUtcDate(input.dateKey),
          habitId: input.habitId,
          planItemId: input.planItemId,
          taskId: input.taskId,
          label: input.label,
        },
      });

      if (input.taskId) {
        const task = await ctx.db.task.findFirst({ where: { id: input.taskId, userId } });
        if (task && input.completeTask && task.status !== "DONE") await spawnNextOccurrence(ctx.db, task);
        await ctx.db.task.updateMany({
          where: { id: input.taskId, userId },
          data: {
            spentMinutes: { increment: input.minutes },
            ...(input.completeTask ? { status: "DONE", completedAt: new Date() } : { status: "DOING" }),
          },
        });
      }

      let habitResult = null;
      if (input.habitId) {
        habitResult = await addHabitMinutes(
          ctx.db, userId, input.habitId, input.dateKey, input.todayKey, input.minutes
        );
      }
      if (input.planItemId && input.completePlanItem) {
        await ctx.db.dayPlanItem.updateMany({
          where: { id: input.planItemId, dayPlan: { userId } },
          data: { completed: true, completedAt: new Date() },
        });
      }
      return { session, habit: habitResult };
    }),

  today: protectedProcedure
    .input(z.object({ dateKey: dateKeySchema }))
    .query(async ({ ctx, input }) => {
      const sessions = await ctx.db.focusSession.findMany({
        where: { userId: ctx.session.user.id!, date: dateKeyToUtcDate(input.dateKey) },
        include: { habit: { select: { title: true, color: true } } },
        orderBy: { createdAt: "desc" },
      });
      return {
        sessions,
        totalMinutes: sessions.reduce((a, s) => a + s.minutes, 0),
      };
    }),
});

export const gardenRouter = createTRPCRouter({
  stats: protectedProcedure.query(({ ctx }) => getGardenStats(ctx.db, ctx.session.user.id!)),
});
