import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { createTRPCRouter, protectedProcedure } from "@/server/trpc";
import { DATE_KEY_REGEX, dateKeyToUtcDate, localDateKey } from "@/lib/dates";

const dateKeySchema = z.string().regex(DATE_KEY_REGEX, "Expected yyyy-MM-dd");

export const dayPlanRouter = createTRPCRouter({
  // Get or create plan for a specific date
  getByDate: protectedProcedure
    .input(z.object({ date: dateKeySchema }))
    .query(async ({ ctx, input }) => {
      const userId = ctx.session.user.id!;
      const date = dateKeyToUtcDate(input.date);

      let plan = await ctx.db.dayPlan.findUnique({
        where: { userId_date: { userId, date } },
        include: { items: { orderBy: { order: "asc" } } },
      });

      if (!plan) {
        plan = await ctx.db.dayPlan.create({
          data: { userId, date },
          include: { items: { orderBy: { order: "asc" } } },
        });
      }

      return plan;
    }),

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
        include: { items: { where: { completed: false } } },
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
        include: { items: { orderBy: [{ startTime: "asc" }, { order: "asc" }] } },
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
      })
    )
    .mutation(async ({ ctx, input }) => {
      const { itemId, ...data } = input;
      const item = await ctx.db.dayPlanItem.findFirst({
        where: { id: itemId },
        include: { dayPlan: true },
      });
      if (!item || item.dayPlan.userId !== ctx.session.user.id) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Item not found" });
      }

      return ctx.db.dayPlanItem.update({ where: { id: itemId }, data });
    }),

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
