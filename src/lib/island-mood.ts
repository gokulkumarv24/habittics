import type { Season } from "./season";

/** Colours of light, sky and sea through the day. No three.js here, so it stays testable. */
export interface Mood {
  top: string;
  horizon: string;
  sun: string;
  sunPower: number;
  /** Fill light: cool colours here are what make shadows blue */
  fill: string;
  fillPower: number;
  bounce: string;
  shallow: string;
  deep: string;
}

const NIGHT: Mood = { top: "#081226", horizon: "#22365c", sun: "#9fb8ff", sunPower: 1.1, fill: "#5f7fc4", fillPower: 1.5, bounce: "#22314f", shallow: "#2f7f95", deep: "#0f2c4f" };
const DAWN: Mood = { top: "#7fa6d8", horizon: "#ffd9b8", sun: "#ffc48a", sunPower: 2.4, fill: "#adbcec", fillPower: 1.9, bounce: "#8a7a6a", shallow: "#8fd6cf", deep: "#4f8fb5" };
const DAY: Mood = { top: "#3f97e0", horizon: "#c2e4fa", sun: "#fff0d2", sunPower: 3.1, fill: "#a8ccf8", fillPower: 1.75, bounce: "#7f9468", shallow: "#63dcd0", deep: "#1f8ec4" };
const GOLD: Mood = { top: "#6d8fd0", horizon: "#ffd29a", sun: "#ffb765", sunPower: 3, fill: "#a9b4ea", fillPower: 2, bounce: "#94775a", shallow: "#8fd3c0", deep: "#3d83ad" };
const PINK: Mood = { top: "#4b4f96", horizon: "#ff9f8c", sun: "#ff8f66", sunPower: 2.1, fill: "#9c97de", fillPower: 2.2, bounce: "#6f5872", shallow: "#a993b8", deep: "#4a5f98" };

const DAY_PLAN: [number, Mood][] = [[0, NIGHT], [5, NIGHT], [6.5, DAWN], [8.5, DAY], [15.5, DAY], [17.5, GOLD], [19, PINK], [20.5, NIGHT], [24, NIGHT]];

const hex = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
export const mixHex = (a: string, b: string, t: number) => `#${hex(a).map((v, i) => Math.round(v + (hex(b)[i] - v) * t).toString(16).padStart(2, "0")).join("")}`;

/** Each season leans the light a little: fresh, clear, golden or icy. */
const SEASON_LIGHT: Record<Season, { sun: string; fill: string; bounce: string; amount: number }> = {
  spring: { sun: "#fff3dc", fill: "#c6dcff", bounce: "#8fb36a", amount: 0.2 },
  summer: { sun: "#ffedc0", fill: "#a8ccf8", bounce: "#8aa35a", amount: 0.15 },
  autumn: { sun: "#ffc987", fill: "#b9b6e0", bounce: "#a87f45", amount: 0.4 },
  winter: { sun: "#ffeedd", fill: "#9dbdf5", bounce: "#c3d4ea", amount: 0.45 },
};

export function moodFor(hours: number, season: Season): Mood {
  const h = ((hours % 24) + 24) % 24;
  const i = DAY_PLAN.findIndex(([at], n) => n > 0 && h <= at);
  const [from, a] = DAY_PLAN[i - 1], [to, b] = DAY_PLAN[i];
  const raw = (h - from) / (to - from), t = raw * raw * (3 - 2 * raw);
  const m = {} as Record<keyof Mood, string | number>;
  for (const k of Object.keys(a) as (keyof Mood)[]) {
    const x = a[k], y = b[k];
    m[k] = typeof x === "string" ? mixHex(x, y as string, t) : x + ((y as number) - x) * t;
  }
  const s = SEASON_LIGHT[season];
  for (const k of ["sun", "fill", "bounce"] as const) m[k] = mixHex(m[k] as string, s[k], s.amount * (h > 6 && h < 19.5 ? 1 : 0.3));
  if (season === "winter") m.sunPower = (m.sunPower as number) * 0.8;
  return m as unknown as Mood;
}

/** Under storm clouds: colours sink to slate, the sun is a dim patch and most light comes from everywhere. */
export function overcast(m: Mood, amount = 1): Mood {
  const grey = (c: string, dim: number, t: number) => {
    const [r, g, b] = hex(c), l = Math.round((r * 0.3 + g * 0.59 + b * 0.11) * dim), at = (k: number) => Math.min(255, Math.round(l * k)).toString(16).padStart(2, "0");
    return mixHex(c, `#${at(0.93)}${at(1)}${at(1.09)}`, t * amount);
  };
  return { ...m, top: grey(m.top, 0.62, 0.85), horizon: grey(m.horizon, 0.72, 0.8), sun: grey(m.sun, 0.8, 0.8), fill: grey(m.fill, 0.92, 0.6), bounce: grey(m.bounce, 0.8, 0.5), shallow: grey(m.shallow, 0.66, 0.62), deep: grey(m.deep, 0.62, 0.6), sunPower: m.sunPower * (1 - 0.34 * amount) };
}
