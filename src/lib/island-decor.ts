/** Decorations a player places by hand. Rules only; the shapes live in src/game/island. */

export interface DecorMetrics {
  level: number;
  bestStreak: number;
  goals: number;
  focusMinutes: number;
  quests: number;
}

export interface DecorItem {
  id: string;
  name: string;
  /** Footprint radius in world units */
  r: number;
  /** Flat things can be walked over and may touch each other */
  flat?: boolean;
  max?: number;
  unlock?: { by: keyof DecorMetrics; at: number };
}

export const DECOR_ITEMS: DecorItem[] = [
  { id: "path", name: "Stepping stone", r: 0.3, flat: true },
  { id: "flowerbed", name: "Flower bed", r: 0.45 },
  { id: "fence", name: "Fence", r: 0.35, unlock: { by: "bestStreak", at: 3 } },
  { id: "bench", name: "Bench", r: 0.5, unlock: { by: "bestStreak", at: 7 } },
  { id: "mailbox", name: "Mailbox", r: 0.25, unlock: { by: "focusMinutes", at: 60 } },
  { id: "campfire", name: "Campfire", r: 0.4, unlock: { by: "focusMinutes", at: 300 } },
  { id: "picnic", name: "Picnic blanket", r: 0.6, flat: true, unlock: { by: "quests", at: 3 } },
  { id: "arch", name: "Flower arch", r: 0.55, unlock: { by: "quests", at: 7 } },
  { id: "pond", name: "Pond", r: 0.8, max: 3, unlock: { by: "bestStreak", at: 14 } },
  { id: "house", name: "Small house", r: 1, max: 2, unlock: { by: "level", at: 5 } },
  { id: "fountain", name: "Fountain", r: 0.7, max: 2, unlock: { by: "goals", at: 1 } },
  { id: "statue", name: "Statue", r: 0.5, max: 4, unlock: { by: "goals", at: 3 } },
];
export const MAX_DECOR = 80;

/**
 * x and z are fractions of the island radius, so decorations stay on land as the
 * island grows. `at` is the day it was placed (used by the time-lapse).
 */
export interface PlacedItem {
  item: string;
  x: number;
  z: number;
  rot: number;
  at: string;
}

export const getDecor = (id: string) => DECOR_ITEMS.find((d) => d.id === id);
export const isUnlocked = (d: DecorItem, m: DecorMetrics) => !d.unlock || m[d.unlock.by] >= d.unlock.at;

export function unlockText(d: DecorItem): string {
  if (!d.unlock) return "Free";
  const { by, at } = d.unlock;
  return {
    level: `Garden level ${at}`,
    bestStreak: `${at}-day streak`,
    goals: at === 1 ? "Complete a goal" : `Complete ${at} goals`,
    focusMinutes: at >= 60 ? `Focus ${at / 60} ${at === 60 ? "hour" : "hours"}` : `Focus ${at} minutes`,
    quests: `Finish ${at} quests`,
  }[by];
}

/** Reads a stored layout, dropping anything unknown or malformed. */
export function parseLayout(raw: unknown): PlacedItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((p): p is PlacedItem => !!p && typeof p === "object" && !!getDecor(p.item) && [p.x, p.z, p.rot].every(Number.isFinite) && typeof p.at === "string")
    .slice(0, MAX_DECOR);
}

/** Why a new layout can't be saved, or null. Things already placed are never taken away. */
export function layoutProblem(next: Omit<PlacedItem, "at">[], previous: PlacedItem[], m: DecorMetrics): string | null {
  if (next.length > MAX_DECOR) return `You can place up to ${MAX_DECOR} decorations`;
  const count = (list: { item: string }[], id: string) => list.filter((p) => p.item === id).length;
  for (const id of new Set(next.map((p) => p.item))) {
    const d = getDecor(id);
    if (!d) return "Unknown decoration";
    const n = count(next, id);
    if (n <= count(previous, id)) continue;
    if (!isUnlocked(d, m)) return `${d.name} is still locked`;
    if (d.max && n > d.max) return `You can place up to ${d.max} of: ${d.name}`;
  }
  return next.some((p) => Math.hypot(p.x, p.z) > 1) ? "Decorations must be on the island" : null;
}

/** Whether something with footprint `d` fits at a world position. */
export function canPlace(d: DecorItem, x: number, z: number, height: number, blockers: { x: number; z: number; r: number }[], placed: { x: number; z: number; r: number; flat: boolean }[]): boolean {
  if (height < 0.12) return false;
  if (blockers.some((b) => Math.hypot(x - b.x, z - b.z) < b.r + d.r * 0.9)) return false;
  return !placed.some((p) => Math.hypot(x - p.x, z - p.z) < (d.flat || p.flat ? Math.min(d.r, p.r) * 0.9 : (d.r + p.r) * 0.85));
}
