"use client";

import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Coffee, Droplet, Link2, Play, ShieldCheck, Undo2, MapPin } from "lucide-react";
import { cn } from "@/lib/utils";
import { Plant, getGrowthLabel } from "@/components/garden/plant";
import { useState, useRef, useCallback, useMemo, useEffect } from "react";
import Link from "next/link";
import { motion, useMotionValue, useTransform, animate, type PanInfo } from "framer-motion";
import { localDateKey } from "@/lib/dates";
import { celebrate } from "@/lib/celebrate";
import { useHabitActions, statusOf, type HabitListItem, type LogStatus } from "@/hooks/use-habit-actions";
import { HabitListSkeleton } from "@/components/ui/skeleton";

const HOLD_DURATION = 550;
const SWIPE_THRESHOLD = 90;

/** Puts each stacked habit directly after the habit it's chained to. */
export function orderWithStacks<T extends { id: string; stackAfter?: { id: string } | null }>(habits: T[]): T[] {
  const ids = new Set(habits.map((h) => h.id));
  const children = new Map<string, T[]>();
  const roots: T[] = [];
  for (const h of habits) {
    const anchor = h.stackAfter?.id;
    if (anchor && ids.has(anchor) && anchor !== h.id) {
      children.set(anchor, [...(children.get(anchor) ?? []), h]);
    } else roots.push(h);
  }
  const out: T[] = [];
  const seen = new Set<string>();
  const visit = (h: T) => {
    if (seen.has(h.id)) return;
    seen.add(h.id);
    out.push(h);
    for (const c of children.get(h.id) ?? []) visit(c);
  };
  roots.forEach(visit);
  habits.forEach(visit); // anything in a cycle
  return out;
}

