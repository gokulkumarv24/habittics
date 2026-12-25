"use client";

import { useState } from "react";
import { Footprints, Maximize2, Minimize2, Orbit, SlidersHorizontal, Volume2, VolumeX } from "lucide-react";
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

/** Buttons shared by your island and a partner's: walk, sound, season, fullscreen. */
export function ControlBar({ sound, onSound, season, onSeason, quality, tier, onQuality, fullscreen, onFullscreen, children }: StageControls & { children?: React.ReactNode }) {
  const mode = useGame((s) => s.mode);
  const fps = useGame((s) => s.fps);
  const [open, setOpen] = useState(false);
  const exploring = mode === "explore";
  const row = "flex items-center justify-between gap-3 text-xs font-medium";
  const select = "h-9 rounded-lg border bg-background px-2 text-xs";
  return (
    <div className="pointer-events-auto relative flex flex-wrap justify-end gap-1.5">
      <button
        type="button"
        onClick={() => useGame.setState({ mode: exploring ? "overview" : "explore", selectedId: null, nearbyId: null })}
        className={cn("h-10 px-3 rounded-xl flex items-center gap-1.5 text-xs font-semibold", exploring ? "bg-primary text-primary-foreground shadow-float" : glass)}
      >
        {exploring ? <Orbit className="w-4 h-4" /> : <Footprints className="w-4 h-4" />} {exploring ? "Overview" : "Walk"}
      </button>
      <button type="button" onClick={onSound} className={iconBtn} aria-label="Island sound" aria-pressed={sound}>
        {sound ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
      </button>
      <button type="button" onClick={() => setOpen((o) => !o)} className={iconBtn} aria-label="Island settings" title="Season and graphics" aria-expanded={open}><SlidersHorizontal className="w-4 h-4" /></button>
      {children}
      {onFullscreen && (
        <button type="button" onClick={onFullscreen} className={iconBtn} aria-label={fullscreen ? "Exit fullscreen" : "Fullscreen"}>
          {fullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
        </button>
      )}
      {open && (
        <div className={cn("absolute right-0 top-full mt-2 z-10 w-60 rounded-2xl p-3 space-y-2", glass)}>
          <label className={row}>
            Season
            <select value={season} onChange={(e) => onSeason(e.target.value as SeasonChoice)} className={select}>
              <option value="auto">Calendar</option>
              {SEASONS.map((s) => <option key={s} value={s}>{title(s)}</option>)}
            </select>
          </label>
          <label className={row}>
            Graphics
            <select value={quality} onChange={(e) => onQuality(e.target.value as QualityChoice)} className={select}>
              <option value="auto">Automatic</option>
              {TIERS.map((t) => <option key={t} value={t}>{title(t)}</option>)}
            </select>
          </label>
          <p className="text-[11px] text-muted-foreground" data-testid="perf">Using {title(tier)}{fps ? ` · ${fps} frames per second` : ""}</p>
        </div>
      )}
    </div>
  );
}
