import type { Prisma } from "@prisma/client";
import { addDaysToKey, dateKeyInTimezone, dateKeyToUtcDate, dayOfWeekOfKey, localMinutes, utcDateToKey, weekStartKeyOf } from "@/lib/dates";
import { dueNow, dueToday, nextMinute, readPrefs, type DayFacts } from "@/lib/notify";
import { getHabitViews } from "@/server/services/habit-view";
import { getPlan } from "@/server/services/planner";
import { sendPushToUser, type PushPayload } from "@/server/services/push";

type DbClient = typeof import("@/server/db/client").db;

/** Users looked at side by side. The free database allows few connections. */
const AT_ONCE = 4;
const DAY = 86_400_000;

const people = (db: DbClient) =>
  db.user.findMany({
    where: { pushSubscriptions: { some: {} }, OR: [{ settings: null }, { settings: { pushNotify: true } }] },
    select: { id: true, createdAt: true, settings: true },
  });
type Person = Awaited<ReturnType<typeof people>>[number];

const daysBetween = (from: string, to: string) => Math.round((dateKeyToUtcDate(to).getTime() - dateKeyToUtcDate(from).getTime()) / DAY);

/** Everything the rules in lib/notify.ts need to know about one person's day. */
async function factsOf(db: DbClient, user: Person, now: Date): Promise<{ facts: DayFacts; minute: number }> {
  const s = user.settings, tz = s?.timezone ?? "UTC", todayKey = dateKeyInTimezone(tz, now), today = dateKeyToUtcDate(todayKey), prefs = readPrefs(s?.notify);
  const [habits, plan, tasksDue, goals, lastLog, lastTask, lastFocus, reviewed, quests] = await Promise.all([
    getHabitViews(db, user.id, todayKey),
    getPlan(db, user.id, todayKey), // also fills in repeating blocks, so they remind even if the app stays closed
    db.task.count({ where: { userId: user.id, status: { not: "DONE" }, dueDate: { lte: today } } }),
    db.goal.findMany({ where: { userId: user.id, status: { in: ["NOT_STARTED", "IN_PROGRESS"] }, endDate: { gte: today, lt: new Date(today.getTime() + 4 * DAY) } }, orderBy: { endDate: "asc" }, take: 5 }),
    db.habitLog.findFirst({ where: { habit: { userId: user.id }, completed: true }, orderBy: { date: "desc" }, select: { date: true } }),
    db.task.findFirst({ where: { userId: user.id, completedAt: { not: null } }, orderBy: { completedAt: "desc" }, select: { completedAt: true } }),
    db.focusSession.findFirst({ where: { userId: user.id }, orderBy: { date: "desc" }, select: { date: true } }),
    dayOfWeekOfKey(todayKey) === 0
      ? db.weeklyReview.findUnique({ where: { userId_weekStart: { userId: user.id, weekStart: dateKeyToUtcDate(weekStartKeyOf(todayKey, s?.weekStartDay ?? 1)) } }, select: { id: true } })
      : null,
    db.islandQuest.findMany({ where: { userId: user.id, date: { gte: dateKeyToUtcDate(addDaysToKey(todayKey, -14)) } }, select: { date: true, completedAt: true } }),
  ]);
  const active = [lastLog && utcDateToKey(lastLog.date), lastTask?.completedAt && dateKeyInTimezone(tz, lastTask.completedAt), lastFocus && utcDateToKey(lastFocus.date), dateKeyInTimezone(tz, user.createdAt)].filter((k): k is string => !!k).sort().at(-1)!;
  const moved = (plan.habitTimes ?? {}) as Record<string, string>;
  return {
    minute: localMinutes(tz, now),
    facts: {
      userId: user.id, todayKey, prefs, tasksDue,
      morningTime: s?.reminderTime || "08:00",
      onVacation: !!habits[0]?.onVacation,
      habits: habits.map((h) => ({
        id: h.id, title: h.title, quit: h.kind === "QUIT", streakDays: h.streakDays,
        amount: h.unit ? `${h.targetPerDay} ${h.unit}` : null,
        reminderTime: h.reminderTime, plannedTime: moved[h.id] ?? h.scheduledTime,
        open: h.dueToday && !h.logs[0]?.completed && !h.logs[0]?.skipped,
      })),
      blocks: plan.items,
      goals: goals.map((g) => ({ id: g.id, title: g.title, daysLeft: daysBetween(todayKey, utcDateToKey(g.endDate)), percent: g.targetValue ? Math.min(100, Math.round((g.currentValue / g.targetValue) * 100)) : null })),
      silentDays: Math.max(0, daysBetween(active, todayKey) - 1),
      reviewed: !!reviewed,
      // Only for people who play, and not when today's quest is done
      usesIsland: quests.length > 0 && !quests.some((q) => q.completedAt && utcDateToKey(q.date) === todayKey),
    },
  };
}

