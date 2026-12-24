"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, Coffee, Droplet, Footprints, HelpCircle, Lock, Maximize2, Minimize2, Orbit, ShieldCheck, Sparkles, Undo2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { DECORATIONS } from "@/lib/island";
import { getSpecies } from "@/lib/garden";
import { streakShort } from "@/lib/streak";
import { getGrowthLabel } from "@/components/garden/plant";
import { statusOf, type HabitListItem, type LogStatus } from "@/hooks/use-habit-actions";
import { useGame } from "../store";
import { Joystick } from "./joystick";

const glass = "bg-background/85 backdrop-blur-md border shadow-float";
const iconBtn = `w-10 h-10 rounded-xl flex items-center justify-center ${glass}`;

export interface HudProps {
  level: number;
  watered: number;
  total: number;
  thirsty: number;
  habitCount: number;
  weather: string;
  habit: HabitListItem | null;
  dueToday: boolean;
  touch: boolean;
  fullscreen: boolean;
  onFullscreen: (() => void) | null;
  onWaterAll: () => void;
  onSet: (h: HabitListItem, s: LogStatus) => void;
}

/** Plain DOM over the canvas: crisp text, real buttons, readable by screen readers. */
export function Hud(p: HudProps) {
  const [help, setHelp] = useState(false);
  const mode = useGame((s) => s.mode);
  const setMode = useGame((s) => s.setMode);
  const select = useGame((s) => s.select);
  const exploring = mode === "explore";
  const left = p.total - p.watered;

  return (
    <div className="pointer-events-none absolute inset-0 p-3 sm:p-4 flex flex-col">
      <div className="flex items-start justify-between gap-2">
        <div className={cn("pointer-events-auto rounded-2xl px-3.5 py-2.5", glass)}>
          <h1 className="text-sm font-bold flex items-center gap-1.5">
            Habit Island <span className="text-[10px] font-medium px-1.5 py-0.5 rounded-full bg-primary/15 text-primary">Lv {p.level}</span>
          </h1>
          <p className="text-xs text-muted-foreground mt-0.5">{p.watered}/{p.total} watered · {p.weather}</p>
          {p.thirsty > 0 && (
            <button type="button" onClick={p.onWaterAll} className="mt-2 text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-sky-600 text-white flex items-center gap-1 hover:bg-sky-700">
              <Droplet className="w-3.5 h-3.5" fill="currentColor" /> Water all {p.thirsty}
            </button>
          )}
        </div>
        <div className="pointer-events-auto flex gap-1.5">
          <button
            type="button"
            onClick={() => {
              select(null);
              setMode(exploring ? "overview" : "explore");
            }}
            className={cn("h-10 px-3 rounded-xl flex items-center gap-1.5 text-xs font-semibold", exploring ? "bg-primary text-primary-foreground shadow-float" : glass)}
          >
            {exploring ? <Orbit className="w-4 h-4" /> : <Footprints className="w-4 h-4" />} {exploring ? "Overview" : "Walk"}
          </button>
          <button type="button" onClick={() => setHelp((h) => !h)} className={iconBtn} aria-label="How the island works" aria-expanded={help}><HelpCircle className="w-4 h-4" /></button>
          {p.onFullscreen && (
            <button type="button" onClick={p.onFullscreen} className={iconBtn} aria-label={p.fullscreen ? "Exit fullscreen" : "Fullscreen"}>
              {p.fullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
          )}
        </div>
      </div>

      {help && (
        <div className={cn("pointer-events-auto mt-2 self-end w-full max-w-sm rounded-2xl p-4 text-xs space-y-2 overflow-y-auto", glass)}>
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold">How your island works</p>
            <button type="button" onClick={() => setHelp(false)} aria-label="Close"><X className="w-4 h-4" /></button>
          </div>
          <p><b>Plants are your habits.</b> A longer streak grows them from seed to tree, with blossoms at 30 days.</p>
          <p><b>A blue drop</b> means the habit is due today. Watering the plant logs the habit.</p>
          <p><b>Crystals are habits you&apos;re quitting.</b> They grow with every clean day.</p>
          <p><b>Monuments</b> on the shore are goals you completed.</p>
          <p><b>Weather</b> shows this week&apos;s consistency. Day and night follow your clock.</p>
          <p><b>Walk mode:</b> {p.touch ? "use the joystick, then tap Water." : "WASD or arrow keys to move, E to water, drag to look around."}</p>
          <div className="pt-2 border-t">
            <p className="font-semibold mb-1">Landmarks unlock with your garden level</p>
            <div className="grid grid-cols-2 gap-1">
              {DECORATIONS.map((d) => (
                <span key={d.id} className={cn("flex items-center gap-1", p.level < d.level && "text-muted-foreground")}>
                  {p.level >= d.level ? <Sparkles className="w-3 h-3 text-amber-500" /> : <Lock className="w-3 h-3" />} {d.name} · Lv {d.level}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      <div className={cn("mt-auto flex justify-center gap-3", exploring && p.touch ? "items-end justify-between" : "items-center")}>
        {p.habit ? (
          <HabitPanel habit={p.habit} due={p.dueToday} exploring={exploring} touch={p.touch} onSet={p.onSet} onClose={exploring ? undefined : () => select(null)} />
        ) : (
          <p className={cn("text-xs font-medium px-3 py-1.5 rounded-full text-center", glass)}>
            {p.habitCount === 0 ? "Plant your first habit to start your island" : exploring ? "Walk up to a plant to tend it" : left > 0 ? "Tap a plant with a blue drop to water it" : "Everything is watered. Enjoy your island."}
          </p>
        )}
        {exploring && p.touch && <div className="order-first shrink-0"><Joystick /></div>}
      </div>
    </div>
  );
}

function HabitPanel({ habit, due, exploring, touch, onSet, onClose }: { habit: HabitListItem; due: boolean; exploring: boolean; touch: boolean; onSet: HudProps["onSet"]; onClose?: () => void }) {
  const status = statusOf(habit);
  const streak = habit.streakDays;
  const quit = habit.kind === "QUIT";
  const btn = "h-11 rounded-xl text-sm font-medium flex items-center justify-center gap-1.5";
  const compact = exploring && touch; // leave the character visible on phones
  const key = exploring && !touch ? <kbd className="text-[10px] font-mono px-1.5 rounded bg-black/20">E</kbd> : null;
  return (
    <div className={cn("pointer-events-auto min-w-0 rounded-2xl", compact ? "flex-1 max-w-[16rem] p-3" : "w-full max-w-md p-4", glass)} role="group" aria-label={habit.title}>
      <div className="flex items-start gap-3">
        <div className="flex-1 min-w-0">
          <p className="font-semibold truncate">{habit.title}</p>
          <p className="text-xs text-muted-foreground">
            {quit ? `${streak} days clean` : `${streakShort(habit)} streak · ${getGrowthLabel(streak)} · ${getSpecies(habit.plantSpecies).name}`}
            {!quit && !due && " · not due today"}
          </p>
          {habit.cue && !compact && <p className="text-xs text-primary mt-0.5 truncate">{habit.cue}</p>}
        </div>
        {onClose && <button type="button" onClick={onClose} className="p-1 text-muted-foreground hover:text-foreground" aria-label="Close"><X className="w-4 h-4" /></button>}
      </div>
      <div className="flex gap-2 mt-3">
        {quit ? (
          <button type="button" onClick={() => onSet(habit, status === "slipped" ? "none" : "slipped")} className={cn(btn, "flex-1 border hover:bg-muted")}>
            {status === "slipped" ? <><Undo2 className="w-4 h-4" /> Undo slip</> : <><ShieldCheck className="w-4 h-4" /> I slipped</>}
          </button>
        ) : status === "done" || status === "skipped" ? (
          <button type="button" onClick={() => onSet(habit, "none")} className={cn(btn, "flex-1 border hover:bg-muted")}>
            <Undo2 className="w-4 h-4" /> {status === "done" ? "Watered" : "Resting"} · undo
          </button>
        ) : (
          <>
            <button type="button" onClick={() => onSet(habit, "done")} className={cn(btn, "flex-1 bg-sky-600 text-white font-semibold hover:bg-sky-700 active:scale-[0.98]")}>
              <Droplet className="w-4 h-4" fill="currentColor" /> Water {key}
            </button>
            {!compact && <button type="button" onClick={() => onSet(habit, "skipped")} className={cn(btn, "px-3 border hover:bg-muted")} title="Rest today and keep the streak"><Coffee className="w-4 h-4" /> Rest</button>}
          </>
        )}
        {!compact && <Link href={`/habits/${habit.id}`} className={cn(btn, "px-3 border hover:bg-muted")}>Details <ArrowUpRight className="w-3.5 h-3.5" /></Link>}
      </div>
    </div>
  );
}
