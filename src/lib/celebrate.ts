"use client";

/** Confetti bursts, lazy-loaded so the library never sits in the main bundle. */
const reduced = () =>
  typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

const GARDEN_COLORS = ["#22c55e", "#16a34a", "#facc15", "#f472b6", "#a3e635", "#fbbf24"];

export async function celebrate(kind: "small" | "big" | "levelup" = "small", origin?: { x: number; y: number }) {
  if (typeof window === "undefined" || reduced()) return;
  const confetti = (await import("canvas-confetti")).default;
  if (kind === "small") {
    confetti({ particleCount: 40, spread: 55, startVelocity: 25, scalar: 0.8, colors: GARDEN_COLORS, origin: origin ?? { y: 0.7 } });
    return;
  }
  const end = Date.now() + (kind === "levelup" ? 1400 : 900);
  (function frame() {
    confetti({ particleCount: 5, angle: 60, spread: 60, origin: { x: 0, y: 0.75 }, colors: GARDEN_COLORS });
    confetti({ particleCount: 5, angle: 120, spread: 60, origin: { x: 1, y: 0.75 }, colors: GARDEN_COLORS });
    if (Date.now() < end) requestAnimationFrame(frame);
  })();
  if (kind === "levelup") {
    confetti({ particleCount: 120, spread: 100, startVelocity: 40, colors: GARDEN_COLORS, shapes: ["circle"], origin: { y: 0.5 } });
  }
}
