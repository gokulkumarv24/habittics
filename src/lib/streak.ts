/**
 * Pure streak logic — no DB access so it can be unit-tested.
 *
 * Streaks are frequency-aware (non-scheduled days never break a streak) and
 * include a "streak freeze": up to GRACE_FREEZES_PER_MONTH missed scheduled
 * days per calendar month are forgiven, bridging the streak without adding
 * to its length.
 *
 * Forgiveness extras:
 * - Planned rest (skipped) days never break, never add.
 * - Vacation days (inside a UserSettings vacation range) never break, never add.
 * - Habits with a `weeklyTarget` ("3× per week") streak in WEEKS: a past week
 *   extends the streak when it reaches the target; the in-progress week is
 *   pending rather than broken, and vacation shrinks what a week needs.
 * - computeMomentum scores the trailing window as a completion percentage.
 */

import {
  addDaysToKey,
  dayOfWeekOfKey,
  monthOfKey,
  weekStartKeyOf,
  type DateKey,
} from "@/lib/dates";

export type Frequency = "DAILY" | "WEEKDAYS" | "WEEKENDS" | "CUSTOM";

export const GRACE_FREEZES_PER_MONTH = 1;
export const STREAK_MILESTONES = [7, 14, 30, 60, 100, 365] as const;

/** Inclusive vacation window from UserSettings (both ends are DateKeys). */
export interface VacationRange {
  start: DateKey;
  until: DateKey;
}

/** True when `key` falls inside the vacation window (no window → never). */
export function isOnVacationKey(key: DateKey, vacation?: VacationRange | null): boolean {
  return !!vacation && key >= vacation.start && key <= vacation.until;
}

/** First (inclusive) and last (inclusive) day of the week containing `key`. */
export function weekRangeOf(
  key: DateKey,
  weekStartDay = 1
): { start: DateKey; end: DateKey } {
  const start = weekStartKeyOf(key, weekStartDay);
  return { start, end: addDaysToKey(start, 6) };
}

/** Completions in the week containing `key`, counting only days up to `key`. */
export function completionsInWeek(
  completedKeys: Set<DateKey>,
  key: DateKey,
  weekStartDay = 1
): number {
  const { start } = weekRangeOf(key, weekStartDay);
  let done = 0;
  for (let d = 0; d < 7; d++) {
    const k = addDaysToKey(start, d);
    if (k > key) break;
    if (completedKeys.has(k)) done++;
  }
  return done;
}

export function isScheduledOnKey(
  frequency: Frequency,
  customDays: number[],
  key: DateKey
): boolean {
  const day = dayOfWeekOfKey(key); // 0=Sun … 6=Sat
  switch (frequency) {
    case "DAILY":
      return true;
    case "WEEKDAYS":
      return day >= 1 && day <= 5;
    case "WEEKENDS":
      return day === 0 || day === 6;
    case "CUSTOM":
      return customDays.includes(day);
    default:
      return true;
  }
}

/**
 * Is this habit asking for attention on `key`? Flexible habits are due until
 * the week's target is met; on vacation nothing is due. Anything already logged
 * that day stays listed, so it can be seen and undone.
 */
export function isHabitDue(
  h: { kind: string; frequency: string; customDays: number[]; weeklyTarget?: number | null },
  key: DateKey,
  ctx: { weekDone: number; loggedToday: boolean; vacation?: VacationRange | null }
): boolean {
  if (h.kind === "QUIT") return false;
  if (ctx.loggedToday) return true;
  if (isOnVacationKey(key, ctx.vacation)) return false;
  if (h.weeklyTarget) return ctx.weekDone < h.weeklyTarget;
  return isScheduledOnKey(h.frequency as Frequency, h.customDays, key);
}

/** "5w" for weekly habits, "33d" for daily ones. */
export function streakShort(h: { weeklyTarget?: number | null; streak?: { currentStreak: number } | null }): string {
  return `${h.streak?.currentStreak ?? 0}${h.weeklyTarget ? "w" : "d"}`;
}

