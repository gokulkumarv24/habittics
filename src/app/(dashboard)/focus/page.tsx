"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { motion } from "framer-motion";
import { Coffee, Pause, Play, RotateCcw, Square, Timer, Sprout, CalendarDays } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { localDateKey } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { haptic } from "@/lib/haptics";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { elapsedMinutes, formatClock, remainingNow, useFocusStore } from "@/components/focus/focus-store";
import Link from "next/link";
import dynamic from "next/dynamic";
import { AmbientSounds } from "@/components/focus/ambient-sounds";

const FocusTree = dynamic(() => import("@/components/focus/focus-tree"), { ssr: false });

const FOCUS_PRESETS = [15, 25, 45, 60];
const BREAK_PRESETS = [5, 10, 15];

function FocusInner() {
  const params = useSearchParams();
  const todayKey = localDateKey();
  const timer = useFocusStore();
  const [, tick] = useState(0);
  const [minutes, setMinutes] = useState(25);
  const [target, setTarget] = useState<string>(""); // "habit:<id>" | "plan:<id>" | ""
  const [markPlanDone, setMarkPlanDone] = useState(true);

  const { data: habits } = trpc.habit.getAll.useQuery({ dateKey: todayKey });
  const { data: plan } = trpc.dayPlan.getByDate.useQuery({ date: todayKey });
  const { data: today } = trpc.focus.today.useQuery({ dateKey: todayKey });
  const { data: tasks } = trpc.task.list.useQuery();
  const [completeTask, setCompleteTask] = useState(false);
  const openTasks = (tasks ?? []).filter((t) => t.status !== "DONE");
  const utils = trpc.useUtils();
  const logEarly = trpc.focus.complete.useMutation();

  const focusHabits = useMemo(
    () => (habits ?? []).filter((h) => h.kind !== "QUIT").sort((a, b) => (a.kind === "TIMER" ? -1 : 0) - (b.kind === "TIMER" ? -1 : 0)),
    [habits]
  );
  const openItems = plan?.items.filter((i) => !i.completed) ?? [];

  // Preselect from ?task=<id>
  useEffect(() => {
    const taskId = params.get("task");
    if (taskId && timer.status === "idle") setTarget(`task:${taskId}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  // Preselect from ?habit=<id>
  useEffect(() => {
    const habitId = params.get("habit");
    if (habitId && timer.status === "idle") {
      setTarget(`habit:${habitId}`);
      const h = habits?.find((x) => x.id === habitId);
      if (h?.kind === "TIMER") {
        const left = Math.max(5, h.targetPerDay - (h.logs[0]?.value ?? 0));
        setMinutes(Math.min(left, 90));
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, habits]);

  useEffect(() => {
    if (timer.status !== "running") return;
    const id = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(id);
  }, [timer.status]);

  const active = timer.status === "running" || timer.status === "paused";
  const remaining = active ? remainingNow(timer) : timer.status === "finished" ? 0 : minutes * 60;
  const total = active || timer.status === "finished" ? timer.durationSec : minutes * 60;
  const progress = total ? 1 - remaining / total : 0;
  const R = 120;
  const C = 2 * Math.PI * R;
  const isBreak = timer.mode === "break" && timer.status !== "idle";

  const targetLabel = () => {
    if (target.startsWith("habit:")) return habits?.find((h) => `habit:${h.id}` === target)?.title ?? null;
    if (target.startsWith("plan:")) return plan?.items.find((i) => `plan:${i.id}` === target)?.title ?? null;
    if (target.startsWith("task:")) return tasks?.find((t) => `task:${t.id}` === target)?.title ?? null;
    return null;
  };

  const start = (mode: "focus" | "break", mins: number) => {
    haptic("tap");
    if (typeof Notification !== "undefined" && Notification.permission === "default") {
      void Notification.requestPermission();
    }
    timer.start({
      minutes: mins,
      mode,
      habitId: mode === "focus" && target.startsWith("habit:") ? target.slice(6) : null,
      planItemId: mode === "focus" && target.startsWith("plan:") ? target.slice(5) : null,
      taskId: mode === "focus" && target.startsWith("task:") ? target.slice(5) : null,
      completeTaskOnFinish: completeTask,
      label: mode === "focus" ? targetLabel() ?? "Focus" : "Break",
    });
  };

  const stopEarly = async () => {
    const mins = elapsedMinutes(timer);
    const s = useFocusStore.getState();
    timer.reset();
    if (s.mode !== "focus" || mins < 1) return;
    try {
      await logEarly.mutateAsync({
        minutes: mins,
        dateKey: todayKey,
        todayKey,
        habitId: s.habitId ?? undefined,
        planItemId: s.planItemId ?? undefined,
        taskId: s.taskId ?? undefined,
        label: s.label ?? undefined,
      });
      void utils.focus.invalidate();
      void utils.task.invalidate();
      void utils.habit.invalidate();
      void utils.garden.invalidate();
      toast.success(`Logged ${mins} focused minute${mins === 1 ? "" : "s"}`);
    } catch {
      toast.error("Couldn't log the session");
    }
  };

  // Mark the linked plan item done on completion if requested
  const updatePlanItem = trpc.dayPlan.toggleItem.useMutation();
  useEffect(() => {
    if (timer.status === "finished" && timer.mode === "focus" && timer.planItemId && markPlanDone) {
      const item = plan?.items.find((i) => i.id === timer.planItemId);
      if (item && !item.completed) {
        updatePlanItem.mutate({ itemId: item.id }, { onSuccess: () => void utils.dayPlan.invalidate() });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timer.status]);

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
          <Timer className="w-6 h-6 text-sky-500" /> Focus
        </h1>
        <p className="text-muted-foreground">Deep work in focused rounds. Minutes flow into your timer habits.</p>
      </div>

      <div className="grid lg:grid-cols-5 gap-6">
        <Card className="lg:col-span-3 overflow-hidden">
          <CardContent className="p-6 flex flex-col items-center">
            {/* Ring */}
            <div className="relative w-[280px] h-[280px] max-w-full">
              <svg viewBox="0 0 280 280" className="w-full h-full -rotate-90">
                <circle cx="140" cy="140" r={R} className="stroke-muted" strokeWidth="12" fill="none" />
                <motion.circle
                  cx="140"
                  cy="140"
                  r={R}
                  fill="none"
                  strokeWidth="12"
                  strokeLinecap="round"
                  stroke={isBreak ? "url(#breakGrad)" : "url(#focusGrad)"}
                  strokeDasharray={C}
                  animate={{ strokeDashoffset: C * (1 - progress) }}
                  transition={{ duration: 0.3, ease: "linear" }}
                />
                <defs>
                  <linearGradient id="focusGrad" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0" stopColor="#38bdf8" />
                    <stop offset="1" stopColor="#22c55e" />
                  </linearGradient>
                  <linearGradient id="breakGrad" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0" stopColor="#fbbf24" />
                    <stop offset="1" stopColor="#f472b6" />
                  </linearGradient>
                </defs>
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-xs uppercase tracking-widest text-muted-foreground">
                  {isBreak ? "Break" : timer.status === "finished" ? "Done" : "Focus"}
                </span>
                <span className={cn("font-mono text-6xl font-bold tabular-nums", timer.status === "running" && "text-foreground", timer.status === "paused" && "opacity-60")}>
                  {formatClock(remaining)}
                </span>
                {active && timer.label && <span className="text-sm text-muted-foreground mt-1 max-w-[200px] truncate">{timer.label}</span>}
                {timer.status === "running" && !isBreak && (
                  <span className="absolute bottom-10 w-2 h-2 rounded-full bg-emerald-500 animate-pulse-slow" />
                )}
              </div>
            </div>

            {timer.mode === "focus" && (active || timer.status === "finished") && (
              <div className="w-full mt-2 text-center">
                <div className="h-40"><FocusTree growth={Math.round(progress * 200) / 200} /></div>
                <p className="text-xs text-muted-foreground">
                  {timer.status === "finished" ? (
                    <Link href="/island" className="text-primary font-medium hover:underline">Your tree is grown. See your island</Link>
                  ) : (
                    "Your tree grows while you focus. Every 25 minutes plants a pine on your island."
                  )}
                </p>
              </div>
            )}

            {/* Controls */}
            <div className="flex items-center gap-3 mt-6">
              {!active && timer.status !== "finished" && (
                <Button size="lg" className="rounded-full px-8 h-12 btn-glow" onClick={() => start("focus", minutes)}>
                  <Play className="w-5 h-5 mr-2" fill="currentColor" /> Start focus
                </Button>
              )}
              {active && (
                <>
                  <Button
                    size="lg"
                    className="rounded-full px-8 h-12"
                    onClick={() => (timer.status === "running" ? timer.pause() : timer.resume())}
                  >
                    {timer.status === "running" ? <><Pause className="w-5 h-5 mr-2" /> Pause</> : <><Play className="w-5 h-5 mr-2" /> Resume</>}
                  </Button>
                  <Button size="lg" variant="outline" className="rounded-full h-12" onClick={stopEarly} title="Stop and log the minutes so far">
                    <Square className="w-4 h-4 mr-2" /> Stop
                  </Button>
                </>
              )}
              {timer.status === "finished" && (
                <>
                  {timer.mode === "focus" ? (
                    <Button size="lg" className="rounded-full px-6 h-12" onClick={() => start("break", timer.completedFocusCount % 4 === 0 ? 15 : 5)}>
                      <Coffee className="w-5 h-5 mr-2" /> Take a {timer.completedFocusCount % 4 === 0 ? 15 : 5}-min break
                    </Button>
                  ) : (
                    <Button size="lg" className="rounded-full px-6 h-12" onClick={() => start("focus", minutes)}>
                      <Play className="w-5 h-5 mr-2" /> Next round
                    </Button>
                  )}
                  <Button size="lg" variant="outline" className="rounded-full h-12" onClick={() => timer.reset()}>
                    <RotateCcw className="w-4 h-4" />
                  </Button>
                </>
              )}
            </div>

            {!active && (
              <div className="w-full mt-6 space-y-4">
                <div>
                  <p className="text-xs font-medium text-muted-foreground mb-2">Focus length</p>
                  <div className="flex flex-wrap gap-2">
                    {FOCUS_PRESETS.map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setMinutes(m)}
                        className={cn("px-4 py-2 rounded-xl border text-sm font-medium", minutes === m ? "bg-primary text-primary-foreground border-primary" : "hover:bg-muted")}
                      >
                        {m} min
                      </button>
                    ))}
                    <input
                      type="number"
                      min={1}
                      max={240}
                      value={minutes}
                      onChange={(e) => setMinutes(Math.max(1, Math.min(240, parseInt(e.target.value) || 1)))}
                      className="w-20 px-3 py-2 rounded-xl border bg-background text-sm"
                      aria-label="Custom minutes"
                    />
                  </div>
                </div>
                <div>
                  <p className="text-xs font-medium text-muted-foreground mb-2">Working on</p>
                  <select
                    value={target}
                    onChange={(e) => setTarget(e.target.value)}
                    className="w-full h-11 px-3 rounded-xl border bg-background text-sm"
                  >
                    <option value="">Just focusing</option>
                    {focusHabits.length > 0 && (
                      <optgroup label="Habits">
                        {focusHabits.map((h) => (
                          <option key={h.id} value={`habit:${h.id}`}>
                            {h.title}
                            {h.kind === "TIMER" ? ` (${h.logs[0]?.value ?? 0}/${h.targetPerDay} min today)` : ""}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    {openTasks.length > 0 && (
                      <optgroup label="Tasks">
                        {openTasks.slice(0, 40).map((t) => (
                          <option key={t.id} value={`task:${t.id}`}>
                            {t.title}
                            {t.spentMinutes ? ` (${t.spentMinutes}m so far)` : ""}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    {openItems.length > 0 && (
                      <optgroup label="Today's plan">
                        {openItems.map((i) => (
                          <option key={i.id} value={`plan:${i.id}`}>
                            {i.startTime ? `${i.startTime} · ` : ""}
                            {i.title}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                  {target.startsWith("task:") && (
                    <label className="flex items-center gap-2 mt-2 text-xs text-muted-foreground">
                      <input type="checkbox" checked={completeTask} onChange={(e) => setCompleteTask(e.target.checked)} />
                      Mark the task done when the session ends
                    </label>
                  )}
                  {target.startsWith("plan:") && (
                    <label className="flex items-center gap-2 mt-2 text-xs text-muted-foreground">
                      <input type="checkbox" checked={markPlanDone} onChange={(e) => setMarkPlanDone(e.target.checked)} />
                      Mark the plan item done when the session ends
                    </label>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {BREAK_PRESETS.map((m) => (
                    <button key={m} type="button" onClick={() => start("break", m)} className="px-3 py-1.5 rounded-lg text-xs border hover:bg-amber-500/10 hover:border-amber-300">
                      <Coffee className="w-3 h-3 inline mr-1" /> {m}-min break
                    </button>
                  ))}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        <div className="lg:col-span-2 space-y-6">
          <AmbientSounds />
          <Card>
            <CardContent className="p-5 grid grid-cols-2 gap-4 text-center">
              <div>
                <p className="text-3xl font-bold font-mono">{today?.totalMinutes ?? 0}</p>
                <p className="text-xs text-muted-foreground">minutes today</p>
              </div>
              <div>
                <p className="text-3xl font-bold font-mono">{today?.sessions.length ?? 0}</p>
                <p className="text-xs text-muted-foreground">sessions today</p>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Today&apos;s sessions</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {today?.sessions.length ? (
                today.sessions.map((s) => (
                  <div key={s.id} className="flex items-center gap-3 text-sm animate-slide-up">
                    <div className="w-8 h-8 rounded-lg bg-sky-500/10 text-sky-500 flex items-center justify-center">
                      {s.habit ? <Sprout className="w-4 h-4" /> : s.planItemId ? <CalendarDays className="w-4 h-4" /> : <Timer className="w-4 h-4" />}
                    </div>
                    <span className="flex-1 truncate">{s.habit?.title ?? s.label ?? "Focus"}</span>
                    <span className="font-mono text-muted-foreground">{s.minutes}m</span>
                  </div>
                ))
              ) : (
                <p className="text-sm text-muted-foreground py-4 text-center">No sessions yet — your first round awaits.</p>
              )}
            </CardContent>
          </Card>
          <p className="text-xs text-muted-foreground px-1">
            Tip: the timer keeps running if you switch pages — look for the mini-timer in the corner. Every 4th round earns a longer break.
          </p>
        </div>
      </div>
    </div>
  );
}

export default function FocusPage() {
  return (
    <Suspense>
      <FocusInner />
    </Suspense>
  );
}
