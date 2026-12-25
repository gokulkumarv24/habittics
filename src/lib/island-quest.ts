/** Daily island quest: one small, optional goal picked from what the user really has to do today. */

export type QuestKind = "water" | "early" | "habit" | "focus" | "task" | "checkin";

export const VISITORS = [
  { id: "fox", name: "a fox" },
  { id: "turtle", name: "a turtle" },
  { id: "penguin", name: "a penguin" },
  { id: "deer", name: "a deer" },
] as const;
export const visitorName = (id: string) => VISITORS.find((v) => v.id === id)?.name ?? "a visitor";

export interface QuestFacts {
  /** Habits due today */
  due: { id: string; done: boolean; momentum: number | null }[];
  /** Habits done today, and those done before noon */
  done: number;
  doneEarly: number;
  focusMinutes: number;
  tasksDone: number;
  openTasks: number;
  checkedIn: boolean;
  /** Local hour, 0-23 */
  hour: number;
}

export interface Quest {
  kind: QuestKind;
  target: number;
  habitId: string | null;
}

/** Same seed, same number in [0,1). */
export function seeded(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

/** Every quest that is possible today and not already finished. */
export function questOptions(f: QuestFacts): Quest[] {
  const open = f.due.filter((h) => !h.done);
  const out: Quest[] = [];
  if (open.length >= 2) {
    const target = f.done + Math.min(3, open.length);
    out.push({ kind: "water", target, habitId: null });
    if (f.hour < 10) out.push({ kind: "early", target: f.doneEarly + 2, habitId: null });
  }
  if (open.length) {
    // The habit that most needs a win today
    const weakest = [...open].sort((a, b) => (a.momentum ?? 100) - (b.momentum ?? 100))[0];
    out.push({ kind: "habit", target: 1, habitId: weakest.id });
  }
  if (f.focusMinutes < 15) out.push({ kind: "focus", target: 15, habitId: null });
  if (f.openTasks > 0) out.push({ kind: "task", target: f.tasksDone + 1, habitId: null });
  if (!f.checkedIn) out.push({ kind: "checkin", target: 1, habitId: null });
  return out;
}

export function pickQuest(f: QuestFacts, seed: string): Quest | null {
  const options = questOptions(f);
  return options.length ? options[Math.floor(seeded(seed) * options.length)] : null;
}

/** Half the quests leave a rare flower for good, half bring a visitor for the day. */
export function pickReward(seed: string): string {
  const n = seeded(`${seed}|reward`);
  return n < 0.5 ? "flower" : VISITORS[Math.floor((n - 0.5) * 2 * VISITORS.length)].id;
}

export function questProgress(q: Quest, f: QuestFacts): number {
  const value = {
    water: f.done,
    early: f.doneEarly,
    habit: f.due.some((h) => h.id === q.habitId && h.done) ? 1 : 0,
    focus: f.focusMinutes,
    task: f.tasksDone,
    checkin: f.checkedIn ? 1 : 0,
  }[q.kind];
  return Math.min(value, q.target);
}

export function questText(q: { kind: QuestKind; target: number; habitTitle?: string | null }): string {
  return {
    water: `Water ${q.target} plants today`,
    early: `Water ${q.target} plants before noon`,
    habit: `Water “${q.habitTitle ?? "your plant"}”`,
    focus: `Focus for ${q.target} minutes`,
    task: q.target === 1 ? "Finish one task" : `Finish ${q.target} tasks`,
    checkin: "Check in with your mood",
  }[q.kind];
}
export const QUEST_LINK: Partial<Record<QuestKind, string>> = { focus: "/focus", task: "/tasks", checkin: "/journal" };
