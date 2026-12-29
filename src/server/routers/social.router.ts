import { randomBytes } from "crypto";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { createTRPCRouter, protectedProcedure } from "@/server/trpc";
import {
  DATE_KEY_REGEX,
  addDaysToKey,
  dateKeyInTimezone,
  dateKeyToUtcDate,
  utcDateToKey,
} from "@/lib/dates";
import { isPushConfigured, pushPublicKey, pushSoon, sendPushToUser } from "@/server/services/push";
import { makeScheduler } from "@/server/services/schedule";
import { getHabitViews, userTodayKey } from "@/server/services/habit-view";
import { getGardenStats } from "@/server/services/garden";
import { getLayout, getSharedBuild } from "@/server/services/island";
import { getStage } from "@/lib/garden";
import { streakShort } from "@/lib/streak";
import { updateStreak } from "@/server/services/habit-log";

const MAX_PARTNERS = 5;
const NUDGE_COOLDOWN_MS = 12 * 60 * 60 * 1000;

type DbClient = typeof import("@/server/db/client").db;

/** Aggregate-only snapshot of a partner — never their notes, journal or mood. */
async function partnerSnapshot(db: DbClient, userId: string) {
  const [user, settings] = await Promise.all([
    db.user.findUnique({ where: { id: userId }, select: { id: true, name: true, image: true } }),
    db.userSettings.findUnique({ where: { userId } }),
  ]);
  const todayKey = dateKeyInTimezone(settings?.timezone ?? "UTC");
  const habits = await getHabitViews(db, userId, todayKey, { isArchived: false, kind: { not: "QUIT" } });
  const scheduledFor = await makeScheduler(db, userId);
  const weekStart = addDaysToKey(todayKey, -6);
  const logs = await db.habitLog.findMany({
    where: {
      habitId: { in: habits.map((h) => h.id) },
      date: { gte: dateKeyToUtcDate(weekStart), lte: dateKeyToUtcDate(todayKey) },
    },
  });

  const due = habits.filter((h) => h.dueToday && !h.logs[0]?.skipped);
  const todayTotal = due.length;
  const todayDone = due.filter((h) => h.logs[0]?.completed).length;
  let weekScheduled = 0;
  let weekDone = 0;
  for (const h of habits) {
    for (let i = 0; i < 7; i++) {
      const key = addDaysToKey(weekStart, i);
      if (!scheduledFor(h, key)) continue;
      const log = logs.find((l) => l.habitId === h.id && utcDateToKey(new Date(l.date)) === key);
      if (log?.skipped) continue;
      weekScheduled++;
      if (log?.completed) weekDone++;
    }
  }

  const topStreaks = habits
    .map((h) => ({ title: h.title, streak: h.streakDays, label: streakShort(h), species: h.plantSpecies }))
    .filter((h) => h.streak > 0)
    .sort((a, b) => b.streak - a.streak)
    .slice(0, 3);

  return {
    user,
    todayDone,
    todayTotal,
    weekRate: weekScheduled ? Math.round((weekDone / weekScheduled) * 100) : 0,
    topStreaks,
  };
}

