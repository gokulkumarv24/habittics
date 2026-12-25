"use client";

import { create } from "zustand";
import { lineFor, type SpeechMoment } from "@/lib/creature-lines";
import { soundscape } from "./systems/soundscape";

/**
 * Game state shared between the 3D scene (systems run inside the render loop)
 * and the DOM HUD. Hot values (movement vector, player position) live in refs
 * on the store and are mutated without re-rendering React.
 */
export type CameraMode = "overview" | "explore" | "decorate" | "sky";

export interface Splash {
  x: number;
  y: number;
  z: number;
  t0: number;
  /** Landing dust instead of water */
  dust?: boolean;
}

interface GameState {
  mode: CameraMode;
  selectedId: string | null;
  nearbyId: string | null;
  /** What a creature is saying; `n` picks who says it */
  /** Another moment to look at in the sky view; null = now */
  time: { hours: number; days: number } | null;
  /** Measured frame rate, refreshed every few seconds */
  fps: number | null;
  /** Everything is prepared and the first picture can be drawn */
  ready: boolean;
  /** Resolution of the 3D picture, 0-1; null when it is drawn straight to the screen */
  renderScale: number | null;
  speech: { text: string; n: number } | null;
  setMode: (m: CameraMode) => void;
  select: (id: string | null) => void;
  setNearby: (id: string | null) => void;
  /** live, non-reactive values (read inside useFrame) */
  live: {
    move: { x: number; z: number }; // input direction, -1..1
    player: { x: number; z: number; yaw: number };
    splashes: Splash[];
    interactRequested: boolean;
    /** One camera request at a time, answered by the camera rig */
    view: { kind: "in" | "out" | "reset" } | { kind: "fly"; x: number; z: number } | null;
    footprints: { x: number; z: number; yaw: number; side: 1 | -1; t0: number }[];
    cheeredAt: number; // creatures jump for a moment after this
  };
}

export const useGame = create<GameState>()((set) => ({
  mode: "overview",
  selectedId: null,
  nearbyId: null,
  time: null,
  fps: null,
  ready: false,
  renderScale: null,
  speech: null,
  setMode: (mode) => set({ mode }),
  select: (selectedId) => set({ selectedId }),
  setNearby: (nearbyId) => set((s) => (s.nearbyId === nearbyId ? s : { nearbyId })),
  live: { move: { x: 0, z: 0 }, player: { x: 0, z: 2, yaw: 0 }, splashes: [], interactRequested: false, view: null, footprints: [], cheeredAt: -1e9 },
}));

/** Queue a water splash (rendered by the pooled particle system). */
export function emitSplash(x: number, y: number, z: number) {
  soundscape.splash();
  useGame.getState().live.cheeredAt = performance.now();
  const live = useGame.getState().live;
  live.splashes.push({ x, y, z, t0: performance.now() });
  if (live.splashes.length > 12) live.splashes.shift();
}

let quiet: ReturnType<typeof setTimeout> | undefined;
/** Lets one creature say a line for a few seconds. */
export function speak(moment: SpeechMoment) {
  const n = Math.floor(Math.random() * 1000);
  useGame.setState({ speech: { text: lineFor(moment, n), n } });
  clearTimeout(quiet);
  quiet = setTimeout(() => useGame.setState({ speech: null }), 3500);
}

/** A puff of dust where something lands. */
export function emitDust(x: number, y: number, z: number) {
  useGame.getState().live.splashes.push({ x, y, z, t0: performance.now(), dust: true });
}