export interface StreakInput {
  completedKeys: Set<DateKey>;
  /** Planned rest days: treated like non-scheduled days (never break, never add). */
  skippedKeys?: Set<DateKey>;
  todayKey: DateKey;
  frequency: Frequency;
  customDays: number[];
  /** Vacation window: scheduled days inside it never break, never add. */
  vacation?: VacationRange | null;
  maxLookbackDays?: number;
}

export interface StreakResult {
  currentStreak: number;
  /** True when a miss ended the count (false: ran out of history to look at). */
  broke: boolean;
  /** Missed scheduled days that were bridged by a freeze. */
  freezesUsed: DateKey[];
}

export function computeStreak({
  completedKeys,
  skippedKeys,
  todayKey,
  frequency,
  customDays,
  vacation,
  maxLookbackDays = 400,
}: StreakInput): StreakResult {
  let currentStreak = 0;
  let broke = false;
  const freezesUsed: DateKey[] = [];
  const freezesByMonth = new Map<string, number>();

  let key = todayKey;
  for (let i = 0; i < maxLookbackDays; i++) {
    if (
      isScheduledOnKey(frequency, customDays, key) &&
      !skippedKeys?.has(key) &&
      !isOnVacationKey(key, vacation)
    ) {
      if (completedKeys.has(key)) {
        currentStreak++;
      } else if (i === 0) {
        // Today is still in progress — an incomplete today never breaks a streak.
      } else {
        const month = monthOfKey(key);
        const used = freezesByMonth.get(month) ?? 0;
        if (used < GRACE_FREEZES_PER_MONTH) {
          freezesByMonth.set(month, used + 1);
          freezesUsed.push(key);
        } else {
          broke = true;
          break;
        }
      }
    }
    key = addDaysToKey(key, -1);
  }

  // Freezes that bridged nothing (no completion further back) are not real bridges;
  // trim trailing freezes so an isolated freeze can't extend past the last completion.
  while (
    freezesUsed.length > 0 &&
    freezesUsed[freezesUsed.length - 1] < oldestCompletionAtOrBefore(completedKeys, todayKey)
  ) {
    freezesUsed.pop();
  }

  return { currentStreak, broke, freezesUsed };
}

function oldestCompletionAtOrBefore(completedKeys: Set<DateKey>, todayKey: DateKey): DateKey {
  let oldest = todayKey;
  for (const k of completedKeys) {
    if (k <= todayKey && k < oldest) oldest = k;
  }
  return oldest;
}

export interface WeeklyStreakInput {
  completedKeys: Set<DateKey>;
  /** Planned rest days shrink that week's target. */
  skippedKeys?: Set<DateKey>;
  todayKey: DateKey;
  /** Times per week the habit must be done (1–7). */
  weeklyTarget: number;
  weekStartDay?: number;
  vacation?: VacationRange | null;
  /** Weeks that ended before the habit started don't count. */
  startDateKey?: DateKey;
  maxLookbackWeeks?: number;
}

/**
 * Streak for flexible "N× per week" habits, counted in WEEKS. A week that
 * reaches the target adds one. Vacation and rest days shrink what a week needs
 * (4 days away from a 3× habit leaves 1); meeting only that reduced amount keeps
 * the streak without adding to it. The current week is pending, never breaking.
 */
export function weeklyStreakDetail({
  completedKeys,
  skippedKeys,
  todayKey,
  weeklyTarget,
  weekStartDay = 1,
  vacation,
  startDateKey,
  maxLookbackWeeks = 260,
}: WeeklyStreakInput): { currentStreak: number; broke: boolean } {
  let currentStreak = 0;
  let weekStart = weekStartKeyOf(todayKey, weekStartDay);

  for (let w = 0; w < maxLookbackWeeks; w++) {
    if (startDateKey && addDaysToKey(weekStart, 6) < startDateKey) break;
    let done = 0;
    let off = 0;
    for (let d = 0; d < 7; d++) {
      const k = addDaysToKey(weekStart, d);
      if (completedKeys.has(k)) done++;
      else if (isOnVacationKey(k, vacation) || skippedKeys?.has(k)) off++;
    }
    if (done >= weeklyTarget) currentStreak++;
    else if (w > 0 && done < Math.floor((weeklyTarget * (7 - off)) / 7)) return { currentStreak, broke: true };
    weekStart = addDaysToKey(weekStart, -7);
  }
  return { currentStreak, broke: false };
}

