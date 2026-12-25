import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { createTRPCRouter, protectedProcedure } from "@/server/trpc";
import { addDaysToKey, DATE_KEY_REGEX, dateKeyToUtcDate, localDateKey, utcDateToKey } from "@/lib/dates";
import { isValidRule } from "@/lib/recurrence";
import { clearFuture, ensurePlan, getPlan, getReality, getRhythm } from "@/server/services/planner";

const dateKeySchema = z.string().regex(DATE_KEY_REGEX, "Expected yyyy-MM-dd");
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const MAX_REPEATS = 50;

export const dayPlanRouter = createTRPCRouter({
  // Get or create plan for a specific date
  getByDate: protectedProcedure
    .input(z.object({ date: dateKeySchema }))
    .query(({ ctx, input }) => getPlan(ctx.db, ctx.session.user.id!, input.date)),

  // Update day note/intention
  updateNote: protectedProcedure
    .input(z.object({ date: dateKeySchema, note: z.string().max(500) }))
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.user.id!;
      const date = dateKeyToUtcDate(input.date);

      return ctx.db.dayPlan.upsert({
        where: { userId_date: { userId, date } },
        create: { userId, date, note: input.note },
        update: { note: input.note },
      });
    }),

  // Add an item to the day plan
  addItem: protectedProcedure
    .input(
      z.object({
        date: dateKeySchema,
        title: z.string().min(1).max(200),
        description: z.string().max(500).optional(),
        startTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
        endTime: z.string().regex(/^\d{2}:\d{2}$/).optional(),
        priority: z.number().min(0).max(2).default(0),
        color: z.string().default("#10b981"),
        taskId: z.string().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.user.id!;
      const date = dateKeyToUtcDate(input.date);
      if (input.taskId) {
        const t = await ctx.db.task.findFirst({ where: { id: input.taskId, userId }, select: { id: true } });
        if (!t) throw new TRPCError({ code: "NOT_FOUND", message: "Task not found" });
      }

      // Ensure day plan exists
      const plan = await ctx.db.dayPlan.upsert({
        where: { userId_date: { userId, date } },
        create: { userId, date },
        update: {},
      });

      const maxOrder = await ctx.db.dayPlanItem.aggregate({
        where: { dayPlanId: plan.id },
        _max: { order: true },
      });

      return ctx.db.dayPlanItem.create({
        data: {
          dayPlanId: plan.id,
          title: input.title,
          description: input.description,
          startTime: input.startTime,
          endTime: input.endTime,
          priority: input.priority,
          color: input.color,
          taskId: input.taskId,
          order: (maxOrder._max.order ?? 0) + 1,
        },
      });
    }),

  /** Add several items at once (multi-line quick add, templates, auto-plan). */
  addItems: protectedProcedure
    .input(
      z.object({
        date: dateKeySchema,
        items: z
          .array(
            z.object({
              title: z.string().trim().min(1).max(200),
              startTime: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),
              endTime: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),
              priority: z.number().min(0).max(2).default(0),
              color: z.string().max(20).default("#10b981"),
              taskId: z.string().optional(),
            })
          )
          .min(1)
          .max(50),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.user.id!;
      const date = dateKeyToUtcDate(input.date);
      const plan = await ctx.db.dayPlan.upsert({ where: { userId_date: { userId, date } }, create: { userId, date }, update: {} });
      const max = (await ctx.db.dayPlanItem.aggregate({ where: { dayPlanId: plan.id }, _max: { order: true } }))._max.order ?? 0;
      const taskIds = input.items.map((i) => i.taskId).filter(Boolean) as string[];
      const owned = taskIds.length
        ? new Set((await ctx.db.task.findMany({ where: { id: { in: taskIds }, userId }, select: { id: true } })).map((t) => t.id))
        : new Set<string>();
      const res = await ctx.db.dayPlanItem.createMany({
        data: input.items.map((i, idx) => ({
          dayPlanId: plan.id,
          title: i.title,
          startTime: i.startTime ?? null,
          endTime: i.endTime ?? null,
          priority: i.priority,
          color: i.color,
          taskId: i.taskId && owned.has(i.taskId) ? i.taskId : null,
          order: max + idx + 1,
        })),
      });
      return { created: res.count };
    }),

  /** Copy unfinished items from one day to another (e.g. yesterday → today). */
  carryOver: protectedProcedure
    .input(z.object({ fromDate: dateKeySchema, toDate: dateKeySchema }))
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.user.id!;
      const from = await ctx.db.dayPlan.findUnique({
        where: { userId_date: { userId, date: dateKeyToUtcDate(input.fromDate) } },
        include: { items: { where: { completed: false, repeatId: null } } }, // repeating blocks come back by themselves
      });
      if (!from?.items.length) return { moved: 0 };
      const to = await ctx.db.dayPlan.upsert({
        where: { userId_date: { userId, date: dateKeyToUtcDate(input.toDate) } },
        create: { userId, date: dateKeyToUtcDate(input.toDate) },
        update: {},
      });
      await ctx.db.dayPlanItem.updateMany({ where: { id: { in: from.items.map((i) => i.id) } }, data: { dayPlanId: to.id } });
      return { moved: from.items.length };
    }),

  listTemplates: protectedProcedure.query(({ ctx }) =>
    ctx.db.planTemplate.findMany({ where: { userId: ctx.session.user.id! }, orderBy: { createdAt: "asc" } })
  ),

  /** Save a day's items as a reusable template ("Workday", "Weekend"…). */
  saveTemplate: protectedProcedure
    .input(z.object({ name: z.string().trim().min(1).max(40), date: dateKeySchema }))
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.user.id!;
      const plan = await ctx.db.dayPlan.findUnique({
        where: { userId_date: { userId, date: dateKeyToUtcDate(input.date) } },
        include: { items: { where: { repeatId: null }, orderBy: [{ startTime: "asc" }, { order: "asc" }] } }, // repeating blocks appear by themselves
      });
      if (!plan?.items.length) throw new TRPCError({ code: "BAD_REQUEST", message: "Plan some items first" });
      if ((await ctx.db.planTemplate.count({ where: { userId } })) >= 20) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "You can keep up to 20 templates" });
      }
      return ctx.db.planTemplate.create({
        data: {
          userId,
          name: input.name,
          items: plan.items.map((i) => ({ title: i.title, startTime: i.startTime, endTime: i.endTime, priority: i.priority, color: i.color })),
        },
      });
    }),

  deleteTemplate: protectedProcedure.input(z.object({ id: z.string() })).mutation(async ({ ctx, input }) => {
    await ctx.db.planTemplate.deleteMany({ where: { id: input.id, userId: ctx.session.user.id! } });
    return { ok: true };
  }),

  // Toggle item completion
  toggleItem: protectedProcedure
    .input(z.object({ itemId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const item = await ctx.db.dayPlanItem.findFirst({
        where: { id: input.itemId },
        include: { dayPlan: true },
      });
      if (!item || item.dayPlan.userId !== ctx.session.user.id) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Item not found" });
      }

      const updated = await ctx.db.dayPlanItem.update({
        where: { id: input.itemId },
        data: {
          completed: !item.completed,
          completedAt: !item.completed ? new Date() : null,
        },
      });
      // A block scheduled from a task completes (or reopens) that task too.
      if (item.taskId) {
        await ctx.db.task.updateMany({
          where: { id: item.taskId, userId: ctx.session.user.id! },
          data: updated.completed ? { status: "DONE", completedAt: new Date() } : { status: "TODO", completedAt: null },
        });
      }
      return updated;
    }),

  // Update an item
  updateItem: protectedProcedure
    .input(
      z.object({
        itemId: z.string(),
        title: z.string().min(1).max(200).optional(),
        description: z.string().max(500).optional(),
        startTime: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),
        endTime: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),
        priority: z.number().min(0).max(2).optional(),
        color: z.string().optional(),
        /** Also change this repeating block on later days */
        future: z.boolean().default(false),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const { itemId, future, ...data } = input;
      const item = await ctx.db.dayPlanItem.findFirst({
        where: { id: itemId },
        include: { dayPlan: true },
      });
      if (!item || item.dayPlan.userId !== ctx.session.user.id) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Item not found" });
      }

      if (future && item.repeatId) {
        const { description: _, ...rule } = data;
        await ctx.db.planRepeat.updateMany({ where: { id: item.repeatId, userId: ctx.session.user.id! }, data: rule });
        await ctx.db.dayPlanItem.updateMany({ where: { repeatId: item.repeatId, completed: false, dayPlan: { userId: ctx.session.user.id!, date: { gt: item.dayPlan.date } } }, data: rule });
      }
      return ctx.db.dayPlanItem.update({ where: { id: itemId }, data });
    }),

  /** Makes a block repeat, changes how it repeats, or stops it (rule: null). Earlier days stay as they are. */
  setRepeat: protectedProcedure
    .input(z.object({ itemId: z.string(), rule: z.string().max(40).nullable() }))
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.user.id!;
      if (input.rule !== null && !isValidRule(input.rule)) throw new TRPCError({ code: "BAD_REQUEST", message: "Unknown repeat" });
      const item = await ctx.db.dayPlanItem.findFirst({ where: { id: input.itemId, dayPlan: { userId } }, include: { dayPlan: true } });
      if (!item) throw new TRPCError({ code: "NOT_FOUND", message: "Item not found" });
      const day = utcDateToKey(item.dayPlan.date);
      if (item.repeatId) {
        if (input.rule) await ctx.db.planRepeat.update({ where: { id: item.repeatId }, data: { rule: input.rule, startDate: item.dayPlan.date, endDate: null } });
        else await ctx.db.planRepeat.update({ where: { id: item.repeatId }, data: { endDate: item.dayPlan.date } });
        await clearFuture(ctx.db, userId, item.repeatId, day);
        if (!input.rule) await ctx.db.dayPlanItem.update({ where: { id: item.id }, data: { repeatId: null } });
        return { ok: true };
      }
      if (!input.rule) return { ok: true };
      if ((await ctx.db.planRepeat.count({ where: { userId, endDate: null } })) >= MAX_REPEATS) throw new TRPCError({ code: "BAD_REQUEST", message: `You can keep up to ${MAX_REPEATS} repeating blocks` });
      await ctx.db.$transaction(async (tx) => {
        const r = await tx.planRepeat.create({
          data: { userId, title: item.title, startTime: item.startTime, endTime: item.endTime, priority: item.priority, color: item.color, rule: input.rule!, startDate: item.dayPlan.date },
        });
        await tx.dayPlanItem.update({ where: { id: item.id }, data: { repeatId: r.id } });
        await tx.dayPlan.update({ where: { id: item.dayPlanId }, data: { repeatsApplied: { push: r.id } } });
      });
      return { ok: true };
    }),

  /** Moves several blocks at once: drag, "+15 min" and "Fix my day". */
  rearrange: protectedProcedure
    .input(
      z.object({
        date: dateKeySchema,
        moves: z.array(z.object({ id: z.string(), startTime: hhmm, endTime: hhmm }).refine((m) => m.endTime > m.startTime, "End must be after start")).max(100),
        tomorrow: z.array(z.string()).max(100).default([]),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.user.id!;
      const mine = { dayPlan: { userId, date: dateKeyToUtcDate(input.date) } };
      const next = input.tomorrow.length ? await ensurePlan(ctx.db, userId, addDaysToKey(input.date, 1)) : null;
      await ctx.db.$transaction([
        ...input.moves.map((m) => ctx.db.dayPlanItem.updateMany({ where: { id: m.id, ...mine }, data: { startTime: m.startTime, endTime: m.endTime } })),
        // A repeating block carried to tomorrow becomes an ordinary one there
        ...(next ? [ctx.db.dayPlanItem.updateMany({ where: { id: { in: input.tomorrow }, ...mine }, data: { dayPlanId: next.id, repeatId: null } })] : []),
      ]);
      return { ok: true };
    }),

  /** Gives a habit another time on one day only (null puts it back). */
  setHabitTime: protectedProcedure
    .input(z.object({ date: dateKeySchema, habitId: z.string(), time: hhmm.nullable() }))
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.user.id!;
      if (!(await ctx.db.habit.count({ where: { id: input.habitId, userId } }))) throw new TRPCError({ code: "NOT_FOUND", message: "Habit not found" });
      const plan = await ensurePlan(ctx.db, userId, input.date);
      const { [input.habitId]: _, ...rest } = (plan.habitTimes ?? {}) as Record<string, string>;
      return ctx.db.dayPlan.update({ where: { id: plan.id }, data: { habitTimes: input.time ? { ...rest, [input.habitId]: input.time } : rest } });
    }),

  /** The morning plan was finished. */
  markPlanned: protectedProcedure.input(z.object({ date: dateKeySchema })).mutation(async ({ ctx, input }) => {
    const plan = await ensurePlan(ctx.db, ctx.session.user.id!, input.date);
    return ctx.db.dayPlan.update({ where: { id: plan.id }, data: { plannedAt: plan.plannedAt ?? new Date() } });
  }),

  listRepeats: protectedProcedure.query(({ ctx }) => ctx.db.planRepeat.findMany({ where: { userId: ctx.session.user.id! }, select: { id: true, rule: true } })),
  rhythm: protectedProcedure.input(z.object({ dateKey: dateKeySchema })).query(({ ctx, input }) => getRhythm(ctx.db, ctx.session.user.id!, input.dateKey)),
  reality: protectedProcedure.input(z.object({ dateKey: dateKeySchema })).query(({ ctx, input }) => getReality(ctx.db, ctx.session.user.id!, input.dateKey)),

  // Delete an item
  deleteItem: protectedProcedure
    .input(z.object({ itemId: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const item = await ctx.db.dayPlanItem.findFirst({
        where: { id: input.itemId },
        include: { dayPlan: true },
      });
      if (!item || item.dayPlan.userId !== ctx.session.user.id) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Item not found" });
      }

      return ctx.db.dayPlanItem.delete({ where: { id: input.itemId } });
    }),

  // Get upcoming days with plans (for calendar preview)
  getUpcoming: protectedProcedure
    .input(
      z.object({
        days: z.number().min(1).max(30).default(7),
        dateKey: dateKeySchema.optional(),
      })
    )
    .query(async ({ ctx, input }) => {
      const userId = ctx.session.user.id!;
      const today = dateKeyToUtcDate(input.dateKey ?? localDateKey());
      const endDate = new Date(today);
      endDate.setUTCDate(endDate.getUTCDate() + input.days);

      return ctx.db.dayPlan.findMany({
        where: {
          userId,
          date: { gte: today, lt: endDate },
        },
        include: { items: { orderBy: { order: "asc" } } },
        orderBy: { date: "asc" },
      });
    }),
});
