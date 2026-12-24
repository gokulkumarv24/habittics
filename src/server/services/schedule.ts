import { addDaysToKey, dateKeyInTimezone, dateKeyToUtcDate, utcDateToKey, type DateKey } from "@/lib/dates";
import { isOnVacationKey, isScheduledOnKey, type Frequency } from "@/lib/streak";
import { vacationOf } from "@/server/services/habit-view";

type DbClient = typeof import("@/server/db/client").db;
type HabitLike = { id: string; frequency: string; customDays: number[]; startDate: Date };

/**
 * Returns `scheduledFor(habit, day)` for statistics over past days: could this
 * day fairly count for or against the habit?
 *  - Days before the habit existed (in the user's timezone) never count.
 *  - Flexible "N× per week" habits aren't due on any particular day, and
 *    vacation days are forgiven: both count only on days they were done.
 */
export async function makeScheduler(db: DbClient, userId: string) {
  const settings = await db.userSettings.findUnique({ where: { userId } });
  const tz = settings?.timezone ?? "UTC";
  const vacation = vacationOf(settings);
  const flexible = new Set((await db.habit.findMany({ where: { userId, weeklyTarget: { not: null } }, select: { id: true } })).map((h) => h.id));

  const done = new Set<string>();
  if (flexible.size || vacation) {
    const logs = await db.habitLog.findMany({
      where: {
        completed: true,
        habit: { userId },
        OR: [
          { habitId: { in: [...flexible] }, date: { gte: dateKeyToUtcDate(addDaysToKey(dateKeyInTimezone(tz), -400)) } },
          ...(vacation ? [{ date: { gte: dateKeyToUtcDate(vacation.start), lte: dateKeyToUtcDate(vacation.until) } }] : []),
        ],
      },
      select: { habitId: true, date: true },
    });
    for (const l of logs) done.add(`${l.habitId}|${utcDateToKey(l.date)}`);
  }

  const starts = new Map<Date, DateKey>();
  const startKey = (d: Date) => {
    let k = starts.get(d);
    if (!k) starts.set(d, (k = dateKeyInTimezone(tz, d)));
    return k;
  };
  return (h: HabitLike, key: DateKey) => {
    if (key < startKey(h.startDate)) return false;
    if (flexible.has(h.id) || isOnVacationKey(key, vacation)) return done.has(`${h.id}|${key}`);
    return isScheduledOnKey(h.frequency as Frequency, h.customDays, key);
  };
}