/** Marks a message as sent; false when another run was faster. */
async function claim(db: DbClient, key: string) {
  return (await db.sentReminder.createMany({ data: [{ key }], skipDuplicates: true })).count === 1;
}

async function inTurns<T>(list: T[], work: (item: T) => Promise<void>) {
  const queue = [...list];
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, queue.length) }, async () => {
    for (let item = queue.shift(); item; item = queue.shift()) {
      // One person's odd data must not cost everyone else their reminders
      try { await work(item); } catch (err) { console.warn("[reminders] skipped a user:", (err as Error).message); }
    }
  }));
}

/** Sends whatever is due now. */
export async function runReminders(db: DbClient, now = new Date()) {
  const users = await people(db);
  let sent = 0;
  const deliver = async (userId: string, payload: PushPayload, ttl: number, undo: () => Promise<unknown>) => {
    const r = await sendPushToUser(db, userId, payload, ttl);
    sent += r.sent;
    if (!r.sent && r.failed) await undo(); // nothing got through: the next run tries again
  };

  for (const s of await db.scheduledPush.findMany({ where: { sendAt: { lte: now } }, take: 200 })) {
    if ((await db.scheduledPush.deleteMany({ where: { id: s.id, sendAt: s.sendAt } })).count !== 1) continue; // taken, or moved meanwhile
    if (now.getTime() - s.sendAt.getTime() > 45 * 60_000) continue; // too old to mean anything
    await deliver(s.userId, s.payload as unknown as PushPayload, 30, () => db.scheduledPush.create({ data: { ...s, payload: s.payload as Prisma.InputJsonValue } }).catch(() => {}));
  }

  await inTurns(users, async (user) => {
    const { facts, minute } = await factsOf(db, user, now);
    const all = dueToday(facts);
    if (!all.some((d) => d.at <= minute && minute <= d.until)) return;
    const done = new Set((await db.sentReminder.findMany({ where: { key: { in: all.map((d) => d.key) } } })).map((r) => r.key));
    for (const d of dueNow(all, minute, done)) {
      if (!(await claim(db, d.key))) continue;
      await deliver(user.id, d.text(minute), d.until - minute, () => db.sentReminder.deleteMany({ where: { key: d.key } }));
    }
  });
  // Keys only need to outlive the day they belong to
  await db.sentReminder.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - 3 * DAY) } } });
  return { users: users.length, sent };
}

/**
 * When the next message is due, as epoch ms. The caller remembers it and leaves
 * the database alone until then, so a free database can sleep between reminders.
 */
export async function nextReminderAt(db: DbClient, now = new Date()): Promise<number> {
  const later = now.getTime() + DAY, first = await db.scheduledPush.findFirst({ orderBy: { sendAt: "asc" }, select: { sendAt: true } });
  let next = Math.min(later, first?.sendAt.getTime() ?? later);
  await inTurns(await people(db), async (user) => {
    const { facts, minute } = await factsOf(db, user, now), all = dueToday(facts);
    const done = new Set((await db.sentReminder.findMany({ where: { key: { in: all.map((d) => d.key) } } })).map((r) => r.key));
    // Nothing more today: look again just after this person's midnight
    const at = nextMinute(all, minute, done) ?? 24 * 60 + 1;
    next = Math.min(next, Math.floor(now.getTime() / 60_000) * 60_000 + (at - minute) * 60_000);
  });
  return next;
}
