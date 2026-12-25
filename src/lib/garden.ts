/**
 * Gamification: XP, levels and unlockable plant species.
 * XP is derived from data the user already created (never stored), so it can
 * never drift out of sync with their real history.
 */

export const XP_RULES = {
  completion: 10,
  task: 5,
  checkIn: 5,
  review: 25,
  focusMinutesPerXp: 5, // 1 XP per 5 focused minutes
  milestone: 50, // per streak milestone ever reached, per habit
} as const;

export interface XpInputs {
  completions: number;
  tasksDone?: number;
  checkIns: number;
  reviews: number;
  focusMinutes: number;
  milestones: number;
}

export function computeXp(i: XpInputs): number {
  return (
    i.completions * XP_RULES.completion +
    (i.tasksDone ?? 0) * XP_RULES.task +
    i.checkIns * XP_RULES.checkIn +
    i.reviews * XP_RULES.review +
    Math.floor(i.focusMinutes / XP_RULES.focusMinutesPerXp) +
    i.milestones * XP_RULES.milestone
  );
}

/** Total XP needed to *reach* `level` (level 1 = 0 XP; each level costs 100 more than the last). */
export function xpForLevel(level: number): number {
  const n = Math.max(0, level - 1);
  return (100 * n * (n + 1)) / 2;
}

export function levelForXp(xp: number): number {
  let level = 1;
  while (xpForLevel(level + 1) <= xp) level++;
  return level;
}

export function levelProgress(xp: number) {
  const level = levelForXp(xp);
  const floor = xpForLevel(level);
  const ceil = xpForLevel(level + 1);
  return {
    level,
    xp,
    intoLevel: xp - floor,
    levelSize: ceil - floor,
    pct: Math.round(((xp - floor) / (ceil - floor)) * 100),
  };
}

export type SpeciesId =
  | "sprout"
  | "fern"
  | "tulip"
  | "sunflower"
  | "cactus"
  | "lotus"
  | "cherry";

export interface Species {
  id: SpeciesId;
  name: string;
  unlockLevel: number;
  blurb: string;
  leaf: string; // hex, used for share cards / previews
  bloom: string;
}

export const SPECIES: Species[] = [
  { id: "sprout", name: "Wildflower", unlockLevel: 1, blurb: "Where every garden begins.", leaf: "#16a34a", bloom: "#facc15" },
  { id: "fern", name: "Fern", unlockLevel: 2, blurb: "Quiet, steady, unstoppable.", leaf: "#15803d", bloom: "#15803d" },
  { id: "tulip", name: "Tulip", unlockLevel: 3, blurb: "Blooms for the consistent.", leaf: "#22c55e", bloom: "#f43f5e" },
  { id: "sunflower", name: "Sunflower", unlockLevel: 5, blurb: "Always turns toward the light.", leaf: "#65a30d", bloom: "#f59e0b" },
  { id: "cactus", name: "Cactus", unlockLevel: 7, blurb: "Thrives through dry spells.", leaf: "#0d9488", bloom: "#ec4899" },
  { id: "lotus", name: "Lotus", unlockLevel: 10, blurb: "Rises clean from the mud.", leaf: "#059669", bloom: "#f472b6" },
  { id: "cherry", name: "Cherry Blossom", unlockLevel: 15, blurb: "Rare, fleeting, legendary.", leaf: "#16a34a", bloom: "#fbcfe8" },
];

export function getSpecies(id: string | null | undefined): Species {
  return SPECIES.find((s) => s.id === id) ?? SPECIES[0];
}

export function isSpeciesUnlocked(id: string, level: number): boolean {
  const s = SPECIES.find((x) => x.id === id);
  return !!s && level >= s.unlockLevel;
}

/** Growth stage 0 (seed) to 5 (in bloom) for a streak in days. */
export function getStage(streak: number): number {
  if (streak <= 0) return 0;
  if (streak <= 3) return 1;
  if (streak <= 7) return 2;
  if (streak <= 14) return 3;
  if (streak <= 29) return 4;
  return 5;
}
