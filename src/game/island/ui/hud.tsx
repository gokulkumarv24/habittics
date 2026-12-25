"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, Check, ChevronDown, Clapperboard, Coffee, Droplet, Hammer, HelpCircle, Lock, Paintbrush, ShieldCheck, Sparkles, Telescope, TreePine, Undo2, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { DECORATIONS } from "@/lib/island";
import { QUEST_LINK, questText, visitorName, type QuestKind } from "@/lib/island-quest";
import { getSpecies } from "@/lib/garden";
import { streakShort } from "@/lib/streak";
import { getGrowthLabel } from "@/components/garden/plant";
import { statusOf, type HabitListItem, type LogStatus } from "@/hooks/use-habit-actions";
import type { StageControls } from "../island-stage";
import { useGame } from "../store";
import { BuildProgress, type BuildInfo } from "./build-progress";
import { ControlBar, glass, ZoomPad } from "./controls";
import { Joystick } from "./joystick";

export interface HudProps extends StageControls {
  level: number;
  watered: number;
  total: number;
  thirsty: number;
  habitCount: number;
  onVacation: boolean;
  pines: number;
  growing: boolean;
  weather: string;
  habit: HabitListItem | null;
  quest: { kind: QuestKind; target: number; habitTitle: string | null; progress: number; completed: boolean; missed: boolean; reward: string } | null;
  builds: (BuildInfo & { partnershipId: string; partner: string })[];
  onDecorate: (() => void) | null;
  onTimeLapse: () => void;
  lapseLoading: boolean;
  onWaterAll: () => void;
  onSet: (h: HabitListItem, s: LogStatus) => void;
}

