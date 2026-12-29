import { TRPCError } from "@trpc/server";
import {
  dateKeyToUtcDate,
  localDateKey,
  utcDateToKey,
  type DateKey,
} from "@/lib/dates";
import {
  computeQuitStreak,
  computeStreak,
  computeWeeklyStreak,
  milestoneReached,
  type Frequency,
} from "@/lib/streak";
import { pushSoon } from "@/server/services/push";
import { vacationOf } from "@/server/services/habit-view";

type DbClient = typeof import("@/server/db/client").db;

export type LogStatus = "done" | "skipped" | "slipped" | "none";

export interface SetLogInput {
  habitId: string;
  dateKey: DateKey;
  /** The user's real today — anchors streaks when backfilling past days. */
  todayKey?: DateKey;
  status: LogStatus;
  value?: number;
  note?: string;
}

/**
 * Idempotent: sets a habit's log for a day to an explicit state. Safe to
 * replay from the offline queue (unlike a toggle, repeating it is harmless).
 */
export async function setHabitLog(db: DbClient, userId: string, input: SetLogInput) {
  const habit = await db.habit.findFirst({ where: { id: input.habitId, userId } });
  if (!habit) throw new TRPCError({ code: "NOT_FOUND", message: "Habit not found" });
  if (input.status === "slipped" && habit.kind !== "QUIT") {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Only quit habits can record a slip" });
  }

  const date = dateKeyToUtcDate(input.dateKey);
  const existing = await db.habitLog.findUnique({
    where: { habitId_date: { habitId: habit.id, date } },
  });
  const wasCompleted = existing?.completed ?? false;

  const flags = {
    completed: input.status === "done",
    skipped: input.status === "skipped",
    slipped: input.status === "slipped",
  };

  let value = existing?.value ?? 0;
  if (input.value !== undefined) value = input.value;
  else if (input.status === "done") {
    // Manual "done" on a timer habit counts as hitting the target.
    value = habit.kind === "TIMER" ? Math.max(value, habit.targetPerDay) : Math.max(value, 1);
  } else if (input.status === "none") value = 0;

  const log = await db.habitLog.upsert({
    where: { habitId_date: { habitId: habit.id, date } },
    update: { ...flags, value, note: input.note ?? existing?.note },
    create: { habitId: habit.id, date, ...flags, value, note: input.note },
  });

  if (flags.completed || flags.skipped) await db.scheduledPush.deleteMany({ where: { key: `later:${habit.id}` } }); // no need to ask again

  const previousStreak =
    (await db.habitStreak.findUnique({ where: { habitId: habit.id } }))?.currentStreak ?? 0;

  const serverToday = localDateKey();
  const anchorKey =
    input.todayKey ?? (input.dateKey > serverToday ? input.dateKey : serverToday);
  const streak = await updateStreak(db, habit.id, anchorKey);

  // Milestones are in days; weekly habits count seven per week but say "weeks"
  const unit = habit.weeklyTarget ? 7 : 1;
  const milestone =
    habit.kind !== "QUIT" && log.completed
      ? milestoneReached(previousStreak * unit, streak.currentStreak * unit)
      : null;
  const milestoneText = habit.weeklyTarget ? `${streak.currentStreak}-week` : `${milestone}-day`;
  if (milestone) {
    const title = `${milestoneText} streak!`;
    const message = `"${habit.title}" has a ${milestoneText} streak. Keep it growing!`;
    await db.notification.create({
      data: { userId, type: "STREAK_MILESTONE", title, message },
    });
    pushSoon(db, userId, "habits", { title, body: message, url: `/habits/${habit.id}`, tag: "milestone" });
  }

  if (wasCompleted !== log.completed) {
    await applyLinkedGoalProgress(db, userId, habit, log.completed, input.dateKey);
  }

  return { log, streak, milestone, milestoneText };
}

/** Adds focused minutes to a TIMER (or any) habit's day, completing it at target. */
export async function addHabitMinutes(
  db: DbClient,
  userId: string,
  habitId: string,
  dateKey: DateKey,
  todayKey: DateKey,
  minutes: number
) {
  const habit = await db.habit.findFirst({ where: { id: habitId, userId } });
  if (!habit) throw new TRPCError({ code: "NOT_FOUND", message: "Habit not found" });
  const existing = await db.habitLog.findUnique({
    where: { habitId_date: { habitId, date: dateKeyToUtcDate(dateKey) } },
  });
  const value = (existing?.value ?? 0) + minutes;
  const reached = habit.kind === "TIMER" ? value >= habit.targetPerDay : true;
  return setHabitLog(db, userId, {
    habitId,
    dateKey,
    todayKey,
    status: reached || existing?.completed ? "done" : "none",
    value,
  });
}

