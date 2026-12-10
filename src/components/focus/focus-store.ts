"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

export type FocusMode = "focus" | "break";
export type FocusStatus = "idle" | "running" | "paused" | "finished";

interface FocusState {
  status: FocusStatus;
  mode: FocusMode;
  durationSec: number;
  /** Epoch ms when a running timer ends (wall-clock based, survives reloads). */
  endsAt: number | null;
  /** Seconds left while paused. */
  remainingSec: number;
  /** Unique per started session; used to log each session exactly once. */
  sessionId: string | null;
  habitId: string | null;
  planItemId: string | null;
  taskId: string | null;
  completeTaskOnFinish: boolean;
  label: string | null;
  /** sessionId already reported to the server — prevents double logging. */
  loggedSessionId: string | null;
  completedFocusCount: number;

  start: (opts: {
    minutes: number;
    mode?: FocusMode;
    habitId?: string | null;
    planItemId?: string | null;
    taskId?: string | null;
    completeTaskOnFinish?: boolean;
    label?: string | null;
  }) => void;
  pause: () => void;
  resume: () => void;
  reset: () => void;
  finish: () => void;
  markLogged: (sessionId: string) => void;
}

export const useFocusStore = create<FocusState>()(
  persist(
    (set, get) => ({
      status: "idle",
      mode: "focus",
      durationSec: 25 * 60,
      endsAt: null,
      remainingSec: 25 * 60,
      sessionId: null,
      habitId: null,
      planItemId: null,
      taskId: null,
      completeTaskOnFinish: false,
      label: null,
      loggedSessionId: null,
      completedFocusCount: 0,

      start: ({ minutes, mode = "focus", habitId = null, planItemId = null, taskId = null, completeTaskOnFinish = false, label = null }) => {
        const durationSec = Math.round(minutes * 60);
        set({
          status: "running",
          mode,
          durationSec,
          remainingSec: durationSec,
          endsAt: Date.now() + durationSec * 1000,
          sessionId: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          habitId,
          planItemId,
          taskId,
          completeTaskOnFinish,
          label,
        });
      },
      pause: () => {
        const { endsAt, status } = get();
        if (status !== "running" || !endsAt) return;
        set({ status: "paused", remainingSec: Math.max(0, Math.round((endsAt - Date.now()) / 1000)), endsAt: null });
      },
      resume: () => {
        const { status, remainingSec } = get();
        if (status !== "paused") return;
        set({ status: "running", endsAt: Date.now() + remainingSec * 1000 });
      },
      reset: () => set({ status: "idle", endsAt: null, remainingSec: get().durationSec, sessionId: null }),
      finish: () =>
        set((s) => ({
          status: "finished",
          endsAt: null,
          remainingSec: 0,
          completedFocusCount: s.mode === "focus" ? s.completedFocusCount + 1 : s.completedFocusCount,
        })),
      markLogged: (sessionId) => set({ loggedSessionId: sessionId }),
    }),
    { name: "habitflow:focus-timer" }
  )
);

/** Seconds remaining right now. */
export function remainingNow(s: Pick<FocusState, "status" | "endsAt" | "remainingSec">): number {
  if (s.status === "running" && s.endsAt) return Math.max(0, Math.ceil((s.endsAt - Date.now()) / 1000));
  return s.remainingSec;
}

/** Minutes actually focused in the current session (for early stops). */
export function elapsedMinutes(s: Pick<FocusState, "status" | "endsAt" | "remainingSec" | "durationSec">): number {
  return Math.floor((s.durationSec - remainingNow(s)) / 60);
}

export function formatClock(sec: number) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}
