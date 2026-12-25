"use client";

import { Footprints, Leaf, Maximize2, Minimize2, Orbit, Volume2, VolumeX } from "lucide-react";
import { cn } from "@/lib/utils";
import { SEASONS } from "@/lib/season";
import type { SeasonChoice, StageControls } from "../island-stage";
import { useGame } from "../store";

export const glass = "bg-background/85 backdrop-blur-md border shadow-float";
export const iconBtn = `w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${glass}`;

/** Buttons shared by your island and a partner's: walk, sound, season, fullscreen. */
export function ControlBar({ sound, onSound, season, onSeason, fullscreen, onFullscreen, children }: StageControls & { children?: React.ReactNode }) {
  const mode = useGame((s) => s.mode);
  const exploring = mode === "explore";
  return (
    <div className="pointer-events-auto flex flex-wrap justify-end gap-1.5">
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
      <label className={cn("relative", iconBtn)} title="Season">
        <Leaf className="w-4 h-4" />
        <select value={season} onChange={(e) => onSeason(e.target.value as SeasonChoice)} aria-label="Season" className="absolute inset-0 opacity-0 cursor-pointer">
          <option value="auto">Follow the calendar</option>
          {SEASONS.map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}
        </select>
      </label>
      {children}
      {onFullscreen && (
        <button type="button" onClick={onFullscreen} className={iconBtn} aria-label={fullscreen ? "Exit fullscreen" : "Fullscreen"}>
          {fullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
        </button>
      )}
    </div>
  );
}
