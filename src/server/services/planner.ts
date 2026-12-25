import type { Prisma } from "@prisma/client";
import { addDaysToKey, dateKeyToUtcDate, utcDateToKey, weekStartKeyOf, type DateKey } from "@/lib/dates";
import { endOf, learnFrom, PLAN_DAYS_PER_WEEK, repeatsOn, startOf } from "@/lib/plan-day";
import { weeklyStreakDetail } from "@/lib/streak";
import { userTodayKey, vacationOf } from "@/server/services/habit-view";

type DbClient = typeof import("@/server/db/client").db;

const withItems = { items: { orderBy: { order: "asc" } } } satisfies Prisma.DayPlanInclude;

/** A day's plan, created on first sight. Safe when several screens ask at once. */
export async function ensurePlan(db: DbClient, userId: string, day: DateKey) {
  const where = { userId_date: { userId, date: dateKeyToUtcDate(day) } };
  const found = await db.dayPlan.findUnique({ where, include: withItems });
  if (found) return found;
  await db.dayPlan.createMany({ data: [{ userId, date: dateKeyToUtcDate(day) }], skipDuplicates: true });
  return (await db.dayPlan.findUnique({ where, include: withItems }))!;
}

/** The plan with its repeating blocks filled in (today and later; the past stays as it was). */
export async function getPlan(db: DbClient, userId: string, day: DateKey) {
  const [plan, today] = await Promise.all([ensurePlan(db, userId, day), userTodayKey(db, userId)]);
  if (day < today) return plan;
  const date = dateKeyToUtcDate(day);
  const rules = await db.planRepeat.findMany({
    where: { userId, startDate: { lte: date }, OR: [{ endDate: null }, { endDate: { gte: date } }], id: { notIn: plan.repeatsApplied } },
    orderBy: { startTime: "asc" },
  });
  const due = rules.filter((r) => repeatsOn(r.rule, utcDateToKey(r.startDate), day));
  if (!due.length) return plan;
  const order = plan.items.reduce((m, i) => Math.max(m, i.order), 0);
  await db.dayPlanItem.createMany({
    data: due.map((r, i) => ({ dayPlanId: plan.id, repeatId: r.id, title: r.title, startTime: r.startTime, endTime: r.endTime, priority: r.priority, color: r.color, order: order + i + 1 })),
    skipDuplicates: true, // one per rule and day, even if two tabs load together
  });
  await db.dayPlan.update({ where: { id: plan.id }, data: { repeatsApplied: { push: due.map((r) => r.id) } } });
  return (await db.dayPlan.findUnique({ where: { id: plan.id }, include: withItems }))!;
}

/** Removes a rule's blocks from later days, so they can be filled in again (or not). */
export async function clearFuture(db: DbClient, userId: string, repeatId: string, after: DateKey) {
  const later = await db.dayPlan.findMany({ where: { userId, date: { gt: dateKeyToUtcDate(after) }, repeatsApplied: { has: repeatId } }, select: { id: true, repeatsApplied: true } });
  await db.dayPlanItem.deleteMany({ where: { repeatId, completed: false, dayPlanId: { in: later.map((p) => p.id) } } });
  for (const p of later) await db.dayPlan.update({ where: { id: p.id }, data: { repeatsApplied: p.repeatsApplied.filter((r) => r !== repeatId) } });
}

/** Days planned per week. Blocks that repeat by themselves don't count as planning. */
export async function getRhythm(db: DbClient, userId: string, todayKey: DateKey) {
  const [settings, plans] = await Promise.all([
    db.userSettings.findUnique({ where: { userId } }),
    db.dayPlan.findMany({
      where: { userId, date: { gte: dateKeyToUtcDate(addDaysToKey(todayKey, -370)), lte: dateKeyToUtcDate(todayKey) }, OR: [{ plannedAt: { not: null } }, { items: { some: { repeatId: null } } }] },
      select: { date: true },
    }),
  ]);
  const weekStartDay = settings?.weekStartDay ?? 1;
  const planned = new Set(plans.map((p) => utcDateToKey(p.date)));
  const first = [...planned].sort()[0];
  const start = weekStartKeyOf(todayKey, weekStartDay);
  const days = Array.from({ length: 7 }, (_, i) => addDaysToKey(start, i)).map((key) => ({ key, planned: planned.has(key) }));
  return {
    days,
    done: days.filter((d) => d.planned).length,
    target: PLAN_DAYS_PER_WEEK,
    weeks: first ? weeklyStreakDetail({ completedKeys: planned, todayKey, weeklyTarget: PLAN_DAYS_PER_WEEK, weekStartDay, vacation: vacationOf(settings), startDateKey: first }).currentStreak : 0,
  };
}

/** Planned length against focused minutes over the last six weeks. */
export async function getReality(db: DbClient, userId: string, todayKey: DateKey) {
  const range = { gte: dateKeyToUtcDate(addDaysToKey(todayKey, -42)), lte: dateKeyToUtcDate(todayKey) };
  const [items, sessions] = await Promise.all([
    db.dayPlanItem.findMany({ where: { startTime: { not: null }, completed: true, dayPlan: { userId, date: range } }, select: { id: true, title: true, startTime: true, endTime: true }, orderBy: { createdAt: "asc" } }),
    db.focusSession.groupBy({ by: ["planItemId"], where: { userId, date: range, planItemId: { not: null } }, _sum: { minutes: true } }),
  ]);
  const focused = new Map(sessions.map((s) => [s.planItemId, s._sum.minutes ?? 0]));
  return learnFrom(items.map((i) => ({ title: i.title, planned: endOf(i) - startOf(i), focused: focused.get(i.id) ?? 0 })));
}
