"use client";

import { create } from "zustand";
import { soundscape } from "./systems/soundscape";

/**
 * Game state shared between the 3D scene (systems run inside the render loop)
 * and the DOM HUD. Hot values (movement vector, player position) live in refs
 * on the store and are mutated without re-rendering React.
 */
export type CameraMode = "overview" | "explore";

export interface Splash {
  x: number;
  y: number;
  z: number;
  t0: number;
}

interface GameState {
  mode: CameraMode;
  selectedId: string | null;
  nearbyId: string | null;
  setMode: (m: CameraMode) => void;
  select: (id: string | null) => void;
  setNearby: (id: string | null) => void;
  /** live, non-reactive values (read inside useFrame) */
  live: {
    move: { x: number; z: number }; // input direction, -1..1
    player: { x: number; z: number; yaw: number };
    splashes: Splash[];
    interactRequested: boolean;
  };
}

export const useGame = create<GameState>()((set) => ({
  mode: "overview",
  selectedId: null,
  nearbyId: null,
  setMode: (mode) => set({ mode }),
  select: (selectedId) => set({ selectedId }),
  setNearby: (nearbyId) => set((s) => (s.nearbyId === nearbyId ? s : { nearbyId })),
  live: { move: { x: 0, z: 0 }, player: { x: 0, z: 2, yaw: 0 }, splashes: [], interactRequested: false },
}));

/** Queue a water splash (rendered by the pooled particle system). */
export function emitSplash(x: number, y: number, z: number) {
  soundscape.splash();
  const live = useGame.getState().live;
  live.splashes.push({ x, y, z, t0: performance.now() });
  if (live.splashes.length > 12) live.splashes.shift();
}
