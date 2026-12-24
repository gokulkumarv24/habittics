import type { Prisma } from "@prisma/client";
import { addDaysToKey, dateKeyInTimezone, dateKeyToUtcDate, utcDateToKey, type DateKey } from "@/lib/dates";
import {
  completionsInWeek,
  computeMomentum,
  computeQuitStreak,
  computeStreak,
  isHabitDue,
  isOnVacationKey,
  isScheduledOnKey,
  weekRangeOf,
  weeklyStreakDetail,
  type Frequency,
  type VacationRange,
} from "@/lib/streak";

type DbClient = typeof import("@/server/db/client").db;

/** Days of history read per habit; older streaks fall back to the stored value. */
const WINDOW_DAYS = 63;

export function vacationOf(s: { vacationStart: Date | null; vacationUntil: Date | null } | null | undefined): VacationRange | null {
  return s?.vacationStart && s.vacationUntil ? { start: utcDateToKey(s.vacationStart), until: utcDateToKey(s.vacationUntil) } : null;
}

export async function userTodayKey(db: DbClient, userId: string): Promise<DateKey> {
  return dateKeyInTimezone((await db.userSettings.findUnique({ where: { userId } }))?.timezone ?? "UTC");
}

const include = (todayKey: DateKey) =>
  ({
    category: true,
    streak: true,
    stackAfter: { select: { id: true, title: true } },
    logs: { where: { date: dateKeyToUtcDate(todayKey) }, take: 1 },
  }) satisfies Prisma.HabitInclude;

/**
 * The one place that decides, for a given day, whether each habit is due and
 * what its streak really is. Lists, stats, reminders, partners and the island
 * all read this, so flexible weeks, rest days and vacation agree everywhere.
 *
 * Streaks are computed live: the stored row only changes when something is
 * logged, so on its own it would keep showing a streak that has since lapsed.
 */
export async function getHabitViews(db: DbClient, userId: string, todayKey: DateKey, where: Prisma.HabitWhereInput = { isArchived: false }) {
  const [habits, settings, logs] = await Promise.all([
    db.habit.findMany({ where: { ...where, userId }, include: include(todayKey), orderBy: { order: "asc" } }),
    db.userSettings.findUnique({ where: { userId } }),
    db.habitLog.findMany({
      where: { habit: { userId }, OR: [{ date: { gte: dateKeyToUtcDate(addDaysToKey(todayKey, -WINDOW_DAYS)) } }, { slipped: true }] },
      select: { habitId: true, date: true, completed: true, skipped: true, slipped: true },
    }),
  ]);
  const weekStartDay = settings?.weekStartDay ?? 1;
  const vacation = vacationOf(settings);
  const onVacation = isOnVacationKey(todayKey, vacation);

  const keys = new Map(habits.map((h) => [h.id, { completed: new Set<DateKey>(), skipped: new Set<DateKey>(), slipped: new Set<DateKey>() }]));
  for (const l of logs) {
    const k = keys.get(l.habitId);
    if (!k) continue;
    if (l.completed) k.completed.add(utcDateToKey(l.date));
    else if (l.skipped) k.skipped.add(utcDateToKey(l.date));
    if (l.slipped) k.slipped.add(utcDateToKey(l.date));
  }

  return habits.map((h) => {
    const { completed, skipped, slipped } = keys.get(h.id)!;
    const frequency = h.frequency as Frequency;
    const startDateKey = utcDateToKey(h.startDate);
    const stored = h.streak?.currentStreak ?? 0;

    if (h.kind === "QUIT") {
      const current = computeQuitStreak({ slipKeys: slipped, startKey: startDateKey, todayKey });
      return {
        ...h,
        streak: h.streak && { ...h.streak, currentStreak: current, longestStreak: Math.max(h.streak.longestStreak, current) },
        streakDays: current,
        dueToday: false,
        onVacation,
        weekDone: 0,
        weekTarget: null as number | null,
        momentum: null as number | null,
      };
    }

    const live = h.weeklyTarget
      ? weeklyStreakDetail({ completedKeys: completed, skippedKeys: skipped, todayKey, weeklyTarget: h.weeklyTarget, weekStartDay, vacation, startDateKey, maxLookbackWeeks: 8 })
      : computeStreak({ completedKeys: completed, skippedKeys: skipped, todayKey, frequency, customDays: h.customDays, vacation, maxLookbackDays: WINDOW_DAYS });
    // An unbroken run may reach further back than the window: trust the stored total then
    const current = live.broke ? live.currentStreak : Math.max(live.currentStreak, stored);

    let weekDone = completionsInWeek(completed, todayKey, weekStartDay);
    let weekTarget = h.weeklyTarget ?? 0;
    if (!h.weeklyTarget) {
      weekDone = 0;
      for (let k = weekRangeOf(todayKey, weekStartDay).start; k <= todayKey; k = addDaysToKey(k, 1)) {
        if (!isScheduledOnKey(frequency, h.customDays, k) || skipped.has(k) || isOnVacationKey(k, vacation)) continue;
        weekTarget++;
        if (completed.has(k)) weekDone++;
      }
    }

    return {
      ...h,
      streak: h.streak && { ...h.streak, currentStreak: current, longestStreak: Math.max(h.streak.longestStreak, current) },
      /** Streak expressed in days, so weekly habits compare fairly and grow plants. */
      streakDays: h.weeklyTarget ? current * 7 : current,
      dueToday: isHabitDue(h, todayKey, { weekDone, vacation, loggedToday: completed.has(todayKey) || skipped.has(todayKey) }),
      onVacation,
      weekDone,
      weekTarget: weekTarget as number | null,
      momentum: computeMomentum({ completedKeys: completed, skippedKeys: skipped, todayKey, frequency, customDays: h.customDays, weeklyTarget: h.weeklyTarget, weekStartDay, vacation, startDateKey }) as number | null,
    };
  });
}

/**
 * Only one vacation range is stored. Before it is replaced or cleared, its past
 * days are saved as planned rest days, so earlier streaks stay forgiven.
 */
export async function preserveVacation(db: DbClient, userId: string, old: VacationRange | null, next: VacationRange | null, todayKey: DateKey) {
  if (!old || old.start >= todayKey) return;
  const last = old.until < todayKey ? old.until : addDaysToKey(todayKey, -1);
  const habits = await db.habit.findMany({ where: { userId, kind: { not: "QUIT" } }, select: { id: true, frequency: true, customDays: true, startDate: true } });
  const rows: Prisma.HabitLogCreateManyInput[] = [];
  for (let k = old.start; k <= last; k = addDaysToKey(k, 1)) {
    if (isOnVacationKey(k, next)) continue;
    for (const h of habits) {
      if (k >= utcDateToKey(h.startDate) && isScheduledOnKey(h.frequency as Frequency, h.customDays, k)) {
        rows.push({ habitId: h.id, date: dateKeyToUtcDate(k), skipped: true });
      }
    }
  }
  // Days that already have a log keep it (unique on habit + date)
  if (rows.length) await db.habitLog.createMany({ data: rows, skipDuplicates: true });
}
