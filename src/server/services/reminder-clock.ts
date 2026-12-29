import { revalidateTag, unstable_cache } from "next/cache";
import { db } from "@/server/db/client";
import { nextReminderAt } from "@/server/services/reminders";

const TAG = "next-reminder";

/** The next time a reminder is due, remembered outside the database. */
export const rememberedNext = unstable_cache(() => nextReminderAt(db), [TAG], { tags: [TAG], revalidate: 6 * 3600 });

/** Something changed that may move a reminder: work the time out again on the next tick. */
export function remindersChanged() {
  try {
    revalidateTag(TAG);
  } catch {
    /* outside a request, e.g. in a script */
  }
}
