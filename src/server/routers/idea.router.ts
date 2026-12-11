import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { createTRPCRouter, protectedProcedure } from "@/server/trpc";
import { DATE_KEY_REGEX, addDaysToKey, dateKeyToUtcDate } from "@/lib/dates";

const stage = z.enum(["SEED", "SPROUT", "BLOOM"]);
const fields = {
  title: z.string().trim().min(1).max(200),
  body: z.string().max(5000).nullable().optional(),
  tags: z.array(z.string().max(24)).max(10).optional(),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
  sourceUrl: z.string().url().max(2000).nullable().optional(),
};

export const ideaRouter = createTRPCRouter({
  list: protectedProcedure.query(({ ctx }) =>
    ctx.db.idea.findMany({
      where: { userId: ctx.session.user.id! },
      orderBy: [{ pinned: "desc" }, { updatedAt: "desc" }],
      take: 500,
    })
  ),

  create: protectedProcedure.input(z.object(fields)).mutation(({ ctx, input }) =>
    ctx.db.idea.create({ data: { ...input, userId: ctx.session.user.id! } })
  ),

  /** Brain dump: every non-empty line becomes a seed. */
  createMany: protectedProcedure
    .input(z.object({ lines: z.array(z.string().trim().min(1).max(200)).min(1).max(100), tags: z.array(z.string().max(24)).max(10).optional() }))
    .mutation(async ({ ctx, input }) => {
      const res = await ctx.db.idea.createMany({
        data: input.lines.map((title) => ({ title, tags: input.tags ?? [], userId: ctx.session.user.id! })),
      });
      return { created: res.count };
    }),

  update: protectedProcedure
    .input(z.object({ id: z.string(), ...fields, title: fields.title.optional(), stage: stage.optional(), pinned: z.boolean().optional() }))
    .mutation(async ({ ctx, input }) => {
      const { id, ...data } = input;
      const res = await ctx.db.idea.updateMany({ where: { id, userId: ctx.session.user.id! }, data });
      if (!res.count) throw new TRPCError({ code: "NOT_FOUND" });
      return ctx.db.idea.findUnique({ where: { id } });
    }),

  delete: protectedProcedure.input(z.object({ id: z.string() })).mutation(async ({ ctx, input }) => {
    await ctx.db.idea.deleteMany({ where: { id: input.id, userId: ctx.session.user.id! } });
    return { ok: true };
  }),

  /** Turns an idea into a task (it keeps a link and moves to Sprout). */
  toTask: protectedProcedure
    .input(z.object({ id: z.string(), dueKey: z.string().regex(DATE_KEY_REGEX).optional() }))
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.user.id!;
      const idea = await ctx.db.idea.findFirst({ where: { id: input.id, userId } });
      if (!idea) throw new TRPCError({ code: "NOT_FOUND" });
      const task = await ctx.db.task.create({
        data: {
          userId,
          title: idea.title,
          notes: [idea.body, idea.sourceUrl].filter(Boolean).join("\n\n") || null,
          tags: idea.tags,
          dueDate: input.dueKey ? dateKeyToUtcDate(input.dueKey) : null,
          order: -Date.now() / 1e12,
        },
      });
      await ctx.db.idea.update({ where: { id: idea.id }, data: { taskId: task.id, stage: idea.stage === "SEED" ? "SPROUT" : idea.stage } });
      return task;
    }),

  /** Turns an idea into a monthly goal. */
  toGoal: protectedProcedure
    .input(z.object({ id: z.string(), todayKey: z.string().regex(DATE_KEY_REGEX) }))
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.user.id!;
      const idea = await ctx.db.idea.findFirst({ where: { id: input.id, userId } });
      if (!idea) throw new TRPCError({ code: "NOT_FOUND" });
      const goal = await ctx.db.goal.create({
        data: {
          userId,
          title: idea.title,
          description: idea.body,
          type: "MONTHLY",
          status: "IN_PROGRESS",
          startDate: dateKeyToUtcDate(input.todayKey),
          endDate: dateKeyToUtcDate(addDaysToKey(input.todayKey, 30)),
          color: idea.color,
        },
      });
      await ctx.db.idea.update({ where: { id: idea.id }, data: { goalId: goal.id, stage: idea.stage === "SEED" ? "SPROUT" : idea.stage } });
      return goal;
    }),
});
