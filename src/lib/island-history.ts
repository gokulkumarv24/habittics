import { computeQuitStreak, computeStreak, weeklyStreakDetail, STREAK_MILESTONES, type Frequency, type VacationRange } from "./streak";
import { addDaysToKey, dateKeyToUtcDate, type DateKey } from "./dates";
import { computeXp, getStage, levelForXp } from "./garden";
import { pinesFor } from "./island";

/** Rebuilds what the island looked like on past days, from dated activity. */

export interface HistoryInput {
  todayKey: DateKey;
  weekStartDay: number;
  vacation: VacationRange | null;
  level: number; // today's level: the past can never be above it
  habits: {
    id: string;
    kind: string;
    species: string;
    frequency: Frequency;
    customDays: number[];
    weeklyTarget: number | null;
    startKey: DateKey;
    completed: Set<DateKey>;
    skipped: Set<DateKey>;
    slipped: Set<DateKey>;
  }[];
  /** One entry per event, on the day it happened */
  tasks: DateKey[];
  checkIns: DateKey[];
  reviews: DateKey[];
  goals: { id: string; color: string; key: DateKey }[];
  focus: { key: DateKey; minutes: number }[];
  flowers: DateKey[];
}

export interface HistoryFrame {
  key: DateKey;
  level: number;
  pines: number;
  flowers: number;
  goals: { id: string; color: string }[];
  /** null = not planted yet. Same order as the habit list. */
  plots: ({ id: string; crystal: boolean; species: string; stage: number; days: number } | null)[];
}

export const MAX_FRAMES = 60;

/** Evenly spaced days from first to last, both included. */
export function frameKeys(first: DateKey, last: DateKey, max = MAX_FRAMES): DateKey[] {
  const days = Math.round((dateKeyToUtcDate(last).getTime() - dateKeyToUtcDate(first).getTime()) / 86_400_000);
  if (days <= 0) return [last];
  const n = Math.min(max, days + 1);
  return Array.from({ length: n }, (_, i) => addDaysToKey(first, Math.round((i / (n - 1)) * days)));
}

export function buildHistory(h: HistoryInput): HistoryFrame[] {
  const firsts = h.habits.map((x) => [...x.completed].reduce((m, k) => (k < m ? k : m), x.startKey));
  if (!firsts.length) return [];
  const planted = new Map(h.habits.map((x, i) => [x.id, firsts[i]]));
  const first = firsts.reduce((m, k) => (k < m ? k : m));
  const longest = new Map<string, number>();
  const upTo = (keys: DateKey[], day: DateKey) => keys.filter((k) => k <= day).length;

  return frameKeys(first > h.todayKey ? h.todayKey : first, h.todayKey).map((key) => {
    let completions = 0;
    const plots = h.habits.map((x) => {
      if (planted.get(x.id)! > key) return null;
      const startDateKey = planted.get(x.id)!;
      for (const k of x.completed) if (k <= key) completions++;
      const quit = x.kind === "QUIT";
      const days = quit
        ? computeQuitStreak({ slipKeys: new Set([...x.slipped].filter((k) => k <= key)), startKey: x.startKey, todayKey: key })
        : x.weeklyTarget
          ? weeklyStreakDetail({ completedKeys: x.completed, skippedKeys: x.skipped, todayKey: key, weeklyTarget: x.weeklyTarget, weekStartDay: h.weekStartDay, vacation: h.vacation, startDateKey }).currentStreak * 7
          : computeStreak({ completedKeys: x.completed, skippedKeys: x.skipped, todayKey: key, frequency: x.frequency, customDays: x.customDays, vacation: h.vacation }).currentStreak;
      longest.set(x.id, Math.max(longest.get(x.id) ?? 0, days));
      return { id: x.id, crystal: quit, species: x.species, stage: getStage(days), days };
    });
    const focusMinutes = h.focus.reduce((s, f) => s + (f.key <= key ? f.minutes : 0), 0);
    const milestones = [...longest.values()].reduce((s, l) => s + STREAK_MILESTONES.filter((m) => l >= m).length, 0);
    const xp = computeXp({ completions, tasksDone: upTo(h.tasks, key), checkIns: upTo(h.checkIns, key), reviews: upTo(h.reviews, key), focusMinutes, milestones });
    return {
      key,
      level: Math.min(h.level, levelForXp(xp)),
      pines: pinesFor(focusMinutes),
      flowers: upTo(h.flowers, key),
      goals: h.goals.filter((g) => g.key <= key).slice(0, 16).map(({ id, color }) => ({ id, color })),
      plots,
    };
  });
}