export const partnerRouter = createTRPCRouter({
  list: protectedProcedure.query(async ({ ctx }) => {
    const userId = ctx.session.user.id!;
    const rows = await ctx.db.partnership.findMany({
      where: { OR: [{ inviterId: userId }, { inviteeId: userId }] },
      orderBy: { createdAt: "desc" },
    });
    const pending = rows
      .filter((r) => !r.acceptedAt && r.inviterId === userId)
      .map((r) => ({ id: r.id, code: r.code, createdAt: r.createdAt }));

    const active = await Promise.all(
      rows
        .filter((r) => r.acceptedAt)
        .map(async (r) => {
          const otherId = r.inviterId === userId ? r.inviteeId! : r.inviterId;
          const myLastNudge = r.inviterId === userId ? r.lastNudgeByInviter : r.lastNudgeByInvitee;
          return {
            id: r.id,
            since: r.acceptedAt,
            canNudge: !myLastNudge || Date.now() - myLastNudge.getTime() > NUDGE_COOLDOWN_MS,
            ...(await partnerSnapshot(ctx.db, otherId)),
          };
        })
    );
    return { pending, active };
  }),

  /**
   * A partner's island, read-only. Plants carry no titles, and quit habits,
   * goals and characters are left out. Decorations and your shared build are shown.
   */
  island: protectedProcedure.input(z.object({ id: z.string() })).query(async ({ ctx, input }) => {
    const userId = ctx.session.user.id!;
    const p = await ctx.db.partnership.findFirst({
      where: { id: input.id, acceptedAt: { not: null }, OR: [{ inviterId: userId }, { inviteeId: userId }] },
    });
    if (!p) throw new TRPCError({ code: "NOT_FOUND", message: "Partner not found" });
    const iAmInviter = p.inviterId === userId;
    const otherId = iAmInviter ? p.inviteeId! : p.inviterId;
    const lastNudge = iAmInviter ? p.lastNudgeByInviter : p.lastNudgeByInvitee;
    const [snapshot, garden, habits, decor, build] = await Promise.all([
      partnerSnapshot(ctx.db, otherId),
      getGardenStats(ctx.db, otherId),
      userTodayKey(ctx.db, otherId).then((k) => getHabitViews(ctx.db, otherId, k, { isArchived: false, kind: { not: "QUIT" } })),
      getLayout(ctx.db, otherId),
      userTodayKey(ctx.db, userId).then((k) => getSharedBuild(ctx.db, p, userId, k)),
    ]);
    return {
      decor: decor.map(({ item, x, z, rot }) => ({ item, x, z, rot, at: "" })),
      build,
      name: snapshot.user?.name?.split(" ")[0] ?? "Your partner",
      level: garden.level,
      weekRate: snapshot.weekRate,
      todayDone: snapshot.todayDone,
      todayTotal: snapshot.todayTotal,
      canNudge: !lastNudge || Date.now() - lastNudge.getTime() > NUDGE_COOLDOWN_MS,
      plants: habits.map((h) => ({
        species: h.plantSpecies,
        stage: getStage(h.streakDays),
        due: h.dueToday,
        status: h.logs[0]?.completed ? ("done" as const) : h.logs[0]?.skipped ? ("skipped" as const) : ("none" as const),
      })),
    };
  }),

  createInvite: protectedProcedure.mutation(async ({ ctx }) => {
    const userId = ctx.session.user.id!;
    const count = await ctx.db.partnership.count({
      where: { OR: [{ inviterId: userId }, { inviteeId: userId }] },
    });
    if (count >= MAX_PARTNERS + 3) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Too many partners or open invites" });
    }
    return ctx.db.partnership.create({
      data: { inviterId: userId, code: randomBytes(9).toString("base64url") },
    });
  }),

  preview: protectedProcedure
    .input(z.object({ code: z.string().min(6).max(40) }))
    .query(async ({ ctx, input }) => {
      const p = await ctx.db.partnership.findUnique({
        where: { code: input.code },
        include: { inviter: { select: { name: true, image: true } } },
      });
      if (!p) return { status: "invalid" as const };
      if (p.inviterId === ctx.session.user.id) return { status: "own" as const };
      if (p.acceptedAt) {
        return { status: p.inviteeId === ctx.session.user.id ? ("joined" as const) : ("used" as const) };
      }
      return { status: "open" as const, inviter: p.inviter };
    }),

  accept: protectedProcedure
    .input(z.object({ code: z.string().min(6).max(40) }))
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.user.id!;
      const p = await ctx.db.partnership.findUnique({ where: { code: input.code } });
      if (!p || p.acceptedAt) throw new TRPCError({ code: "NOT_FOUND", message: "Invite not found or already used" });
      if (p.inviterId === userId) throw new TRPCError({ code: "BAD_REQUEST", message: "You can't accept your own invite" });

      const existing = await ctx.db.partnership.findFirst({
        where: {
          acceptedAt: { not: null },
          OR: [
            { inviterId: p.inviterId, inviteeId: userId },
            { inviterId: userId, inviteeId: p.inviterId },
          ],
        },
      });
      if (existing) throw new TRPCError({ code: "BAD_REQUEST", message: "You're already partners" });

      const updated = await ctx.db.partnership.update({
        where: { id: p.id },
        data: { inviteeId: userId, acceptedAt: new Date() },
      });
      const me = await ctx.db.user.findUnique({ where: { id: userId }, select: { name: true } });
      const title = "New accountability partner";
      const message = `${me?.name ?? "Someone"} accepted your invite. You can now cheer each other on.`;
      await ctx.db.notification.create({ data: { userId: p.inviterId, type: "PARTNER", title, message } });
      pushSoon(ctx.db, p.inviterId, "partner", { title, body: message, url: "/partners", tag: "partner" });
      return updated;
    }),

  remove: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.user.id!;
      await ctx.db.partnership.deleteMany({
        where: { id: input.id, OR: [{ inviterId: userId }, { inviteeId: userId }] },
      });
      return { ok: true };
    }),

  nudge: protectedProcedure
    .input(z.object({ id: z.string(), message: z.string().max(140).optional() }))
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.user.id!;
      const p = await ctx.db.partnership.findFirst({
        where: { id: input.id, acceptedAt: { not: null }, OR: [{ inviterId: userId }, { inviteeId: userId }] },
      });
      if (!p) throw new TRPCError({ code: "NOT_FOUND" });
      const iAmInviter = p.inviterId === userId;
      const last = iAmInviter ? p.lastNudgeByInviter : p.lastNudgeByInvitee;
      if (last && Date.now() - last.getTime() < NUDGE_COOLDOWN_MS) {
        throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "You can nudge once every 12 hours" });
      }
      const otherId = iAmInviter ? p.inviteeId! : p.inviterId;
      await ctx.db.partnership.update({
        where: { id: p.id },
        data: iAmInviter ? { lastNudgeByInviter: new Date() } : { lastNudgeByInvitee: new Date() },
      });
      const me = await ctx.db.user.findUnique({ where: { id: userId }, select: { name: true } });
      const title = `${me?.name?.split(" ")[0] ?? "Your partner"} is cheering you on 🌱`;
      const message = input.message?.trim() || "Time to water your garden today!";
      await ctx.db.notification.create({ data: { userId: otherId, type: "PARTNER", title, message } });
      pushSoon(ctx.db, otherId, "partner", { title, body: message, url: "/dashboard", tag: "nudge" });
      return { ok: true };
    }),
});

