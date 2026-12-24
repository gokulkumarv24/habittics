/**
 * Game-loop math (pure). Rendering runs every animation frame; gameplay
 * (movement, collisions) advances in fixed 60 Hz steps so it behaves the same
 * on a 60 Hz phone and a 144 Hz monitor, and the leftover fraction is used to
 * interpolate what's drawn between steps.
 */
export const FIXED_STEP = 1 / 60;
export const MAX_FRAME_DELTA = 0.05; // clamp: a stalled tab must not "teleport" the world

export function clampDelta(dt: number) {
  return Math.min(Math.max(dt, 0), MAX_FRAME_DELTA);
}

/** Advances the accumulator; returns how many fixed steps to run and the interpolation alpha. */
export function accumulate(accumulator: number, frameDelta: number, step = FIXED_STEP, maxSteps = 5) {
  let acc = accumulator + clampDelta(frameDelta);
  let steps = 0;
  while (acc >= step && steps < maxSteps) {
    acc -= step;
    steps++;
  }
  if (steps === maxSteps) acc = Math.min(acc, step); // spiral-of-death guard
  return { steps, accumulator: acc, alpha: acc / step };
}
