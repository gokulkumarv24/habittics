import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { createTRPCRouter, protectedProcedure } from "@/server/trpc";
import { ARCHETYPES, MASTER_XP } from "@/lib/characters";
import { getBadges, getCharacterOverview } from "@/server/services/character";

const archetype = z.enum(ARCHETYPES.map((a) => a.id) as [string, ...string[]]);
const MAX_ACTIVE = 3;

export const characterRouter = createTRPCRouter({
  overview: protectedProcedure.query(({ ctx }) => getCharacterOverview(ctx.db, ctx.session.user.id!)),

  badges: protectedProcedure.query(({ ctx }) => getBadges(ctx.db, ctx.session.user.id!)),

  /** Start growing a character; optionally link habits/goals to it right away. */
  start: protectedProcedure
    .input(
      z.object({
        archetype,
        name: z.string().trim().max(40).optional(),
        habitIds: z.array(z.string()).max(50).optional(),
        goalIds: z.array(z.string()).max(50).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.user.id!;
      const active = await ctx.db.character.findMany({ where: { userId, collectedAt: null } });
      if (active.some((c) => c.archetype === input.archetype)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "You're already growing this character" });
      }
      if (active.length >= MAX_ACTIVE) {
        throw new TRPCError({ code: "BAD_REQUEST", message: `Focus on up to ${MAX_ACTIVE} characters at a time` });
      }
      const c = await ctx.db.character.create({ data: { userId, archetype: input.archetype, name: input.name || null } });
      if (input.habitIds?.length) {
        await ctx.db.habit.updateMany({ where: { id: { in: input.habitIds }, userId }, data: { archetype: input.archetype } });
      }
      if (input.goalIds?.length) {
        await ctx.db.goal.updateMany({ where: { id: { in: input.goalIds }, userId }, data: { archetype: input.archetype } });
      }
      return c;
    }),

  /** Link/unlink habits and goals to an archetype (full replacement for that archetype). */
  setLinks: protectedProcedure
    .input(z.object({ archetype, habitIds: z.array(z.string()).max(100), goalIds: z.array(z.string()).max(100) }))
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.user.id!;
      await ctx.db.$transaction([
        ctx.db.habit.updateMany({ where: { userId, archetype: input.archetype, id: { notIn: input.habitIds } }, data: { archetype: null } }),
        ctx.db.habit.updateMany({ where: { userId, id: { in: input.habitIds } }, data: { archetype: input.archetype } }),
        ctx.db.goal.updateMany({ where: { userId, archetype: input.archetype, id: { notIn: input.goalIds } }, data: { archetype: null } }),
        ctx.db.goal.updateMany({ where: { userId, id: { in: input.goalIds } }, data: { archetype: input.archetype } }),
      ]);
      return { ok: true };
    }),

  rename: protectedProcedure
    .input(z.object({ id: z.string(), name: z.string().trim().max(40) }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db.character.updateMany({ where: { id: input.id, userId: ctx.session.user.id! }, data: { name: input.name || null } });
      return { ok: true };
    }),

  /** Master reached → move to the Hall of Heroes (permanent). */
  collect: protectedProcedure.input(z.object({ id: z.string() })).mutation(async ({ ctx, input }) => {
    const userId = ctx.session.user.id!;
    const overview = await getCharacterOverview(ctx.db, userId);
    const c = overview.active.find((x) => x.id === input.id);
    if (!c) throw new TRPCError({ code: "NOT_FOUND" });
    if (c.xp < MASTER_XP) throw new TRPCError({ code: "BAD_REQUEST", message: "Reach Master to collect this character" });
    return ctx.db.character.update({ where: { id: c.id }, data: { collectedAt: new Date(), finalXp: c.xp } });
  }),

  /** Stop growing a character (it's removed; links stay on habits for later). */
  abandon: protectedProcedure.input(z.object({ id: z.string() })).mutation(async ({ ctx, input }) => {
    await ctx.db.character.deleteMany({ where: { id: input.id, userId: ctx.session.user.id!, collectedAt: null } });
    return { ok: true };
  }),
});
