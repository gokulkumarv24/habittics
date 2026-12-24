/**
 * Quality tiers. Phones start on "low"; the performance monitor can step any
 * device down at runtime if the frame rate drops (dynamic resolution).
 */
export type Quality = "low" | "high";

export const QUALITY = {
  low: { dpr: [1, 1.25] as [number, number], shadowMap: 512, grass: 700, flowers: 120, antialias: false },
  high: { dpr: [1, 1.75] as [number, number], shadowMap: 1024, grass: 1800, flowers: 260, antialias: true },
};

export function initialQuality(): Quality {
  if (typeof window === "undefined") return "high";
  const coarse = window.matchMedia("(pointer: coarse)").matches;
  const lowMemory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory !== undefined && (navigator as Navigator & { deviceMemory?: number }).deviceMemory! <= 4;
  return coarse || lowMemory ? "low" : "high";
}
