"use client";

import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { Pause, Play, Timer } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { localDateKey } from "@/lib/dates";
import { haptic } from "@/lib/haptics";
import { celebrate } from "@/lib/celebrate";
import { formatClock, remainingNow, useFocusStore } from "./focus-store";

function chime() {
  try {
    const ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    [523.25, 659.25, 783.99].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.frequency.value = freq;
      osc.type = "sine";
      gain.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.18);
      gain.gain.exponentialRampToValueAtTime(0.2, ctx.currentTime + i * 0.18 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.18 + 0.6);
      osc.connect(gain).connect(ctx.destination);
      osc.start(ctx.currentTime + i * 0.18);
      osc.stop(ctx.currentTime + i * 0.18 + 0.7);
    });
  } catch {
    /* audio unavailable */
  }
}

async function notify(title: string, body: string) {
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) await reg.showNotification(title, { body, icon: "/icons/icon-192.png", badge: "/icons/badge-96.png", tag: "focus" });
    else new Notification(title, { body, icon: "/icons/icon-192.png" });
  } catch {
    /* ignore */
  }
}

/**
 * Runs app-wide: finishes the timer when time is up (even if the Focus page
 * isn't open), logs focus minutes once, and shows a floating mini-timer.
 */
export function FocusTicker() {
  const state = useFocusStore();
  const pathname = usePathname();
  const utils = trpc.useUtils();
  const complete = trpc.focus.complete.useMutation();
  const [, force] = useState(0);

  // The server keeps a copy of the end time, so it can ring when the app is closed
  const { mutate: focusEnds } = trpc.push.focusEnds.useMutation();
  const told = useRef(false);
  useEffect(() => {
    const s = useFocusStore.getState(), running = s.status === "running" && !!s.endsAt && s.endsAt > Date.now() + 60_000;
    if (!running && !told.current) return;
    if (running && (typeof Notification === "undefined" || Notification.permission !== "granted")) return;
    told.current = running;
    focusEnds({ endsAt: running ? s.endsAt : null, mode: s.mode, minutes: s.durationSec / 60, label: s.label });
  }, [state.status, state.endsAt, focusEnds]);

  useEffect(() => {
    if (state.status !== "running") return;
    const id = setInterval(() => {
      force((n) => n + 1);
      if (remainingNow(useFocusStore.getState()) <= 0) useFocusStore.getState().finish();
    }, 1000);
    return () => clearInterval(id);
  }, [state.status]);

  // Title bar countdown
  useEffect(() => {
    if (state.status !== "running" && state.status !== "paused") return;
    const original = document.title;
    const id = setInterval(() => {
      document.title = `${formatClock(remainingNow(useFocusStore.getState()))} · ${state.mode === "focus" ? "Focus" : "Break"}`;
    }, 1000);
    return () => {
      clearInterval(id);
      document.title = original;
    };
  }, [state.status, state.mode]);

  // Completion side-effects — exactly once per session
  useEffect(() => {
    const s = useFocusStore.getState();
    if (s.status !== "finished" || !s.sessionId || s.loggedSessionId === s.sessionId) return;
    s.markLogged(s.sessionId);
    chime();
    haptic("success");

    if (s.mode === "break") {
      toast("Break's over — ready for another round?");
      void notify("Break's over", "Ready for another focus round?");
      return;
    }

    const minutes = Math.round(s.durationSec / 60);
    void celebrate("small");
    void notify("Focus session complete 🌱", `${minutes} minutes${s.label ? ` on ${s.label}` : ""}. Time for a break.`);
    const key = localDateKey();
    complete
      .mutateAsync({
        minutes,
        dateKey: key,
        todayKey: key,
        habitId: s.habitId ?? undefined,
        planItemId: s.planItemId ?? undefined,
        taskId: s.taskId ?? undefined,
        completeTask: s.completeTaskOnFinish,
        label: s.label ?? undefined,
      })
      .then(() => {
        toast.success(`${minutes} focused minutes logged`, { description: s.label ?? undefined });
        void utils.focus.invalidate();
        void utils.habit.invalidate();
        void utils.garden.invalidate();
        void utils.island.overview.invalidate();
        void utils.task.invalidate();
      })
      .catch(() => toast.error("Couldn't log the session — check your connection"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.status]);

  const active = state.status === "running" || state.status === "paused";
  if (!active || pathname === "/focus") return null;

  return (
    <div className="fixed z-40 left-4 lg:left-auto lg:right-6 bottom-[calc(env(safe-area-inset-bottom)+6.5rem)] lg:bottom-6 animate-scale-in">
      <div className="flex items-center gap-2 pl-3 pr-1.5 py-1.5 rounded-full glass-heavy border border-border/60 shadow-float">
        <Link href="/focus" className="flex items-center gap-2" aria-label="Open focus timer">
          <Timer className={state.mode === "focus" ? "w-4 h-4 text-sky-500" : "w-4 h-4 text-emerald-500"} />
          <span className="font-mono text-sm font-semibold tabular-nums">{formatClock(remainingNow(state))}</span>
          {state.label && <span className="text-xs text-muted-foreground max-w-[110px] truncate hidden sm:inline">{state.label}</span>}
        </Link>
        <button
          type="button"
          onClick={() => (state.status === "running" ? state.pause() : state.resume())}
          className="w-8 h-8 rounded-full bg-primary/10 text-primary flex items-center justify-center hover:bg-primary/20"
          aria-label={state.status === "running" ? "Pause timer" : "Resume timer"}
        >
          {state.status === "running" ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
        </button>
      </div>
    </div>
  );
}
