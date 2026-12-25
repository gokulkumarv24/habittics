import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { createTRPCRouter, protectedProcedure } from "@/server/trpc";
import { DATE_KEY_REGEX, dateKeyInTimezone, dateKeyToUtcDate } from "@/lib/dates";
import { MAX_DECOR } from "@/lib/island-decor";
import { getDailyQuest, getDecorMetrics, getIslandHistory, getLayout, getMyBuilds, saveLayout } from "@/server/services/island";

const dateKey = z.string().regex(DATE_KEY_REGEX);
/** The device's day and timezone. The day must match the clock, so quests can't be collected ahead. */
const today = z
  .object({ dateKey, tz: z.string().max(64) })
  .refine((v) => Math.abs(dateKeyToUtcDate(v.dateKey).getTime() - dateKeyToUtcDate(dateKeyInTimezone(v.tz)).getTime()) <= 86_400_000, "That isn't today");

export const islandRouter = createTRPCRouter({
  overview: protectedProcedure.input(today).query(async ({ ctx, input }) => {
    const userId = ctx.session.user.id!;
    const [decor, builds] = await Promise.all([getLayout(ctx.db, userId), getMyBuilds(ctx.db, userId, input.dateKey)]);
    const quest = await getDailyQuest(ctx.db, userId, input.dateKey, input.tz);
    // After the quest, which may just have been finished
    const [metrics, flowers] = await Promise.all([
      getDecorMetrics(ctx.db, userId),
      ctx.db.islandQuest.count({ where: { userId, reward: "flower", completedAt: { not: null } } }),
    ]);
    return { decor, builds, quest, metrics, flowers };
  }),

  saveLayout: protectedProcedure
    .input(
      z.object({
        dateKey,
        items: z
          .array(z.object({ item: z.string().max(20), x: z.number().min(-1).max(1), z: z.number().min(-1).max(1), rot: z.number().min(-10).max(10), at: dateKey }))
          .max(MAX_DECOR),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const problem = await saveLayout(ctx.db, ctx.session.user.id!, input.items, input.dateKey);
      if (problem) throw new TRPCError({ code: "BAD_REQUEST", message: problem });
      return { ok: true };
    }),

  history: protectedProcedure.input(today).query(({ ctx, input }) => getIslandHistory(ctx.db, ctx.session.user.id!, input.dateKey, input.tz)),
});