export function computeWeeklyStreak(input: WeeklyStreakInput): number {
  return weeklyStreakDetail(input).currentStreak;
}

export interface MomentumInput {
  completedKeys: Set<DateKey>;
  /** Planned rest days — excluded from the denominator. */
  skippedKeys?: Set<DateKey>;
  todayKey: DateKey;
  frequency: Frequency;
  customDays: number[];
  /** When set, momentum is measured against the weekly target, not scheduled days. */
  weeklyTarget?: number | null;
  weekStartDay?: number;
  vacation?: VacationRange | null;
  startDateKey?: DateKey;
  windowDays?: number;
}

/**
 * Rolling completion score (0–100) over the trailing `windowDays`, excluding
 * today (still in progress), planned rest days and vacation days. For
 * weekly-target habits the denominator is the pro-rated weekly target.
 * Returns 100 when nothing is due yet — nothing has been missed.
 */
export function computeMomentum({
  completedKeys,
  skippedKeys,
  todayKey,
  frequency,
  customDays,
  weeklyTarget,
  weekStartDay = 1,
  vacation,
  startDateKey,
  windowDays = 30,
}: MomentumInput): number {
  const windowStart = addDaysToKey(todayKey, -windowDays);

  if (weeklyTarget && weeklyTarget > 0) {
    let done = 0;
    for (const k of completedKeys) {
      if (k >= windowStart && k <= todayKey) done++;
    }
    let expected = 0;
    const currentWeekStart = weekStartKeyOf(todayKey, weekStartDay);
    for (let ws = weekStartKeyOf(windowStart, weekStartDay); ws <= todayKey; ws = addDaysToKey(ws, 7)) {
      const weekEnd = addDaysToKey(ws, 6);
      if (startDateKey && weekEnd < startDateKey) continue;
      if (vacation && vacation.start <= ws && vacation.until >= weekEnd) continue;
      if (ws === currentWeekStart) {
        // Pro-rate the in-progress week by how many days have elapsed.
        const elapsed = ((dayOfWeekOfKey(todayKey) - weekStartDay + 7) % 7) + 1;
        expected += (weeklyTarget * elapsed) / 7;
      } else {
        expected += weeklyTarget;
      }
    }
    return expected <= 0 ? 100 : Math.min(100, Math.round((done / expected) * 100));
  }

  let due = 0;
  let done = 0;
  for (let k = windowStart; k < todayKey; k = addDaysToKey(k, 1)) {
    if (startDateKey && k < startDateKey) continue;
    if (!isScheduledOnKey(frequency, customDays, k)) continue;
    if (skippedKeys?.has(k)) continue;
    if (isOnVacationKey(k, vacation)) continue;
    due++;
    if (completedKeys.has(k)) done++;
  }
  return due === 0 ? 100 : Math.min(100, Math.round((done / due) * 100));
}

/** Milestone crossed when a streak moves from `previous` to `current`, if any. */
export function milestoneReached(previous: number, current: number): number | null {
  for (const m of STREAK_MILESTONES) {
    if (previous < m && current >= m) return m;
  }
  return null;
}

/**
 * Streak for a QUIT habit: whole days since the most recent slip, or since
 * the habit started if the user never slipped. A slip today resets to 0.
 */
export function computeQuitStreak({
  slipKeys,
  startKey,
  todayKey,
}: {
  slipKeys: Set<DateKey>;
  startKey: DateKey;
  todayKey: DateKey;
}): number {
  let lastSlip: DateKey | null = null;
  for (const k of slipKeys) {
    if (k <= todayKey && (lastSlip === null || k > lastSlip)) lastSlip = k;
  }
  const from = lastSlip ?? startKey;
  if (from > todayKey) return 0;
  const days = Math.round(
    (Date.parse(`${todayKey}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000
  );
  return Math.max(0, days);
}
