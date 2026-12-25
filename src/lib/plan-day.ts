/** Rules for following a day plan: what's now, running late, repairing the day, learning from it. */
import { freeSlots, toHHmm, toMinutes } from "./plan-parse";
import { firstOccurrence } from "./recurrence";
import { dateKeyToUtcDate, type DateKey } from "./dates";

export const DAY_START = "07:00";
export const DAY_END = "22:00";
const LAST_MINUTE = 23 * 60 + 59;

export interface PlanBlock {
  id: string;
  startTime: string | null;
  endTime: string | null;
  completed: boolean;
  priority?: number;
}
export interface Move {
  id: string;
  startTime: string;
  endTime: string;
}

export const startOf = (b: { startTime: string | null }) => toMinutes(b.startTime!);
export const endOf = (b: { startTime: string | null; endTime: string | null }) => (b.endTime ? toMinutes(b.endTime) : startOf(b) + 30);

/** The block to do now, the one after it, and those whose time ran out unfinished. */
export function nowAndNext<T extends PlanBlock>(blocks: T[], now: number) {
  const open = blocks.filter((b) => b.startTime && !b.completed).sort((a, b) => startOf(a) - startOf(b));
  return {
    current: open.filter((b) => startOf(b) <= now && endOf(b) > now).at(-1) ?? null,
    next: open.find((b) => startOf(b) > now) ?? null,
    late: open.filter((b) => endOf(b) <= now),
  };
}

/** Makes a block longer and pushes only what it runs into; gaps absorb the delay. */
export function extendBlock(blocks: PlanBlock[], id: string, minutes: number): Move[] {
  const target = blocks.find((b) => b.id === id);
  if (!target?.startTime) return [];
  const oldEnd = endOf(target);
  let end = Math.min(LAST_MINUTE, oldEnd + minutes);
  const moves: Move[] = [{ id, startTime: target.startTime, endTime: toHHmm(end) }];
  const after = blocks.filter((b) => b.id !== id && b.startTime && !b.completed && startOf(b) >= oldEnd).sort((a, b) => startOf(a) - startOf(b));
  for (const b of after) {
    if (startOf(b) >= end) break;
    const len = endOf(b) - startOf(b);
    if (end + len > LAST_MINUTE) break; // no room left today: leave it, "Fix my day" can move it
    moves.push({ id: b.id, startTime: toHHmm(end), endTime: toHHmm(end + len) });
    end += len;
  }
  return moves;
}

export interface Repair {
  moves: (Move & { shortened: boolean })[];
  /** No room left today, least important first to go */
  overflow: string[];
}

/**
 * Finds new times for blocks that were missed. Blocks still ahead stay where
 * they are (they may be appointments). Important ones choose first; when only a
 * smaller gap is left, a block may shrink to half, never less than 15 minutes.
 */
export function repairDay(blocks: PlanBlock[], now: number, opts: { busy?: { startTime: string; endTime: string }[]; top?: Set<string>; dayEnd?: string } = {}): Repair {
  const { late } = nowAndNext(blocks, now);
  const ahead = blocks.filter((b) => b.startTime && !b.completed && endOf(b) > now).map((b) => ({ startTime: b.startTime, endTime: toHHmm(endOf(b)) }));
  const from = Math.ceil((now + 5) / 15) * 15;
  const slots = from >= LAST_MINUTE ? [] : freeSlots([...ahead, ...(opts.busy ?? [])], DAY_START, opts.dayEnd ?? DAY_END, toHHmm(from));
  const rank = (b: PlanBlock) => (opts.top?.has(b.id) ? 10 : 0) + (b.priority ?? 0);
  const out: Repair = { moves: [], overflow: [] };
  for (const b of [...late].sort((x, y) => rank(y) - rank(x) || startOf(x) - startOf(y))) {
    const want = endOf(b) - startOf(b);
    const least = Math.max(15, Math.ceil(want / 2 / 5) * 5);
    const slot = slots.find(([s, e]) => e - s >= want) ?? slots.filter(([s, e]) => e - s >= least).sort((x, y) => y[1] - y[0] - (x[1] - x[0]))[0];
    if (!slot) {
      out.overflow.push(b.id);
      continue;
    }
    const len = Math.min(want, Math.floor((slot[1] - slot[0]) / 5) * 5);
    out.moves.push({ id: b.id, startTime: toHHmm(slot[0]), endTime: toHHmm(slot[0] + len), shortened: len < want });
    slot[0] += len + 5;
  }
  out.moves.sort((a, b) => a.startTime.localeCompare(b.startTime));
  out.overflow.reverse();
  return out;
}

/** Does a repeating block happen on this day? */
export function repeatsOn(rule: string, startKey: DateKey, day: DateKey): boolean {
  if (day < startKey) return false;
  if (rule.startsWith("every:")) return Math.round((dateKeyToUtcDate(day).getTime() - dateKeyToUtcDate(startKey).getTime()) / 86_400_000) % Number(rule.slice(6)) === 0;
  return firstOccurrence(rule, day) === day;
}

export const PLAN_DAYS_PER_WEEK = 5; // two days off are always free

export const sameTitle = (t: string) => t.trim().toLowerCase().replace(/\s+/g, " ");
const median = (n: number[]) => [...n].sort((a, b) => a - b)[Math.floor(n.length / 2)];

export interface RealityRow {
  title: string;
  planned: number; // minutes
  focused: number;
}
export interface RealityItem {
  title: string;
  count: number;
  planned: number;
  focused: number;
  /** Better length for next time, when reality clearly differs */
  suggest: number | null;
}

/** Planned length against focused time, per kind of block. Needs three samples before it advises. */
export function learnFrom(rows: RealityRow[]): { ratio: number | null; items: RealityItem[] } {
  const used = rows.filter((r) => r.planned > 0 && r.focused >= 5);
  const groups = new Map<string, RealityRow[]>();
  for (const r of used) groups.set(sameTitle(r.title), [...(groups.get(sameTitle(r.title)) ?? []), r]);
  const items = [...groups.values()].map((g) => {
    const planned = median(g.map((r) => r.planned)), focused = median(g.map((r) => r.focused));
    const rounded = Math.max(10, Math.round(focused / 5) * 5);
    const differs = Math.abs(focused - planned) >= Math.max(10, planned * 0.2);
    return { title: g[g.length - 1].title, count: g.length, planned, focused, suggest: g.length >= 3 && differs ? rounded : null };
  });
  const planned = used.reduce((s, r) => s + r.planned, 0), focused = used.reduce((s, r) => s + r.focused, 0);
  return { ratio: used.length >= 3 ? Math.round((focused / planned) * 100) : null, items: items.sort((a, b) => Number(!!b.suggest) - Number(!!a.suggest) || b.count - a.count) };
}
