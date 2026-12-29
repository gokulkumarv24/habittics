import { timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";
import { db } from "@/server/db/client";
import { addDaysToKey, dateKeyInTimezone, dateKeyToUtcDate, dayOfWeekOfKey } from "@/lib/dates";
import { getHabitViews } from "@/server/services/habit-view";
import { cleanEnv } from "@/lib/env-clean";
import { isPushConfigured, pushProblem, sendPushToUser } from "@/server/services/push";

/**
 * Sends habit reminders as Web Push, so they arrive even when the app is closed.
 * Call every 5 minutes from a scheduler (cron-job.org, Vercel Cron, GitHub Actions)
 * with header `Authorization: Bearer <CRON_SECRET>`.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const WINDOW_MINUTES = 15; // tolerate late/irregular scheduler runs

function localTimeInTz(timeZone: string, now: Date): string {
  try {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(now);
  } catch {
    return now.toISOString().slice(11, 16);
  }
}

const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

/** True if `target` (HH:mm) fell within the last WINDOW_MINUTES of `nowHHmm`. */
function isDue(target: string, nowHHmm: string): boolean {
  const diff = toMinutes(nowHHmm) - toMinutes(target);
  return diff >= 0 && diff < WINDOW_MINUTES;
}

/** Inserts the dedupe key; returns false if this reminder was already sent. */
async function claim(key: string): Promise<boolean> {
  try {
    await db.sentReminder.create({ data: { key } });
    return true;
  } catch {
    return false;
  }
}

export async function GET(req: Request) {
  const secret = cleanEnv(process.env.CRON_SECRET);
  const url = new URL(req.url);
  const provided =
    req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? url.searchParams.get("key");
  const ok =
    !!secret &&
    !!provided &&
    provided.length === secret.length &&
    timingSafeEqual(Buffer.from(provided), Buffer.from(secret));
  if (!ok) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!isPushConfigured()) {
    return NextResponse.json({ error: "VAPID keys not configured", problem: pushProblem() }, { status: 503 });
  }

  const now = new Date();
  let sent = 0;

  const users = await db.user.findMany({
    where: { pushSubscriptions: { some: {} } },
    select: {
      id: true,
      settings: true,
    },
  });

  for (const user of users) {
    if (user.settings && !user.settings.pushNotify) continue;
    const tz = user.settings?.timezone ?? "UTC";
    const todayKey = dateKeyInTimezone(tz, now);
    const nowHHmm = localTimeInTz(tz, now);

    // Flexible weeks, rest days and vacation are all decided in one place
    const habits = await getHabitViews(db, user.id, todayKey);
    const remaining = habits.filter((h) => h.dueToday && !h.logs[0]?.completed && !h.logs[0]?.skipped);

    // 1. Per-habit reminders
    for (const habit of habits) {
      if (!habit.reminderTime || !isDue(habit.reminderTime, nowHHmm)) continue;
      const isQuit = habit.kind === "QUIT";
      if (!isQuit && !remaining.some((h) => h.id === habit.id)) continue;
      if (!(await claim(`habit:${habit.id}:${todayKey}`))) continue;
      sent += await sendPushToUser(db, user.id, isQuit
        ? { title: "Stay strong 💪", body: `Another day free of "${habit.title}" — you've got this.`, url: `/habits/${habit.id}`, tag: `habit-${habit.id}` }
        : {
            title: "Time to water a habit 🌱",
            body: `"${habit.title}"${habit.unit ? ` — ${habit.targetPerDay} ${habit.unit}` : ""}`,
            url: "/dashboard",
            tag: `habit-${habit.id}`,
            habitId: habit.id,
            dateKey: todayKey,
            badgeCount: remaining.length,
          });
    }

    // 2. Daily nudge at the user's general reminder time, if anything is left
    const dailyTime = user.settings?.reminderTime;
    const tasksDue =
      dailyTime && isDue(dailyTime, nowHHmm)
        ? await db.task.count({
            where: { userId: user.id, status: { not: "DONE" }, dueDate: { lte: dateKeyToUtcDate(todayKey) } },
          })
        : 0;
    if (dailyTime && (remaining.length > 0 || tasksDue > 0) && isDue(dailyTime, nowHHmm)) {
      if (await claim(`daily:${user.id}:${todayKey}`)) {
        const parts = [
          remaining.length ? `${remaining.length} habit${remaining.length === 1 ? "" : "s"} to water` : null,
          tasksDue ? `${tasksDue} task${tasksDue === 1 ? "" : "s"} due` : null,
        ].filter(Boolean);
        sent += await sendPushToUser(db, user.id, {
          title: remaining.length ? "Your garden is thirsty" : "Tasks are waiting",
          body: `${parts.join(" · ")}${remaining.length ? ` — ${remaining.slice(0, 3).map((h) => h.title).join(", ")}${remaining.length > 3 ? "…" : ""}` : ""}`,
          url: "/dashboard",
          tag: "daily",
          badgeCount: remaining.length,
        });
      }
    }

    // 3. Sunday-evening weekly review prompt
    if (dayOfWeekOfKey(todayKey) === 0 && isDue("18:00", nowHHmm)) {
      const weekStartDay = user.settings?.weekStartDay ?? 1;
      const offset = (dayOfWeekOfKey(todayKey) - weekStartDay + 7) % 7;
      const weekStartKey = addDaysToKey(todayKey, -offset);
      const reviewed = await db.weeklyReview.findUnique({
        where: { userId_weekStart: { userId: user.id, weekStart: dateKeyToUtcDate(weekStartKey) } },
      });
      if (!reviewed && (await claim(`review:${user.id}:${weekStartKey}`))) {
        sent += await sendPushToUser(db, user.id, {
          title: "Your weekly review is ready 🌿",
          body: "Two minutes to look back, celebrate wins and plan next week.",
          url: "/review",
          tag: "review",
        });
      }
    }
  }

  // Housekeeping: dedupe keys only need to live a couple of days.
  await db.sentReminder.deleteMany({
    where: { createdAt: { lt: new Date(now.getTime() - 3 * 86_400_000) } },
  });

  return NextResponse.json({ ok: true, users: users.length, sent });
}
