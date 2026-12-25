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
  /** Film stage: "tilt" softens the edges, "lens" focuses by real distance. null draws straight to the screen */
  film: { focus: "tilt" | "lens"; samples: number; /** Share of full resolution the 3D picture starts at */ scale: number } | null;
  /** Steps through each raymarched cloud; 0 uses solid ones */
  cloudSteps: number;
  /** Softbox reflections */
  studio: boolean;
  mist: number;
  /** Stars at night */
  stars: number;
  /** Visible sunbeams */
  shafts: number;
  /** Contact-hardening shadows and a mirrored island in the sea */
  cinematic: boolean;
}

export const QUALITY: Record<Quality, QualitySettings> = {
  low: { dpr: [1, 1.3], shadowMap: 512, grass: 500, flowers: 90, detail: 0.5, film: null, cloudSteps: 0, studio: false, mist: 0, shafts: 0, stars: 4000, cinematic: false },
  medium: { dpr: [1, 1.6], shadowMap: 1024, grass: 1100, flowers: 180, detail: 0.8, film: { focus: "tilt", samples: 0, scale: 0.85 }, cloudSteps: 7, studio: false, mist: 7, shafts: 6, stars: 8000, cinematic: false },
  high: { dpr: [1, 1.75], shadowMap: 2048, grass: 2000, flowers: 280, detail: 1, film: { focus: "lens", samples: 4, scale: 1 }, cloudSteps: 20, studio: true, mist: 16, shafts: 10, stars: 12000, cinematic: true },
};

/** High on a phone: every effect, sized for a small dense screen and a warm pocket. */
export const PHONE_HIGH: QualitySettings = { ...QUALITY.high, dpr: [1, 2], shadowMap: 1024, grass: 1500, flowers: 240, film: { focus: "lens", samples: 2, scale: 0.8 }, cloudSteps: 12, mist: 6, shafts: 5 };
export const settingsFor = (tier: Quality, touch: boolean) => (touch && tier === "high" ? PHONE_HIGH : QUALITY[tier]);

/** How far "auto" may climb. Strong phones may try high; it only stays if it is truly smooth. */
export function autoCeiling(d: { touch: boolean; memory?: number; cores?: number; apple?: boolean }): Quality {
  if (!d.touch) return "high";
  return d.apple || ((d.memory ?? 0) >= 8 && (d.cores ?? 0) >= 8) ? "high" : "medium";
}

export const QUALITY_KEY = "habitflow:island-quality";

/** Starting tier. "Auto" steps down by itself when a device can't keep up. */
export function startingQuality(device: { coarse: boolean; memory?: number; cores?: number }): Quality {
  const { coarse, memory = 8, cores = 8 } = device;
  // A phone draws far fewer pixels than a laptop, so all but the weakest start on medium
  if (coarse) return memory <= 3 || cores <= 4 ? "low" : "medium";
  return memory <= 4 || cores <= 2 ? "low" : "medium"; // "high" has to be earned by measured speed
}

export function detectQuality(): Quality {
  const n = navigator as Navigator & { deviceMemory?: number };
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  return startingQuality({ coarse, memory: n.deviceMemory ?? 8, cores: n.hardwareConcurrency });
}

const LEARNED_KEY = "habitflow:island-tier-2";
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

export function detectCeiling(touch: boolean): Quality {
  const n = navigator as Navigator & { deviceMemory?: number };
  // iPhones and iPads don't tell their memory
  return autoCeiling({ touch, memory: n.deviceMemory, cores: n.hardwareConcurrency, apple: /iP(hone|ad|od)/.test(n.userAgent) || (n.platform === "MacIntel" && n.maxTouchPoints > 1) });
}

export const WINDOW_SEC = 3;
const TOO_SLOW = 42;
const SMOOTH = 55;
const CRAWLING = 32; // the high tier gets no second chance below this
const PLENTY = 56;
const PATIENCE = 4; // good windows needed before trying a higher tier

/** Frame rate of the typical frame, so a few long ones (saving, loading) don't count. */
export function typicalFps(frameTimes: number[]): number {
  const sorted = [...frameTimes].sort((a, b) => a - b);
  return 1 / (sorted[Math.floor(sorted.length / 2)] || 1);
}

export const MIN_SCALE = 0.62;
/**
 * Adaptive resolution: a slow window first makes the 3D picture a little smaller,
 * which is barely visible, before a whole tier is given up. It never grows back
 * while the island is open, so the picture doesn't pulse.
 */
export function nextScale(scale: number, fps: number): number {
  return fps >= SMOOTH ? scale : Math.max(MIN_SCALE, Math.round(scale * (fps < TOO_SLOW ? 0.8 : 0.9) * 100) / 100);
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
  // High is a luxury: it has to be as smooth as the tier below it
  if (fps < (s.tier === "high" ? SMOOTH : TOO_SLOW)) {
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
