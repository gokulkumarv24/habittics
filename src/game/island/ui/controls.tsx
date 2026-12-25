"use client";

import { useEffect, useRef, useState } from "react";
import { Footprints, LocateFixed, Maximize2, Menu, Minimize2, Minus, Orbit, Plus, SlidersHorizontal, Volume2, VolumeX, X, type LucideIcon, Telescope } from "lucide-react";
import { cn } from "@/lib/utils";
import { SEASONS } from "@/lib/season";
import { TIERS, type QualityChoice } from "../engine/quality";
import type { SeasonChoice, StageControls } from "../island-stage";
import { useGame } from "../store";

// No backdrop blur here: over a moving 3D scene the browser redoes it every frame,
// which cost more than drawing the island itself.
export const glass = "bg-background/90 border shadow-float";
export const iconBtn = `w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${glass}`;

const title = (s: string) => s[0].toUpperCase() + s.slice(1);
const ABOUT: Record<QualityChoice, string> = {
  auto: "Picks the best look your device can keep smooth.",
  low: "Saves battery. No clouds, mist or glow.",
  medium: "Clouds, mist, sunbeams and glow.",
  high: "Adds reflections and soft shadows. Can warm up a phone and use more battery.",
};

export interface IslandAction {
  label: string;
  icon: LucideIcon;
  run: () => void;
  busy?: boolean;
}

/** Buttons shared by your island and a partner's. Phones get one menu instead of a row of icons. */
export function ControlBar({ actions = [], ...c }: StageControls & { actions?: IslandAction[] }) {
  const exploring = useGame((s) => s.mode === "explore");
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    panel.current?.focus();
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [open]);
  const screen: IslandAction = { label: c.fullscreen ? "Exit fullscreen" : "Fullscreen", icon: c.fullscreen ? Minimize2 : Maximize2, run: c.onFullscreen };
  const all = [...actions, screen];

  return (
    <div className="pointer-events-auto flex flex-wrap justify-end gap-1.5 sm:relative">
      <button
        type="button"
        onClick={() => useGame.setState({ mode: exploring ? "overview" : "explore", selectedId: null, nearbyId: null })}
        className={cn("h-11 sm:h-10 px-3.5 sm:px-3 rounded-xl flex items-center gap-1.5 text-sm sm:text-xs font-semibold", exploring ? "bg-primary text-primary-foreground shadow-float" : glass)}
      >
        {exploring ? <Orbit className="w-4 h-4" /> : <Footprints className="w-4 h-4" />} {exploring ? "Overview" : "Walk"}
      </button>
      <button type="button" onClick={c.onSound} className={cn(iconBtn, "hidden sm:flex")} aria-label="Island sound" aria-pressed={c.sound}>
        {c.sound ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
      </button>
      <button type="button" onClick={() => setOpen((o) => !o)} className={cn(iconBtn, "w-11 h-11 sm:w-10 sm:h-10")} aria-label="Island settings" title="Season and graphics" aria-expanded={open}>
        <Menu className="w-5 h-5 sm:hidden" /><SlidersHorizontal className="w-4 h-4 hidden sm:block" />
      </button>
      {all.map((a) => (
        <button key={a.label} type="button" onClick={a.run} disabled={a.busy} className={cn(iconBtn, "hidden sm:flex disabled:opacity-60")} aria-label={a.label} title={a.label}><a.icon className="w-4 h-4" /></button>
      ))}

      {open && (
        <>
          <button type="button" aria-label="Close island settings" onClick={() => setOpen(false)} className="absolute inset-0 z-10 bg-black/25 sm:hidden" />
          <div
            ref={panel}
            tabIndex={-1}
            role="dialog"
            aria-label="Island settings"
            className="absolute z-20 inset-x-0 bottom-0 max-h-[85%] overflow-y-auto overscroll-contain rounded-t-3xl bg-background border-t shadow-float outline-none p-5 space-y-5 pb-[calc(var(--dock)+0.75rem+env(safe-area-inset-bottom))] sm:inset-auto sm:right-0 sm:top-full sm:mt-2 sm:w-80 sm:rounded-2xl sm:border sm:p-4 sm:space-y-4"
            style={{ touchAction: "pan-y" }}
          >
            <div className="flex items-center justify-between sm:hidden">
              <p className="text-base font-semibold">Your island</p>
              <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="w-10 h-10 -mr-2 flex items-center justify-center"><X className="w-5 h-5" /></button>
            </div>
            <div className="grid grid-cols-3 gap-2 sm:hidden">
              {[{ label: c.sound ? "Sound on" : "Sound off", icon: c.sound ? Volume2 : VolumeX, run: c.onSound, stay: true }, ...all].map((a) => (
                <button
                  key={a.label}
                  type="button"
                  disabled={"busy" in a && a.busy}
                  onClick={() => {
                    a.run();
                    if (!("stay" in a)) setOpen(false);
                  }}
                  className={cn("min-h-[4.5rem] rounded-2xl border flex flex-col items-center justify-center gap-1.5 text-xs font-medium active:bg-muted disabled:opacity-60", a.label === "Sound on" && "border-primary bg-primary/10")}
                >
                  <a.icon className="w-5 h-5" /> {a.label}
                </button>
              ))}
            </div>
            <Choice name="Graphics" value={c.quality} onPick={c.onQuality} options={(["auto", ...TIERS] as const).map((t) => [t, t === "auto" ? "Auto" : title(t)])}>
              <p className="text-xs text-muted-foreground">{ABOUT[c.quality]} <span data-testid="perf">Using {title(c.tier)}<Speed /></span></p>
            </Choice>
            <Choice name="Season" value={c.season} onPick={c.onSeason} options={(["auto", ...SEASONS] as SeasonChoice[]).map((s) => [s, s === "auto" ? "Today's" : title(s)])} />
          </div>
        </>
      )}
    </div>
  );
}