/** Plain DOM over the canvas: crisp text, real buttons, readable by screen readers. */
export function Hud(p: HudProps) {
  const [more, setMore] = useState(false);
  const [panel, setPanel] = useState<"help" | "builds" | null>(null);
  const toggle = (p: "help" | "builds") => setPanel((x) => (x === p ? null : p));
  const mode = useGame((s) => s.mode);
  const select = useGame((s) => s.select);
  const exploring = mode === "explore";
  const left = p.total - p.watered;

  return (
    <div className="pointer-events-none absolute inset-0 p-3 sm:p-4 flex flex-col pb-[calc(var(--dock)+env(safe-area-inset-bottom))] lg:pb-4">
      <div className="flex items-start justify-between gap-2">
        <div className={cn("pointer-events-auto min-w-0 max-w-[13rem] sm:max-w-xs rounded-2xl px-3 py-2 sm:px-3.5 sm:py-2.5", glass)}>
          <button type="button" onClick={() => setMore((m) => !m)} aria-expanded={more} aria-label="Island details" className="w-full text-left sm:pointer-events-none">
            <span role="heading" aria-level={1} className="text-sm font-bold flex items-center gap-1.5">
              Habit Island <span className="text-[10px] whitespace-nowrap font-medium px-1.5 py-0.5 rounded-full bg-primary/15 text-primary">Lv {p.level}</span>
              <ChevronDown className={cn("w-4 h-4 text-muted-foreground transition-transform sm:hidden", more && "rotate-180")} />
            </span>
            <span className="block text-xs text-muted-foreground mt-0.5">{p.onVacation ? "On vacation" : `${p.watered}/${p.total} watered`}<span className={cn(!more && "hidden sm:inline")}> · {p.weather}</span></span>
            {(p.pines > 0 || p.growing) && <span className={cn("text-xs text-muted-foreground items-center gap-1 sm:flex", more ? "flex" : "hidden")}><TreePine className="w-3 h-3" /> {p.pines} {p.pines === 1 ? "pine" : "pines"} from focus{p.growing && ", one growing"}</span>}
          </button>
          {p.thirsty > 0 && (
            <button type="button" onClick={p.onWaterAll} className="mt-1.5 sm:mt-2 h-9 sm:h-auto text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-sky-600 text-white flex items-center gap-1 hover:bg-sky-700">
              <Droplet className="w-3.5 h-3.5" fill="currentColor" /> Water all {p.thirsty}
            </button>
          )}
          {p.quest && <div className={cn("sm:block", more ? "block" : "hidden")}><QuestLine quest={p.quest} /></div>}
        </div>
        <ControlBar
          {...p}
          actions={[
            ...(exploring ? [] : [...(p.onDecorate ? [{ label: "Decorate", icon: Paintbrush, run: p.onDecorate }] : []), { label: "Time-lapse", icon: Clapperboard, run: p.onTimeLapse, busy: p.lapseLoading }]),
            { label: "Sky and planets", icon: Telescope, run: () => useGame.setState({ mode: "sky", selectedId: null, nearbyId: null }) },
            ...(p.builds.length ? [{ label: "Partner projects", icon: Hammer, run: () => toggle("builds") }] : []),
            { label: "How the island works", icon: HelpCircle, run: () => toggle("help") },
          ]}
        />
      </div>
      {!panel && <ZoomPad className="self-end mt-2 sm:hidden" />}

      {panel === "builds" && (
        <div className={cn("pointer-events-auto mt-2 self-end w-full max-w-sm rounded-2xl p-4 space-y-3 overflow-y-auto", glass)}>
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold">Partner projects</p>
            <button type="button" onClick={() => setPanel(null)} aria-label="Close"><X className="w-4 h-4" /></button>
          </div>
          <p className="text-xs text-muted-foreground">Every habit either of you completes adds a piece.</p>
          {p.builds.map((b) => <BuildProgress key={b.partnershipId} build={b} partner={b.partner} />)}
        </div>
      )}

      {panel === "help" && (
        <div className={cn("pointer-events-auto mt-2 self-end w-full max-w-sm rounded-2xl p-4 text-xs space-y-2 overflow-y-auto", glass)}>
          <div className="flex items-center justify-between">
            <p className="text-sm font-semibold">How your island works</p>
            <button type="button" onClick={() => setPanel(null)} aria-label="Close"><X className="w-4 h-4" /></button>
          </div>
          <p><b>Plants are your habits.</b> A longer streak grows them from seed to tree, with blossoms at 30 days.</p>
          <p><b>A blue drop</b> means the habit is due today. Watering the plant logs the habit.</p>
          <p><b>Crystals are habits you&apos;re quitting.</b> They grow with every clean day.</p>
          <p><b>Monuments</b> on the shore are goals you completed.</p>
          <p><b>Pines</b> grow from focus: one for every 25 minutes, and they stay for good. {p.growing ? "Yours is growing right now." : <Link href="/focus" className="text-primary underline">Start a focus session</Link>}</p>
          <p><b>Decorate</b> with the brush. New pieces unlock through streaks, focus, goals and quests, and stay unlocked.</p>
          <p><b>Daily quest:</b> one small goal. It earns a rare flower for good, or a visitor for the day. Skipping it costs nothing.</p>
          <p><b>Partner projects:</b> {p.builds.length ? "habits you both complete add pieces." : <><Link href="/partners" className="text-primary underline">add a partner</Link> to build something together.</>}</p>
          <p><b>Sky:</b> Sun, Moon and planets stand where they really are today. Open Sky and planets to see their names and move through time.</p>
          <p><b>Weather</b> shows this week&apos;s consistency. Day and night follow your clock.</p>
          <p><b>Walk mode:</b> {p.touch ? "use the joystick, then tap Water." : "WASD or arrow keys to move, E to water, drag to look around."}</p>
          <p><b>Looking around:</b> {p.touch ? "one finger turns, two fingers zoom and move, a double tap flies there." : "drag to turn, scroll to zoom to a spot, right-drag to move, double click to fly there."}</p>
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
          <HabitPanel habit={p.habit} exploring={exploring} touch={p.touch} onSet={p.onSet} onClose={exploring ? undefined : () => select(null)} />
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

function QuestLine({ quest }: { quest: NonNullable<HudProps["quest"]> }) {
  const link = !quest.completed && QUEST_LINK[quest.kind];
  const text = questText(quest);
  return (
    <div className="mt-2 pt-2 border-t text-xs" data-testid="quest">
      <p className="font-semibold flex items-center gap-1">
        {quest.completed ? <Check className="w-3.5 h-3.5 text-primary shrink-0" /> : <Sparkles className="w-3.5 h-3.5 text-amber-500 shrink-0" />} {quest.completed ? "Quest done" : "Today's quest"}
      </p>
      <p className="text-muted-foreground break-words">
        {quest.completed
          ? quest.reward === "flower" ? "A rare flower grew on your island." : `Today ${visitorName(quest.reward)} is visiting.`
          : quest.missed ? "Noon has passed. A new one comes tomorrow."
          : <>{link ? <Link href={link} className="text-primary underline">{text}</Link> : text}{quest.target > 1 && ` · ${quest.progress}/${quest.target}`}</>}
      </p>
    </div>
  );
}

function HabitPanel({ habit, exploring, touch, onSet, onClose }: { habit: HabitListItem; exploring: boolean; touch: boolean; onSet: HudProps["onSet"]; onClose?: () => void }) {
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
            {!quit && !habit.dueToday && " · not due today"}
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