export async function updateStreak(db: DbClient, habitId: string, todayKey: DateKey) {
  const habit = await db.habit.findUnique({
    where: { id: habitId },
    select: {
      frequency: true,
      customDays: true,
      kind: true,
      startDate: true,
      weeklyTarget: true,
      userId: true,
    },
  });
  if (!habit) throw new TRPCError({ code: "NOT_FOUND", message: "Habit not found" });

  const settings = await db.userSettings.findUnique({ where: { userId: habit.userId } });
  const vacation = vacationOf(settings);

  let currentStreak: number;
  let lastCompletedAt: Date | null = null;

  if (habit.kind === "QUIT") {
    const slips = await db.habitLog.findMany({
      where: { habitId, slipped: true },
      orderBy: { date: "desc" },
      take: 50,
      select: { date: true },
    });
    currentStreak = computeQuitStreak({
      slipKeys: new Set(slips.map((l) => utcDateToKey(new Date(l.date)))),
      startKey: utcDateToKey(habit.startDate),
      todayKey,
    });
  } else {
    const logs = await db.habitLog.findMany({
      where: { habitId, OR: [{ completed: true }, { skipped: true }] },
      orderBy: { date: "desc" },
      take: 500,
      select: { date: true, completed: true, skipped: true },
    });
    const completedKeys = new Set<DateKey>();
    const skippedKeys = new Set<DateKey>();
    for (const l of logs) {
      const k = utcDateToKey(new Date(l.date));
      if (l.completed) completedKeys.add(k);
      else if (l.skipped) skippedKeys.add(k);
    }
    if (habit.weeklyTarget && habit.weeklyTarget > 0) {
      // Flexible "N× per week" habits streak in weeks.
      currentStreak = computeWeeklyStreak({
        completedKeys,
        skippedKeys,
        todayKey,
        weeklyTarget: habit.weeklyTarget,
        weekStartDay: settings?.weekStartDay ?? 1,
        vacation,
        startDateKey: utcDateToKey(habit.startDate),
      });
    } else {
      currentStreak = computeStreak({
        completedKeys,
        skippedKeys,
        todayKey,
        frequency: habit.frequency as Frequency,
        customDays: habit.customDays,
        vacation,
      }).currentStreak;
    }
    lastCompletedAt = logs.find((l) => l.completed)?.date ?? null;
  }

  const existing = await db.habitStreak.findUnique({ where: { habitId } });
  const longestStreak = Math.max(currentStreak, existing?.longestStreak ?? 0);

  return db.habitStreak.upsert({
    where: { habitId },
    update: { currentStreak, longestStreak, lastCompletedAt },
    create: { habitId, currentStreak, longestStreak, lastCompletedAt },
  });
}

/**
 * When a habit's completion changes, adjust progress on any active goal
 * linked to that habit (one completion = +1) and auto-complete goals that
 * reach their target.
 */
async function applyLinkedGoalProgress(
  db: DbClient,
  userId: string,
  habit: { id: string; title: string },
  completed: boolean,
  dateKey: DateKey
) {
  const day = dateKeyToUtcDate(dateKey);
  const goals = await db.goal.findMany({
    where: {
      userId,
      linkedHabitId: habit.id,
      status: { in: ["NOT_STARTED", "IN_PROGRESS"] },
      startDate: { lte: new Date(`${dateKey}T23:59:59.999Z`) },
      endDate: { gte: day },
    },
  });

  for (const goal of goals) {
    const nextValue = Math.max(0, goal.currentValue + (completed ? 1 : -1));
    const reachedTarget = goal.targetValue != null && nextValue >= goal.targetValue;

    await db.goal.update({
      where: { id: goal.id },
      data: { currentValue: nextValue, status: reachedTarget ? "COMPLETED" : "IN_PROGRESS" },
    });

    if (reachedTarget) {
      await db.notification.create({
        data: {
          userId,
          type: "GOAL_COMPLETED",
          title: "Goal completed!",
          message: `"${goal.title}" reached its target of ${goal.targetValue}${goal.unit ? ` ${goal.unit}` : ""} — powered by your "${habit.title}" habit.`,
        },
      });
      pushSoon(db, userId, "goals", { title: "Goal completed 🎉", body: `“${goal.title}” is done. Well earned.`, url: "/goals", tag: `goal-${goal.id}` });
    }
  }
}
