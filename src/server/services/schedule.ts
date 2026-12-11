import { dateKeyInTimezone, type DateKey } from "@/lib/dates";
import { isScheduledOnKey, type Frequency } from "@/lib/streak";

type DbClient = typeof import("@/server/db/client").db;
type HabitLike = { frequency: string; customDays: number[]; startDate: Date };

/**
 * Returns `scheduledFor(habit, day)`: true when the habit is due that day AND
 * the day is on/after the day it was created (in the user's timezone), so a
 * habit added on Friday never counts as "missed" on Monday–Thursday.
 */
export async function makeScheduler(db: DbClient, userId: string) {
  const tz = (await db.userSettings.findUnique({ where: { userId } }))?.timezone ?? "UTC";
  const cache = new Map<Date, DateKey>();
  const startKey = (d: Date) => {
    let k = cache.get(d);
    if (!k) {
      k = dateKeyInTimezone(tz, d);
      cache.set(d, k);
    }
    return k;
  };
  return (h: HabitLike, key: DateKey) =>
    key >= startKey(h.startDate) && isScheduledOnKey(h.frequency as Frequency, h.customDays, key);
}