function Speed() {
  const fps = useGame((s) => s.fps);
  return fps ? <> · {fps} frames per second</> : null;
}

function Choice<T extends string>({ name, value, options, onPick, children }: { name: string; value: T; options: (readonly [T, string])[]; onPick: (v: T) => void; children?: React.ReactNode }) {
  return (
    <div role="radiogroup" aria-label={name} className="space-y-2">
      <p className="text-sm font-semibold sm:text-xs">{name}</p>
      <div className="flex gap-1.5">
        {options.map(([v, label]) => (
          <button key={v} type="button" role="radio" aria-checked={value === v} onClick={() => onPick(v)} className={cn("flex-1 min-w-0 h-11 sm:h-9 rounded-xl border text-xs font-medium", value === v ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}>{label}</button>
        ))}
      </div>
      {children}
    </div>
  );
}

/** Thumb-sized zoom: closer, further, and back to the whole island. */
export function ZoomPad({ className }: { className?: string }) {
  const ask = (kind: "in" | "out" | "reset") => () => void (useGame.getState().live.view = { kind });
  const btn = "w-11 h-11 flex items-center justify-center active:bg-muted";
  return (
    <div className={cn("pointer-events-auto rounded-2xl overflow-hidden divide-y", glass, className)}>
      <button type="button" className={btn} onClick={ask("in")} aria-label="Zoom in"><Plus className="w-5 h-5" /></button>
      <button type="button" className={btn} onClick={ask("out")} aria-label="Zoom out"><Minus className="w-5 h-5" /></button>
      <button type="button" className={btn} onClick={ask("reset")} aria-label="Show the whole island"><LocateFixed className="w-5 h-5" /></button>
      <button type="button" className={btn} onClick={() => useGame.setState({ mode: "sky", selectedId: null, nearbyId: null })} aria-label="Look at the sky"><Telescope className="w-5 h-5" /></button>
    </div>
  );
}
