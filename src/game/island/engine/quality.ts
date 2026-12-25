/**
 * Three quality tiers. "Auto" picks a starting tier from the device, then moves
 * up or down with the measured frame rate; players can also fix one themselves.
 */
export const TIERS = ["low", "medium", "high"] as const;
export type Quality = (typeof TIERS)[number];
export type QualityChoice = Quality | "auto";

export interface QualitySettings {
  dpr: [number, number];
  shadowMap: number;
  grass: number;
  flowers: number;
  /** Share of leaves, drifts, snowflakes and similar small things */
  detail: number;
  glow: boolean;
}

export const QUALITY: Record<Quality, QualitySettings> = {
  low: { dpr: [1, 1.25], shadowMap: 512, grass: 500, flowers: 90, detail: 0.5, glow: false },
  medium: { dpr: [1, 1.5], shadowMap: 1024, grass: 1100, flowers: 180, detail: 0.8, glow: false },
  high: { dpr: [1, 1.75], shadowMap: 2048, grass: 2000, flowers: 280, detail: 1, glow: true },
};

export const QUALITY_KEY = "habitflow:island-quality";

/** Starting tier: phones never start on high. */
export function startingQuality(device: { coarse: boolean; memory?: number; cores?: number }): Quality {
  const { coarse, memory = 8, cores = 8 } = device;
  if (coarse) return memory >= 6 && cores >= 8 ? "medium" : "low";
  return memory <= 4 || cores <= 2 ? "low" : "medium"; // "high" has to be earned by measured speed
}

export function detectQuality(): Quality {
  const n = navigator as Navigator & { deviceMemory?: number };
  // Browsers that don't report memory (iPhones) start on low and work their way up
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  return startingQuality({ coarse, memory: n.deviceMemory ?? (coarse ? 4 : 8), cores: n.hardwareConcurrency });
}

const LEARNED_KEY = "habitflow:island-tier";
const REMEMBER_MS = 14 * 86_400_000;

/** What "auto" learned on this device: where to start, and which tier was too heavy. */
export function recall(now = Date.now()): { tier: Quality; ceiling: Quality } | null {
  try {
    const v = JSON.parse(localStorage.getItem(LEARNED_KEY) ?? "null");
    return v && TIERS.includes(v.tier) && TIERS.includes(v.ceiling) && now - v.at < REMEMBER_MS ? v : null;
  } catch {
    return null;
  }
}
export function remember(from: Quality, to: Quality) {
  // Only "high was too heavy" is worth remembering as a limit; a slow spell on medium may just be a busy phone
  const ceiling = from === "high" && to === "medium" ? "medium" : recall()?.ceiling ?? "high";
  localStorage.setItem(LEARNED_KEY, JSON.stringify({ tier: to, ceiling, at: Date.now() }));
}

export const WINDOW_SEC = 3;
const TOO_SLOW = 42;
const CRAWLING = 32; // the high tier gets no second chance below this
const PLENTY = 56;
const PATIENCE = 4; // good windows needed before trying a higher tier

/** Frame rate of the typical frame, so a few long ones (saving, loading) don't count. */
export function typicalFps(frameTimes: number[]): number {
  const sorted = [...frameTimes].sort((a, b) => a - b);
  return 1 / (sorted[Math.floor(sorted.length / 2)] || 1);
}

export interface GovernorState {
  tier: Quality;
  good: number;
  bad: number;
  /** How often each tier has turned out too heavy */
  failed: Partial<Record<Quality, number>>;
}
export const governorStart = (tier: Quality): GovernorState => ({ tier, good: 0, bad: 0, failed: {} });

/**
 * One step per measured window. Drops after a few slow windows (sooner from high), climbs after a
 * longer good stretch, and gives up on a tier that has failed twice, so it can
 * recover from a hiccup without flickering between tiers.
 */
export function govern(s: GovernorState, fps: number, ceiling: Quality = "high"): GovernorState {
  const i = TIERS.indexOf(s.tier);
  if (fps < TOO_SLOW) {
    const bad = s.bad + 1;
    const patience = s.tier === "high" ? (fps < CRAWLING ? 1 : 2) : 3;
    if (bad < patience || i === 0) return { ...s, bad, good: 0 };
    return { tier: TIERS[i - 1], good: 0, bad: 0, failed: { ...s.failed, [s.tier]: (s.failed[s.tier] ?? 0) + 1 } };
  }
  if (fps < PLENTY) return { ...s, good: 0, bad: 0 };
  const next = TIERS[i + 1];
  const good = s.good + 1;
  const fails = next ? s.failed[next] ?? 0 : 0;
  if (!next || i >= TIERS.indexOf(ceiling) || fails >= 2 || good < PATIENCE * (1 + fails * 3)) return { ...s, good, bad: 0 };
  return { ...s, tier: next, good: 0, bad: 0 };
}
