/** Tiny vibration helper. No-ops where unsupported (iOS Safari, desktop). */
const PATTERNS = {
  tap: 8,
  success: [12, 40, 18],
  warning: [30, 60, 30],
  heavy: 35,
} as const;

export function haptic(kind: keyof typeof PATTERNS = "tap") {
  if (typeof navigator === "undefined" || !("vibrate" in navigator)) return;
  if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  try {
    navigator.vibrate(PATTERNS[kind] as number | number[]);
  } catch {
    /* ignore */
  }
}