function HabitRow({
  habit,
  index,
  onSet,
}: {
  habit: HabitListItem;
  index: number;
  onSet: (habit: HabitListItem, status: LogStatus) => void;
}) {
  const status = statusOf(habit);
  const isQuit = habit.kind === "QUIT";
  const isTimer = habit.kind === "TIMER";
  const isCompleted = status === "done";
  const isSkipped = status === "skipped";
  const streak = habit.streak?.currentStreak ?? 0;
  // Flexible habits streak in weeks — show this week's progress instead of days.
  const weeklyTarget = habit.weeklyTarget ?? 0;
  const isWeekly = weeklyTarget > 0;
  const weekDone = habit.weekDone ?? 0;
  const plantStreak = habit.streakDays;
  const isWilted = !isQuit && !isCompleted && !isSkipped && streak === 0;
  const minutes = habit.logs[0]?.value ?? 0;

  const [holding, setHolding] = useState(false);
  const [showRipple, setShowRipple] = useState(false);
  const [perkAnim, setPerkAnim] = useState(false);
  const [shakeAnim, setShakeAnim] = useState(false);
  const holdTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dragging = useRef(false);

  const x = useMotionValue(0);
  const waterOpacity = useTransform(x, [0, SWIPE_THRESHOLD], [0, 1]);
  const restOpacity = useTransform(x, [-SWIPE_THRESHOLD, 0], [1, 0]);

  const water = useCallback(() => {
    setShowRipple(true);
    setPerkAnim(true);
    onSet(habit, "done");
    setTimeout(() => setShowRipple(false), 700);
    setTimeout(() => setPerkAnim(false), 500);
  }, [habit, onSet]);

  const cancelHold = useCallback(() => {
    if (holdTimer.current) clearTimeout(holdTimer.current);
    holdTimer.current = null;
    setHolding(false);
  }, []);

  const startHold = useCallback(() => {
    if (isQuit) return;
    if (isCompleted || isSkipped) {
      setShakeAnim(true);
      onSet(habit, "none");
      setTimeout(() => setShakeAnim(false), 400);
      return;
    }
    setHolding(true);
    holdTimer.current = setTimeout(() => {
      setHolding(false);
      if (!dragging.current) water();
    }, HOLD_DURATION);
  }, [isQuit, isCompleted, isSkipped, habit, onSet, water]);

  const onDragEnd = (_: unknown, info: PanInfo) => {
    dragging.current = false;
    if (info.offset.x > SWIPE_THRESHOLD && !isCompleted) water();
    else if (info.offset.x < -SWIPE_THRESHOLD && !isSkipped) onSet(habit, "skipped");
    void animate(x, 0, { type: "spring", stiffness: 500, damping: 35 });
  };

  return (
    <div className="relative rounded-xl overflow-hidden" style={{ animationDelay: `${index * 0.06}s` }}>
      {/* Swipe reveal layers */}
      {!isQuit && (
        <>
          <motion.div style={{ opacity: waterOpacity }} className="absolute inset-0 flex items-center pl-4 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-xs font-semibold gap-1.5">
            <Droplet className="w-4 h-4" fill="currentColor" /> Water
          </motion.div>
          <motion.div style={{ opacity: restOpacity }} className="absolute inset-0 flex items-center justify-end pr-4 bg-amber-500/15 text-amber-600 dark:text-amber-400 text-xs font-semibold gap-1.5">
            Rest today <Coffee className="w-4 h-4" />
          </motion.div>
        </>
      )}

      <motion.div
        drag={isQuit ? false : "x"}
        dragDirectionLock
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={0.55}
        style={{ x, touchAction: "pan-y" }}
        onDragStart={() => {
          dragging.current = true;
          cancelHold();
        }}
        onDragEnd={onDragEnd}
        role="button"
        tabIndex={0}
        onPointerDown={startHold}
        onPointerUp={cancelHold}
        onPointerLeave={cancelHold}
        onPointerCancel={cancelHold}
        onKeyDown={(e) => {
          if (isQuit) return;
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onSet(habit, isCompleted ? "none" : "done");
          } else if (e.key.toLowerCase() === "s") {
            onSet(habit, isSkipped ? "none" : "skipped");
          }
        }}
        aria-pressed={isCompleted}
        aria-label={
          isQuit
            ? `${habit.title}: ${streak} days clean`
            : isCompleted
            ? `Unwater "${habit.title}"`
            : `Hold or swipe right to water "${habit.title}". Swipe left to rest.`
        }
        className={cn(
          "relative w-full flex items-center gap-3 px-3 py-2.5 rounded-xl border transition-colors select-none cursor-pointer bg-card",
          isCompleted
            ? "bg-emerald-50 border-emerald-200/60 dark:bg-emerald-950/40 dark:border-emerald-800/40"
            : isSkipped
            ? "bg-amber-50/70 border-amber-200/50 dark:bg-amber-950/20 dark:border-amber-800/30"
            : "hover:bg-muted/50 border-transparent"
        )}
      >
        <Link
          href={`/habits/${habit.id}`}
          className="w-8 h-10 flex-shrink-0"
          onPointerDown={(e) => e.stopPropagation()}
          aria-label={`Open ${habit.title}`}
        >
          <Plant
            streak={plantStreak}
            wilted={isWilted || isSkipped}
            animated={isCompleted || isQuit}
            phaseOffset={index * 0.8}
            perkAnimation={perkAnim}
            shakeAnimation={shakeAnim}
            species={habit.plantSpecies}
            transitionName={`plant-${habit.id}`}
          />
        </Link>

        <div className="flex-1 text-left min-w-0">
          <span className={cn("text-sm font-medium block truncate", (isCompleted || isSkipped) && "text-muted-foreground")}>
            {habit.title}
          </span>
          <span className="text-[11px] text-muted-foreground flex items-center gap-1.5 flex-wrap">
            {isQuit ? (
              <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                {streak} day{streak === 1 ? "" : "s"} clean{status === "slipped" ? " · slipped today" : ""}
              </span>
            ) : isSkipped ? (
              <span className="text-amber-600 dark:text-amber-400">Resting today — streak is safe</span>
            ) : isWeekly ? (
              <span className={cn("font-medium", weekDone >= weeklyTarget ? "text-emerald-600 dark:text-emerald-400" : "text-primary/80")}>
                {weekDone}/{weeklyTarget} this week{streak > 0 ? ` · ${streak}w streak` : ""}
              </span>
            ) : (
              streak > 0 && <span>{streak}d · {getGrowthLabel(streak)}</span>
            )}
            {habit.cue && statusOf(habit) === "none" && (
              <span className="inline-flex items-center gap-0.5 text-primary/80 truncate max-w-[220px]" title={habit.cue}>
                <MapPin className="w-3 h-3 shrink-0" /> {habit.cue}
              </span>
            )}
            {habit.stackAfter && (
              <span className="inline-flex items-center gap-0.5 text-muted-foreground/80">
                <Link2 className="w-3 h-3" /> after {habit.stackAfter.title}
              </span>
            )}
          </span>
          {isTimer && (
            <div className="mt-1 h-1 w-full max-w-[160px] rounded-full bg-muted overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-sky-400 to-emerald-500 transition-all duration-700"
                style={{ width: `${Math.min(100, (minutes / Math.max(1, habit.targetPerDay)) * 100)}%` }}
              />
            </div>
          )}
        </div>

        {isTimer && (
          <Link
            href={`/focus?habit=${habit.id}`}
            onPointerDown={(e) => e.stopPropagation()}
            className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium bg-sky-500/10 text-sky-600 dark:text-sky-400 hover:bg-sky-500/20"
            aria-label={`Start focus timer for ${habit.title}`}
          >
            <Play className="w-3 h-3" fill="currentColor" />
            {minutes}/{habit.targetPerDay}m
          </Link>
        )}

        {!isTimer && !isQuit && habit.unit && (
          <span className="text-xs text-muted-foreground hidden sm:block">
            {habit.targetPerDay} {habit.unit}
          </span>
        )}

        {isQuit ? (
          <button
            type="button"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => onSet(habit, status === "slipped" ? "none" : "slipped")}
            className={cn(
              "flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors",
              status === "slipped"
                ? "bg-muted text-muted-foreground"
                : "border border-border hover:bg-rose-500/10 hover:text-rose-600 hover:border-rose-300"
            )}
          >
            {status === "slipped" ? <><Undo2 className="w-3 h-3" /> Undo slip</> : <><ShieldCheck className="w-3 h-3" /> I slipped</>}
          </button>
        ) : (
          <>
            {!isCompleted && !isSkipped && (
              <button
                type="button"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => onSet(habit, "skipped")}
                className="hidden lg:flex w-7 h-7 rounded-full items-center justify-center text-muted-foreground/50 hover:text-amber-600 hover:bg-amber-500/10 transition-colors"
                title="Rest today (keeps your streak)"
                aria-label={`Rest ${habit.title} today`}
              >
                <Coffee className="w-3.5 h-3.5" />
              </button>
            )}
            <div className="flex-shrink-0 relative">
              <div
                className={cn(
                  "w-9 h-9 rounded-full flex items-center justify-center transition-all",
                  isCompleted
                    ? "bg-primary/15 text-primary"
                    : isSkipped
                    ? "bg-amber-500/15 text-amber-600"
                    : "bg-muted/60 text-muted-foreground hover:bg-primary/10 hover:text-primary"
                )}
              >
                {isSkipped ? (
                  <Coffee className="w-4 h-4" />
                ) : (
                  <Droplet className={cn("w-4 h-4", isCompleted && "animate-pop")} fill={isCompleted ? "currentColor" : "none"} />
                )}
              </div>
              <div className={cn("water-hold-ring", holding && "filling")} />
              {showRipple && (
                <>
                  <div className="water-ripple" />
                  <div className="water-ripple" />
                </>
              )}
            </div>
          </>
        )}
      </motion.div>
    </div>
  );
}

