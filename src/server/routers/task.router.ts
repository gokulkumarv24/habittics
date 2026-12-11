import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { createTRPCRouter, protectedProcedure } from "@/server/trpc";
import {
  DATE_KEY_REGEX,
  addDaysToKey,
  dateKeyInTimezone,
  dateKeyToUtcDate,
  type DateKey,
} from "@/lib/dates";
import { isValidRule } from "@/lib/recurrence";
import { spawnNextOccurrence } from "@/server/services/tasks";

const dateKey = z.string().regex(DATE_KEY_REGEX, "Expected yyyy-MM-dd");
const status = z.enum(["TODO", "DOING", "DONE"]);
const MAX_TOP = 3;

const taskFields = {
  title: z.string().trim().min(1).max(200),
  notes: z.string().max(5000).nullable().optional(),
  priority: z.number().int().min(0).max(3).optional(),
  urgent: z.boolean().optional(),
  important: z.boolean().optional(),
  dueKey: dateKey.nullable().optional(),
  points: z.number().int().min(0).max(100).nullable().optional(),
  tags: z.array(z.string().max(24)).max(10).optional(),
  goalId: z.string().nullable().optional(),
  recurrence: z
    .string()
    .nullable()
    .optional()
    .refine((r) => r == null || isValidRule(r), "Invalid repeat rule"),
  checklist: z
    .array(z.object({ id: z.string().max(40), text: z.string().trim().min(1).max(300), done: z.boolean() }))
    .max(50)
    .optional(),
};

type DbClient = typeof import("@/server/db/client").db;

async function assertGoal(db: DbClient, userId: string, goalId?: string | null) {
  if (!goalId) return;
  const g = await db.goal.findFirst({ where: { id: goalId, userId }, select: { id: true } });
  if (!g) throw new TRPCError({ code: "BAD_REQUEST", message: "Goal not found" });
}

async function userTimezone(db: DbClient, userId: string) {
  return (await db.userSettings.findUnique({ where: { userId } }))?.timezone ?? "UTC";
}

const include = { goal: { select: { id: true, title: true, color: true } } } as const;