export const pushRouter = createTRPCRouter({
  config: protectedProcedure.query(() => ({
    enabled: isPushConfigured(),
    publicKey: pushPublicKey(),
  })),

  subscribe: protectedProcedure
    .input(
      z.object({
        endpoint: z.string().url().max(1000),
        keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }),
      })
    )
    .mutation(({ ctx, input }) =>
      ctx.db.pushSubscription.upsert({
        where: { endpoint: input.endpoint },
        update: { userId: ctx.session.user.id!, p256dh: input.keys.p256dh, auth: input.keys.auth },
        create: {
          userId: ctx.session.user.id!,
          endpoint: input.endpoint,
          p256dh: input.keys.p256dh,
          auth: input.keys.auth,
        },
      })
    ),

  unsubscribe: protectedProcedure
    .input(z.object({ endpoint: z.string() }))
    .mutation(async ({ ctx, input }) => {
      await ctx.db.pushSubscription.deleteMany({
        where: { endpoint: input.endpoint, userId: ctx.session.user.id! },
      });
      return { ok: true };
    }),

  /** The focus timer runs on the device; this copy rings when the app is closed. Null: paused, stopped or already seen. */
  focusEnds: protectedProcedure
    .input(z.object({ endsAt: z.number().int().nullable(), mode: z.enum(["focus", "break"]).default("focus"), minutes: z.number().min(0).max(600).default(0), label: z.string().max(120).nullish() }))
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.user.id!, key = `focus:${userId}`, now = Date.now();
      if (!input.endsAt || input.endsAt < now || input.endsAt > now + 12 * 3_600_000) {
        await ctx.db.scheduledPush.deleteMany({ where: { key } });
        return { ok: true };
      }
      const payload =
        input.mode === "focus"
          ? { title: "Focus session complete 🌱", body: `${Math.round(input.minutes)} minutes${input.label ? ` on ${input.label}` : ""}. Open the app to save them.`, url: "/focus", tag: "focus" }
          : { title: "Break's over", body: "Ready for another round?", url: "/focus", tag: "focus" };
      // A little later than the timer itself, so an open app gets there first and cancels this
      const data = { sendAt: new Date(input.endsAt + 15_000), payload };
      await ctx.db.scheduledPush.upsert({ where: { key }, update: data, create: { ...data, key, userId } });
      return { ok: true };
    }),

  test: protectedProcedure.mutation(async ({ ctx }) => {
    const { sent } = await sendPushToUser(ctx.db, ctx.session.user.id!, {
      title: "Push is working 🌱",
      body: "Reminders will reach you even when HabitFlow is closed.",
      url: "/dashboard",
    });
    return { sent };
  }),
});

