/**
 * Pure world rules for the 3D Habit Island (no three.js here, so it's testable
 * and cheap to import). The scene components turn these numbers into meshes.
 */

/** Deterministic hash → [0,1). */
function hash(x: number, z: number) {
  const s = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** Smooth value noise in [0,1]. */
export function noise2(x: number, z: number) {
  const xi = Math.floor(x), zi = Math.floor(z);
  const xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash(xi, zi), b = hash(xi + 1, zi), c = hash(xi, zi + 1), d = hash(xi + 1, zi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/** Island surface height. Positive inside the island, dips below sea level (0) at the shore. */
export function islandHeight(x: number, z: number, radius: number) {
  const d = Math.hypot(x, z) / radius;
  const dome = 1 - d * d; // 1 at centre → 0 at the rim → negative outside
  const detail = (noise2(x * 0.35, z * 0.35) - 0.5) * 0.6 + (noise2(x * 1.1 + 7, z * 1.1 - 3) - 0.5) * 0.18;
  return dome * 1.4 + detail * Math.max(0, dome + 0.2) - 0.12;
}

/** Island grows with garden level — consistency literally expands your world. */
export function islandRadiusFor(level: number) {
  return Math.min(16, 9 + Math.max(0, level - 1) * 0.6);
}

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

/** Even, organic placement for habits: a sunflower (golden-angle) spiral. */
export function habitPositions(count: number, radius: number): [number, number][] {
  const usable = radius * 0.68;
  return Array.from({ length: count }, (_, i) => {
    const r = usable * Math.sqrt((i + 0.6) / Math.max(count, 1));
    const a = i * GOLDEN_ANGLE + 0.6;
    return [Math.cos(a) * r, Math.sin(a) * r];
  });
}

/** Points on a ring (monuments for completed goals, wandering paths, lanterns). */
export function ringPositions(count: number, ringRadius: number, startAngle = 0): [number, number][] {
  return Array.from({ length: count }, (_, i) => {
    const a = startAngle + (i / Math.max(count, 1)) * Math.PI * 2;
    return [Math.cos(a) * ringRadius, Math.sin(a) * ringRadius];
  });
}

export const MINUTES_PER_PINE = 25;
export const MAX_PINES = 60;

/** Every 25 focused minutes leaves one permanent pine on the island. */
export function pinesFor(focusMinutes: number) {
  return Math.min(MAX_PINES, Math.floor(focusMinutes / MINUTES_PER_PINE));
}

/** Spots for the focus grove: scattered on land, clear of everything in `avoid`. `salt` gives another pattern. */
export function grovePositions(count: number, radius: number, avoid: { x: number; z: number; r: number }[], salt = 0): [number, number][] {
  const out: [number, number][] = [];
  for (let i = 0; out.length < count && i < 1500; i++) {
    const a = hash(i, 5.3 + salt) * Math.PI * 2;
    const d = radius * (0.3 + 0.52 * Math.sqrt(hash(i, 9.1 + salt)));
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    if (avoid.some((o) => Math.hypot(x - o.x, z - o.z) < o.r + 0.75)) continue;
    if (out.some(([ox, oz]) => Math.hypot(x - ox, z - oz) < 0.85)) continue;
    out.push([x, z]);
  }
  return out;
}

export interface Decoration {
  id: "lanterns" | "dock" | "windmill" | "lighthouse" | "rainbow";
  name: string;
  level: number;
}

/** Long-term rewards: the island gains landmarks as your garden level rises. */
export const DECORATIONS: Decoration[] = [
  { id: "lanterns", name: "Path lanterns", level: 2 },
  { id: "dock", name: "Wooden dock", level: 4 },
  { id: "windmill", name: "Windmill", level: 6 },
  { id: "lighthouse", name: "Lighthouse", level: 9 },
  { id: "rainbow", name: "Everlasting rainbow", level: 12 },
];

export function unlockedDecorations(level: number) {
  return DECORATIONS.filter((d) => level >= d.level).map((d) => d.id);
}

/**
 * This week's consistency (0-100), or null with no history yet. What's done today
 * counts; what's still open today doesn't, so completing something can only help.
 */
export function weekConsistency(days: { dateKey: string; total: number; completed: number }[], todayKey: string): number | null {
  let total = 0, done = 0;
  for (const d of days) {
    if (d.dateKey > todayKey) continue;
    total += d.dateKey === todayKey ? d.completed : d.total;
    done += d.completed;
  }
  return total ? Math.round((done / total) * 100) : null;
}

export type SkyPhase = "night" | "dawn" | "day" | "dusk";

/** Sun direction and light mood from the local clock (fractional hours). */
export function skyFor(hours: number) {
  const phase: SkyPhase = hours < 5.5 || hours >= 20.5 ? "night" : hours < 8 ? "dawn" : hours < 17.5 ? "day" : "dusk";
  // Sun travels east→west between 6:00 and 18:00; below the horizon otherwise.
  const t = (hours - 6) / 12; // 0 sunrise … 1 sunset
  const angle = Math.PI * Math.min(1.1, Math.max(-0.1, t));
  const elevation = Math.sin(angle);
  return {
    phase,
    sun: [Math.cos(angle) * 30, Math.max(-5, elevation * 30), -12] as [number, number, number],
    sunIntensity: phase === "night" ? 0.7 : phase === "day" ? 2.2 : 1.2,
    ambient: phase === "night" ? 1 : phase === "day" ? 0.7 : 0.55,
    fog: phase === "night" ? "#0b1324" : phase === "dawn" ? "#fde2c4" : phase === "dusk" ? "#f6c6a8" : "#cfe8f7",
  };
}