export const taskRouter = createTRPCRouter({
  list: protectedProcedure
    .input(
      z
        .object({
          goalId: z.string().optional(),
          includeDoneSince: dateKey.optional(), // DONE tasks completed on/after this day
        })
        .optional()
    )
    .query(async ({ ctx, input }) => {
      const userId = ctx.session.user.id!;
      const since = input?.includeDoneSince
        ? dateKeyToUtcDate(input.includeDoneSince)
        : new Date(Date.now() - 14 * 86_400_000);
      return ctx.db.task.findMany({
        where: {
          userId,
          goalId: input?.goalId,
          OR: [{ status: { not: "DONE" } }, { completedAt: { gte: since } }],
        },
        include,
        orderBy: [{ order: "asc" }, { createdAt: "asc" }],
        take: 500,
      });
    }),

  /** Due/overdue/starred tasks for a given day — powers the dashboard focus card. */
  today: protectedProcedure.input(z.object({ dateKey })).query(async ({ ctx, input }) => {
    const userId = ctx.session.user.id!;
    const day = dateKeyToUtcDate(input.dateKey);
    return ctx.db.task.findMany({
      where: {
        userId,
        OR: [
          { status: { not: "DONE" }, dueDate: { lte: day } },
          { status: { not: "DONE" }, topDate: day },
          { status: "DONE", OR: [{ dueDate: day }, { topDate: day }] },
        ],
      },
      include,
      orderBy: [{ priority: "desc" }, { dueDate: "asc" }, { order: "asc" }],
      take: 50,
    });
  }),

  create: protectedProcedure
    .input(z.object({ ...taskFields, status: status.optional(), topKey: dateKey.optional() }))
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.user.id!;
      await assertGoal(ctx.db, userId, input.goalId);
      const { dueKey, topKey, ...rest } = input;
      const min = await ctx.db.task.aggregate({ where: { userId }, _min: { order: true } });
      return ctx.db.task.create({
        data: {
          ...rest,
          userId,
          dueDate: dueKey ? dateKeyToUtcDate(dueKey) : null,
          topDate: topKey ? dateKeyToUtcDate(topKey) : null,
          order: (min._min.order ?? 0) - 1, // newest on top
          completedAt: input.status === "DONE" ? new Date() : null,
        },
        include,
      });
    }),

  update: protectedProcedure
    .input(z.object({ id: z.string(), ...taskFields, title: taskFields.title.optional() }))
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.user.id!;
      await assertGoal(ctx.db, userId, input.goalId);
      const { id, dueKey, ...rest } = input;
      const res = await ctx.db.task.updateMany({
        where: { id, userId },
        data: { ...rest, ...(dueKey !== undefined ? { dueDate: dueKey ? dateKeyToUtcDate(dueKey) : null } : {}) },
      });
      if (!res.count) throw new TRPCError({ code: "NOT_FOUND" });
      return ctx.db.task.findUnique({ where: { id }, include });
    }),

  /** Change column and/or position (Kanban drag, checkbox, matrix drop). */
  move: protectedProcedure
    .input(
      z.object({
        id: z.string(),
        status: status.optional(),
        order: z.number().optional(),
        urgent: z.boolean().optional(),
        important: z.boolean().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.user.id!;
      const task = await ctx.db.task.findFirst({ where: { id: input.id, userId } });
      if (!task) throw new TRPCError({ code: "NOT_FOUND" });
      const becameDone = input.status === "DONE" && task.status !== "DONE";
      const reopened = input.status && input.status !== "DONE" && task.status === "DONE";
      if (becameDone) await spawnNextOccurrence(ctx.db, task);
      return ctx.db.task.update({
        where: { id: task.id },
        data: {
          status: input.status,
          order: input.order,
          urgent: input.urgent,
          important: input.important,
          ...(becameDone ? { completedAt: new Date() } : reopened ? { completedAt: null } : {}),
        },
        include,
      });
    }),

  /** Star/unstar as one of the day's Top 3. */
  setTop: protectedProcedure
    .input(z.object({ id: z.string(), dateKey, on: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.user.id!;
      const day = dateKeyToUtcDate(input.dateKey);
      if (input.on) {
        const count = await ctx.db.task.count({ where: { userId, topDate: day, id: { not: input.id } } });
        if (count >= MAX_TOP) {
          throw new TRPCError({ code: "BAD_REQUEST", message: "Your Top 3 is full — unstar one first" });
        }
      }
      const res = await ctx.db.task.updateMany({
        where: { id: input.id, userId },
        data: { topDate: input.on ? day : null },
      });
      if (!res.count) throw new TRPCError({ code: "NOT_FOUND" });
      return { ok: true };
    }),

  delete: protectedProcedure.input(z.object({ id: z.string() })).mutation(async ({ ctx, input }) => {
    await ctx.db.task.deleteMany({ where: { id: input.id, userId: ctx.session.user.id! } });
    return { ok: true };
  }),

  /**
   * Weekly sprint: tasks due in the week, committed vs completed effort and a
   * burndown series (effort = points, or 1 per task when unestimated).
   */
  sprint: protectedProcedure
    .input(z.object({ weekStartKey: dateKey, todayKey: dateKey }))
    .query(async ({ ctx, input }) => {
      const userId = ctx.session.user.id!;
      const tz = await userTimezone(ctx.db, userId);
      const endKey = addDaysToKey(input.weekStartKey, 6);
      const tasks = await ctx.db.task.findMany({
        where: {
          userId,
          dueDate: { gte: dateKeyToUtcDate(input.weekStartKey), lte: dateKeyToUtcDate(endKey) },
        },
        include,
        orderBy: [{ status: "asc" }, { priority: "desc" }, { order: "asc" }],
      });

      const effort = (t: { points: number | null }) => t.points ?? 1;
      const committed = tasks.reduce((a, t) => a + effort(t), 0);
      const doneKey = (t: { completedAt: Date | null }) =>
        t.completedAt ? (dateKeyInTimezone(tz, t.completedAt) as DateKey) : null;

      const burndown = Array.from({ length: 7 }, (_, i) => {
        const key = addDaysToKey(input.weekStartKey, i);
        const burned = tasks
          .filter((t) => t.status === "DONE" && (doneKey(t) ?? "9999") <= key)
          .reduce((a, t) => a + effort(t), 0);
        return {
          dateKey: key,
          ideal: Math.round((committed - (committed * (i + 1)) / 7) * 10) / 10,
          remaining: key <= input.todayKey ? committed - burned : null,
        };
      });

      const completed = tasks.filter((t) => t.status === "DONE").reduce((a, t) => a + effort(t), 0);
      return {
        weekStartKey: input.weekStartKey,
        endKey,
        tasks,
        committed,
        completed,
        burndown,
        open: tasks.filter((t) => t.status !== "DONE").length,
      };
    }),

  /** Bulk-reschedule specific tasks to a day (daily shutdown: "move to tomorrow"). */
  reschedule: protectedProcedure
    .input(z.object({ ids: z.array(z.string()).min(1).max(100), toKey: dateKey }))
    .mutation(async ({ ctx, input }) => {
      const res = await ctx.db.task.updateMany({
        where: { id: { in: input.ids }, userId: ctx.session.user.id!, status: { not: "DONE" } },
        data: { dueDate: dateKeyToUtcDate(input.toKey) },
      });
      return { moved: res.count };
    }),

  /** Move unfinished tasks from one week to the same weekday next week (or a given day). */
  carryOver: protectedProcedure
    .input(z.object({ weekStartKey: dateKey, toKey: dateKey }))
    .mutation(async ({ ctx, input }) => {
      const res = await ctx.db.task.updateMany({
        where: {
          userId: ctx.session.user.id!,
          status: { not: "DONE" },
          dueDate: {
            gte: dateKeyToUtcDate(input.weekStartKey),
            lte: dateKeyToUtcDate(addDaysToKey(input.weekStartKey, 6)),
          },
        },
        data: { dueDate: dateKeyToUtcDate(input.toKey) },
      });
      return { moved: res.count };
    }),
});