const DATE_RE = DATE_KEY_REGEX;

/** CSV import of habit logs (our export, Loop, or any "habit,date,completed" file). */
export const importRouter = createTRPCRouter({
  logs: protectedProcedure
    .input(
      z.object({
        todayKey: z.string().regex(DATE_RE),
        rows: z
          .array(
            z.object({
              habit: z.string().min(1).max(100),
              dateKey: z.string().regex(DATE_RE),
              completed: z.boolean(),
              value: z.number().int().min(0).max(100000).optional(),
            })
          )
          .max(20000),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.session.user.id!;
      const existing = await ctx.db.habit.findMany({ where: { userId }, select: { id: true, title: true } });
      const byTitle = new Map(existing.map((h) => [h.title.trim().toLowerCase(), h.id]));

      const titles = [...new Set(input.rows.map((r) => r.habit.trim()))];
      let created = 0;
      const maxOrder = (await ctx.db.habit.aggregate({ where: { userId }, _max: { order: true } }))._max.order ?? 0;
      for (const title of titles) {
        if (byTitle.has(title.toLowerCase())) continue;
        const earliest = input.rows
          .filter((r) => r.habit.trim() === title)
          .reduce((min, r) => (r.dateKey < min ? r.dateKey : min), input.todayKey);
        const habit = await ctx.db.habit.create({
          data: {
            userId,
            title,
            order: maxOrder + ++created,
            startDate: dateKeyToUtcDate(earliest),
            streak: { create: {} },
          },
        });
        byTitle.set(title.toLowerCase(), habit.id);
      }

      // Upsert in chunks inside transactions to keep round-trips low.
      const rows = input.rows.filter((r) => r.dateKey <= input.todayKey);
      let imported = 0;
      for (let i = 0; i < rows.length; i += 200) {
        const chunk = rows.slice(i, i + 200);
        await ctx.db.$transaction(
          chunk.map((r) => {
            const habitId = byTitle.get(r.habit.trim().toLowerCase())!;
            const date = dateKeyToUtcDate(r.dateKey);
            const value = r.value ?? (r.completed ? 1 : 0);
            return ctx.db.habitLog.upsert({
              where: { habitId_date: { habitId, date } },
              update: { completed: r.completed, value },
              create: { habitId, date, completed: r.completed, value },
            });
          })
        );
        imported += chunk.length;
      }

      const touched = new Set(rows.map((r) => byTitle.get(r.habit.trim().toLowerCase())!));
      for (const habitId of touched) await updateStreak(ctx.db, habitId, input.todayKey);

      return { imported, habitsCreated: created, skippedFuture: input.rows.length - rows.length };
    }),
});