export function TodayHabits() {
  const todayKey = localDateKey();
  const { data: allHabits, isLoading } = trpc.habit.getAll.useQuery({ dateKey: todayKey });
  const { setStatus } = useHabitActions();

  const habits = useMemo(() => {
    if (!allHabits) return [];
    return orderWithStacks(
      allHabits.filter((h) => h.kind === "QUIT" || h.dueToday)
    );
  }, [allHabits]);

  const onSet = useCallback((habit: HabitListItem, status: LogStatus) => void setStatus(habit, status), [setStatus]);

  const tracked = habits.filter((h) => h.kind !== "QUIT" && statusOf(h) !== "skipped");
  const total = tracked.length;
  const done = tracked.filter((h) => statusOf(h) === "done").length;
  const pct = total > 0 ? Math.round((done / total) * 100) : 0;
  const remaining = total - done;

  // App-icon badge: habits left today (installed PWA on supporting platforms)
  useEffect(() => {
    if (isLoading || typeof navigator === "undefined") return;
    const nav = navigator as Navigator & { setAppBadge?: (n: number) => Promise<void>; clearAppBadge?: () => Promise<void> };
    if (!nav.setAppBadge) return;
    (remaining > 0 ? nav.setAppBadge(remaining) : nav.clearAppBadge?.())?.catch(() => {});
  }, [remaining, isLoading]);

  // Celebrate the moment the last habit of the day is watered.
  const prevDone = useRef<number | null>(null);
  useEffect(() => {
    if (isLoading) return;
    if (prevDone.current !== null && prevDone.current < total && done === total && total > 0) {
      void celebrate("small");
    }
    prevDone.current = done;
  }, [done, total, isLoading]);

  const [wateringAll, setWateringAll] = useState(false);
  const waterAll = useCallback(async () => {
    const pending = habits.filter((h) => h.kind !== "QUIT" && statusOf(h) === "none");
    if (pending.length === 0) return;
    setWateringAll(true);
    try {
      for (const h of pending) await setStatus(h, "done", { silent: true });
    } finally {
      setWateringAll(false);
    }
  }, [habits, setStatus]);

  if (isLoading) {
    return (
      <Card className="card-lift">
        <CardHeader>
          <CardTitle className="text-lg">Your Garden</CardTitle>
        </CardHeader>
        <CardContent>
          <HabitListSkeleton rows={4} />
        </CardContent>
      </Card>
    );
  }

  const restingCount = (allHabits?.length ?? 0) - habits.length;

  return (
    <Card className="card-lift relative overflow-hidden">
      <div className="greenhouse-particles">
        <span /><span /><span /><span /><span />
      </div>
      <CardHeader className="flex flex-row items-center justify-between gap-4 relative z-10">
        <div>
          <CardTitle className="text-lg">Your Garden</CardTitle>
          {total > 0 && (
            <p className="text-[11px] text-muted-foreground mt-0.5 lg:hidden">Swipe → to water · ← to rest</p>
          )}
        </div>
        {total > 0 && (
          <div className="flex items-center gap-2 shrink-0">
            <div className="h-1.5 w-20 rounded-full bg-muted overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-green-400 transition-all duration-700 ease-out"
                style={{ width: `${pct}%` }}
              />
            </div>
            <span className="text-xs font-mono font-medium text-muted-foreground tabular-nums">
              {done}/{total}
            </span>
            {done < total && (
              <button
                type="button"
                onClick={waterAll}
                disabled={wateringAll}
                className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-primary/10 text-primary hover:bg-primary/20 transition-colors disabled:opacity-50"
                title="Mark all remaining habits as done"
              >
                <Droplet className="w-3 h-3" />
                {wateringAll ? "Watering…" : "Water all"}
              </button>
            )}
          </div>
        )}
      </CardHeader>
      <CardContent className="space-y-2 relative z-10">
        {allHabits?.[0]?.onVacation && (
          <Link href="/settings#vacation" className="block rounded-xl bg-sky-500/10 px-3 py-2.5 text-sm text-sky-700 dark:text-sky-300">
            <b>You&apos;re on vacation.</b> Streaks are paused and nothing is due.
          </Link>
        )}
        {habits.length > 0 ? (
          habits.map((habit, i) => <HabitRow key={habit.id} habit={habit} index={i} onSet={onSet} />)
        ) : allHabits?.length ? (
          !allHabits[0].onVacation && <p className="text-center py-6 text-sm text-muted-foreground">Nothing is due today.</p>
        ) : (
          <div className="text-center py-8 text-muted-foreground">
            <p className="font-display italic">No seeds planted yet.</p>
            <p className="text-sm mt-1">
              <Link href="/habits/new" className="text-primary hover:underline">Create your first habit</Link> to start growing.
            </p>
          </div>
        )}

        {total > 0 && done === total && (
          <div className="text-center py-3 mt-2 rounded-lg bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200/40 dark:border-emerald-800/30 animate-scale-in">
            <p className="text-sm font-medium text-emerald-600 dark:text-emerald-400">
              All watered — your garden is thriving!
            </p>
          </div>
        )}

        {restingCount > 0 && (
          <p className="text-xs text-muted-foreground text-center pt-1">
            {restingCount} {restingCount === 1 ? "habit" : "habits"} not scheduled today
          </p>
        )}
      </CardContent>
    </Card>
  );
}
