"use client";

import { useEffect, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import { useGame } from "../store";
import { clampDelta } from "./loop";
import { uTime } from "./surface";
import { govern, governorStart, MIN_SCALE, nextScale, typicalFps, WINDOW_SEC, type Quality } from "./quality";

/** Measures the real frame rate, reports it, and lets "auto" quality react to it. */
export function Governor({ tier, auto, ceiling, onTier }: { tier: Quality; auto: boolean; ceiling: Quality; onTier: (t: Quality) => void }) {
  const state = useRef(governorStart(tier));
  const win = useRef({ frames: [] as number[], time: 0, skip: 1 });
  useEffect(() => {
    if (state.current.tier !== tier) state.current = governorStart(tier);
    win.current = { frames: [], time: 0, skip: 1 }; // the frames right after a change don't count
  }, [tier, auto]);
  useFrame((_, dt) => {
    const w = win.current;
    if (dt > 0.5 || !useGame.getState().ready) return; // coming back from a hidden tab, or not drawing yet
    w.frames.push(dt);
    w.time += dt;
    if (w.time < WINDOW_SEC) return;
    const fps = typicalFps(w.frames);
    w.frames = [];
    w.time = 0;
    if (w.skip > 0) return void w.skip--;
    useGame.setState({ fps: Math.round(fps) });
    if (!auto) return;
    const { renderScale } = useGame.getState();
    if (tier !== "high" && renderScale !== null && renderScale > MIN_SCALE) {
      const next = nextScale(renderScale, fps);
      if (next < renderScale) {
        useGame.setState({ renderScale: next });
        w.skip = 1;
        return; // see what that brings before touching the tier
      }
    }
    state.current = govern(state.current, fps, ceiling);
    if (state.current.tier !== tier) onTier(state.current.tier);
  });
  return null;
}

/** Drives every shader animation (wind, sea, snow) from one clock. */
export function Ticker({ still }: { still: boolean }) {
  useFrame((_, dt) => {
    if (!still) uTime.value += clampDelta(dt);
  });
  return null;
}
