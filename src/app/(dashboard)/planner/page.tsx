"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { format } from "date-fns";
import {
  CalendarDays, ChevronLeft, ChevronRight, Check, Clock, Droplet, Sparkles, ListPlus, Plus, Wand2, CornerDownRight,
  LayoutTemplate, Repeat, Save, CheckSquare, GripVertical, Sun, Sunrise,
} from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { addDaysToKey, dateKeyToUtcDate, localDateKey, weekStartKeyOf } from "@/lib/dates";
import { autoPlace, freeSlots, parsePlanLine, toHHmm, toMinutes } from "@/lib/plan-parse";
import { DAY_END, DAY_START, endOf, sameTitle, startOf } from "@/lib/plan-day";
import { dueKeyOf } from "@/lib/task-ui";
import { haptic } from "@/lib/haptics";
import { useDeferredDelete } from "@/hooks/use-deferred-delete";
import { useDayPlan, type HabitBlock, type PlanItem } from "@/hooks/use-day-plan";
import { statusOf, useHabitActions } from "@/hooks/use-habit-actions";
import { useFocusStore } from "@/components/focus/focus-store";
import { FixDaySheet } from "@/components/planner/fix-day-sheet";
import { HabitSheet } from "@/components/planner/habit-sheet";
import { RealityCard, RhythmCard } from "@/components/planner/insights";
import { COLORS, ItemEditor } from "@/components/planner/item-editor";
import { MorningPlan } from "@/components/planner/morning-plan";
import { NowCard, useNowMinutes } from "@/components/planner/now-card";
import { Timeline } from "@/components/planner/timeline";
import { PushPrompt } from "@/components/settings/push-prompt";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export default function PlannerPage() {
  return (
    <Suspense>
      <Planner />
    </Suspense>
  );
}

function Planner() {
  const router = useRouter();
  const params = useSearchParams();
  const today = localDateKey();
  const [day, setDay] = useState(today);
  const utils = trpc.useUtils();
  const { data: settings } = trpc.user.getSettings.useQuery();
  const weekStart = weekStartKeyOf(day, settings?.weekStartDay ?? 1);
  const { plan, items: allItems, habits, habitBlocks, habitBusy, toggle, move, setHabitTime } = useDayPlan(day, today);
  const { data: week } = trpc.dayPlan.getUpcoming.useQuery({ days: 7, dateKey: weekStart });
  const { data: yesterday } = trpc.dayPlan.getByDate.useQuery({ date: addDaysToKey(day, -1) });
  const { data: tasks } = trpc.task.list.useQuery();
  const { data: templates } = trpc.dayPlan.listTemplates.useQuery();
  const { data: repeats } = trpc.dayPlan.listRepeats.useQuery();
  const { data: reality } = trpc.dayPlan.reality.useQuery({ dateKey: today });
  const { setStatus } = useHabitActions();

  const invalidate = () => {
    // A first load still on its way would be kept as it is, without what was just added: drop it and ask again
    void utils.dayPlan.getByDate.cancel().then(() => utils.dayPlan.invalidate());
    void utils.task.invalidate();
  };
  const addItem = trpc.dayPlan.addItem.useMutation({ onSuccess: invalidate });
  const addItems = trpc.dayPlan.addItems.useMutation({ onSuccess: invalidate });
  const failed = (e: { message: string }) => toast.error("Couldn't save that", { description: e.message });
  const updateItem = trpc.dayPlan.updateItem.useMutation({ onSuccess: invalidate, onError: failed });
  const setRepeat = trpc.dayPlan.setRepeat.useMutation({ onSuccess: invalidate, onError: failed });
  const markPlanned = trpc.dayPlan.markPlanned.useMutation({ onSuccess: invalidate });
  const setTop = trpc.task.setTop.useMutation({ onSuccess: invalidate, onError: failed });
  const updateHabit = trpc.habit.update.useMutation({ onSuccess: () => void utils.habit.invalidate(), onError: failed });
  const deleteItem = trpc.dayPlan.deleteItem.useMutation({ onSuccess: invalidate });
  const updateNote = trpc.dayPlan.updateNote.useMutation({ onSuccess: invalidate });
  const carryOver = trpc.dayPlan.carryOver.useMutation({ onSuccess: invalidate });
  const saveTemplate = trpc.dayPlan.saveTemplate.useMutation({ onSuccess: () => void utils.dayPlan.listTemplates.invalidate() });
  const deleteTemplate = trpc.dayPlan.deleteTemplate.useMutation({ onSuccess: () => void utils.dayPlan.listTemplates.invalidate() });
  const deferred = useDeferredDelete((itemId) => deleteItem.mutateAsync({ itemId }).then(() => {}));

  const items = allItems.filter((i) => !deferred.isHidden(i.id));
  const timed = items.filter((i) => i.startTime);
  const anytime = items.filter((i) => !i.startTime);
  const scheduledTaskIds = new Set(items.map((i) => i.taskId).filter(Boolean));
  const isToday = day === today;

  const [text, setText] = useState("");
  const [multi, setMulti] = useState(false);
  const [editing, setEditing] = useState<PlanItem | null>(null);
  const [openHabit, setOpenHabit] = useState<HabitBlock | null>(null);
  const [fixing, setFixing] = useState(params.get("fix") === "1");
  const [morning, setMorning] = useState(false);
  const [note, setNote] = useState("");
  const [templateName, setTemplateName] = useState("");
  const [dragTask, setDragTask] = useState<string | null>(null);
  const now = useNowMinutes();

  useEffect(() => setNote(plan?.note ?? ""), [plan?.note, day]);
  const preview = useMemo(() => (text.trim() && !multi ? parsePlanLine(text) : null), [text, multi]);

  // Work waiting to be scheduled: open tasks due by this day (or undated), not yet on the plan
  const toSchedule = useMemo(
    () =>
      (tasks ?? [])
        .filter((t) => t.status !== "DONE" && !scheduledTaskIds.has(t.id))
        .filter((t) => !t.dueDate || dueKeyOf(t.dueDate)! <= day)
        .sort(
          (a, b) =>
            Number(dueKeyOf(b.topDate) === day) - Number(dueKeyOf(a.topDate) === day) ||
            Number(b.important) - Number(a.important) ||
            b.priority - a.priority ||
            (dueKeyOf(a.dueDate) ?? "9999").localeCompare(dueKeyOf(b.dueDate) ?? "9999")
        )
        .slice(0, 12),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tasks, day, plan?.items]
  );

  // What similar blocks really took beats a guess from points
  const learned = reality?.items ?? [];
  const taskMinutes = (t: { title: string; points: number | null }) =>
    learned.find((l) => l.suggest && sameTitle(l.title) === sameTitle(t.title))?.suggest ?? (t.points ? Math.min(120, Math.max(30, t.points * 30)) : 45);
  const notBefore = isToday ? toHHmm(Math.min(23 * 60 + 45, Math.ceil((now + 5) / 15) * 15)) : undefined;
  // Habits keep their time: nothing is planned on top of them
  const taken = [...timed.map((i) => ({ startTime: i.startTime, endTime: toHHmm(endOf(i)) })), ...habitBusy];
  const slots = freeSlots(taken, DAY_START, DAY_END, notBefore);

  /** Best slot for `minutes`; if no gap fits, right after the last block (never refuses). */
  const placeIn = (minutes: number, free: [number, number][], blocks: { startTime: string | null; endTime: string | null }[]) => {
    const [fit] = autoPlace([{ minutes }], free);
    if (fit) return { startTime: fit.startTime, endTime: fit.endTime, fallback: false };
    const lastEnd = Math.max(
      notBefore ? toMinutes(notBefore) : toMinutes(DAY_START),
      ...blocks.filter((b) => b.startTime).map((b) => toMinutes(b.endTime ?? b.startTime!))
    );
    const start = Math.min(lastEnd + 5, 23 * 60 + 59 - minutes);
    return { startTime: toHHmm(start), endTime: toHHmm(start + minutes), fallback: true };
  };
  const freeMinutes = slots.reduce((a, [s, e]) => a + (e - s), 0);
  const plannedMinutes = timed.reduce((a, i) => a + endOf(i) - startOf(i), 0);
  const doneCount = items.filter((i) => i.completed).length;

  const add = async (raw: string, hourFallback?: number) => {
    const p = parsePlanLine(raw);
    if (!p.title) return;
    let start = p.startTime;
    let end = p.endTime;
    if (!start && hourFallback !== undefined) {
      start = toHHmm(hourFallback * 60);
      end = toHHmm(hourFallback * 60 + (p.minutes ?? 60));
    } else if (!start && p.minutes) {
      const placed = placeIn(p.minutes, slots, taken);
      start = placed.startTime;
      end = placed.endTime;
    }
    await addItem.mutateAsync({ date: day, title: p.title, startTime: start ?? undefined, endTime: end ?? undefined, color: COLORS[items.length % COLORS.length] });
    haptic("tap");
  };

  const addMany = async () => {
    const lines = text.split("\n").map((l) => l.replace(/^[-*•\d.)\s]+/, "").trim()).filter(Boolean).slice(0, 50);
    if (!lines.length) return;
    let blocks: { startTime: string | null; endTime: string | null }[] = [...taken, ...lines.map(parsePlanLine).filter((p) => p.startTime)];
    let free = freeSlots(blocks, DAY_START, DAY_END, notBefore);
    const payload = lines.map((line, i) => {
      const p = parsePlanLine(line);
      let start = p.startTime;
      let end = p.endTime;
      if (!start && p.minutes) {
        const placed = placeIn(p.minutes, free, blocks);
        start = placed.startTime;
        end = placed.endTime;
        blocks = [...blocks, { startTime: start, endTime: end }];
        free = freeSlots(blocks, DAY_START, DAY_END, notBefore);
      }
      return { title: (p.title || line).slice(0, 200), startTime: start, endTime: end, priority: 0, color: COLORS[(items.length + i) % COLORS.length] };
    });
    const r = await addItems.mutateAsync({ date: day, items: payload });
    toast.success(`Added ${r.created} items`);
    setText("");
    setMulti(false);
  };

  const scheduleTask = async (t: (typeof toSchedule)[number], hour?: number) => {
    let start: string, end: string;
    if (hour !== undefined) {
      start = toHHmm(hour * 60);
      end = toHHmm(hour * 60 + taskMinutes(t));
    } else {
      const placed = placeIn(taskMinutes(t), slots, taken);
      start = placed.startTime;
      end = placed.endTime;
    }
    await addItem.mutateAsync({ date: day, title: t.title, startTime: start, endTime: end, taskId: t.id, priority: t.priority >= 3 ? 1 : 0, color: t.goal?.color ?? "#6366f1" });
    haptic("success");
    toast.success(`Scheduled “${t.title}” at ${start}`);
  };

  const autoPlanDay = async () => {
    const picks = toSchedule.slice(0, 6).map((t) => ({ t, minutes: taskMinutes(t) }));
    let blocks: { startTime: string | null; endTime: string | null }[] = [...taken];
    const placed = picks
      .map((pk) => {
        const pos = placeIn(pk.minutes, freeSlots(blocks, DAY_START, DAY_END, notBefore), blocks);
        if (pos.fallback || toMinutes(pos.endTime) > toMinutes(DAY_END)) return null; // auto-plan stays inside the planning window
        blocks = [...blocks, pos];
        return { ...pk, ...pos };
      })
      .filter(Boolean) as (typeof picks[number] & { startTime: string; endTime: string })[];
    if (!placed.length) return toast("Your day is already full — nice planning.");
    await addItems.mutateAsync({
      date: day,
      items: placed.map((p) => ({ title: p.t.title, startTime: p.startTime, endTime: p.endTime, taskId: p.t.id, priority: p.t.priority >= 3 ? 1 : 0, color: p.t.goal?.color ?? "#6366f1" })),
    });
    toast.success(`Planned ${placed.length} task${placed.length === 1 ? "" : "s"} into your free time ✨`);
    haptic("success");
  };

  const applyTemplate = async (tpl: { name: string; items: unknown }) => {
    const list = (Array.isArray(tpl.items) ? tpl.items : []) as { title: string; startTime: string | null; endTime: string | null; priority: number; color: string }[];
    if (!list.length) return;
    const r = await addItems.mutateAsync({ date: day, items: list.map((i) => ({ ...i, priority: i.priority ?? 0, color: i.color ?? "#10b981" })) });
    toast.success(`Applied “${tpl.name}” (${r.created} items)`);
  };

  const weekDays = Array.from({ length: 7 }, (_, i) => addDaysToKey(weekStart, i));
  const countFor = (k: string) => week?.find((p) => dueKeyOf(p.date) === k)?.items.length ?? 0;
  const yUnfinished = yesterday?.items.filter((i) => !i.completed && !i.repeatId).length ?? 0;
  const untimedHabits = habitBlocks.filter((b) => !b.startTime);
  const starred = new Set((tasks ?? []).filter((t) => dueKeyOf(t.topDate) === day).map((t) => t.id));

  const carry = async () => {
    const r = await carryOver.mutateAsync({ fromDate: addDaysToKey(day, -1), toDate: day });
    toast.success(`Carried over ${r.moved} item${r.moved === 1 ? "" : "s"}`);
  };
  /** Moves blocks and offers a way back. */
  const moveWithUndo = async (moves: { id: string; startTime: string; endTime: string }[], tomorrow: string[], text: string) => {
    const before = moves.map((m) => items.find((i) => i.id === m.id)!).map((i) => ({ id: i.id, startTime: i.startTime!, endTime: toHHmm(endOf(i)) }));
    if (!(await move(moves, tomorrow))) return;
    toast.success(text, tomorrow.length ? undefined : { action: { label: "Undo", onClick: () => void move(before) } });
  };
  const moveItem = async (item: PlanItem, startTime: string, endTime: string) => {
    if (!(await move([{ id: item.id, startTime, endTime }])) || !item.repeatId) return;
    toast(`Moved to ${startTime} for this day`, { action: { label: "Later days too", onClick: () => updateItem.mutate({ itemId: item.id, startTime, endTime, future: true }) } });
  };
  const water = (b: HabitBlock) => void setStatus(b.habit, statusOf(b.habit) === "none" ? "done" : "none");
  const moveHabit = async (b: HabitBlock, time: string | null, everyDay: boolean) => {
    if (everyDay && time) {
      await updateHabit.mutateAsync({ id: b.habit.id, scheduledTime: time }).catch(() => null);
      if (b.movedToday) await setHabitTime(b.habit.id, null);
    } else await setHabitTime(b.habit.id, time);
  };
  const startFocus = (item: PlanItem) => {
    const s = useFocusStore.getState();
    if (s.status !== "running" && s.status !== "paused") {
      const length = item.startTime ? endOf(item) - startOf(item) : 25;
      s.start({ minutes: Math.min(180, Math.max(5, length)), planItemId: item.id, taskId: item.taskId, label: item.title.slice(0, 100) });
    } else toast("A focus timer is already running");
    router.push("/focus");
  };
  // Free spots for habits without a time, each one different
  const habitIdeas = autoPlace(untimedHabits.map((b) => ({ minutes: b.habit.kind === "TIMER" ? Math.min(180, Math.max(15, b.habit.targetPerDay)) : 30, id: b.habit.id })), slots);

  return (
    <div className="max-w-6xl mx-auto space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <CalendarDays className="w-6 h-6 text-primary" /> Day Planner
          </h1>
          <p className="text-muted-foreground text-sm">{format(dateKeyToUtcDate(day), "EEEE, MMMM d")}{isToday ? " · today" : ""}</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" className="rounded-xl" onClick={() => setDay(addDaysToKey(day, -1))} aria-label="Previous day"><ChevronLeft className="w-4 h-4" /></Button>
          {!isToday && <Button variant="outline" className="rounded-xl" onClick={() => setDay(today)}>Today</Button>}
          <input type="date" value={day} onChange={(e) => e.target.value && setDay(e.target.value)} className="h-10 px-3 rounded-xl border bg-background text-sm" aria-label="Pick a date" />
          <Button variant="outline" size="icon" className="rounded-xl" onClick={() => setDay(addDaysToKey(day, 1))} aria-label="Next day"><ChevronRight className="w-4 h-4" /></Button>
        </div>
      </div>

      {/* Week strip */}
      <div className="grid grid-cols-7 gap-1.5">
        {weekDays.map((k) => {
          const n = countFor(k);
          const sel = k === day;
          return (
            <button
              key={k}
              type="button"
              onClick={() => setDay(k)}
              className={cn(
                "relative rounded-xl py-2 text-center transition-all",
                sel ? "bg-primary text-primary-foreground shadow-glow-sm" : "bg-card border hover:border-primary/40",
                k === today && !sel && "border-primary/60"
              )}
            >
              <span className="block text-[10px] uppercase tracking-wider opacity-80">{format(dateKeyToUtcDate(k), "EEE")}</span>
              <span className="block text-lg font-bold leading-tight">{format(dateKeyToUtcDate(k), "d")}</span>
              <span className="flex justify-center gap-0.5 h-1.5 mt-0.5">
                {Array.from({ length: Math.min(n, 4) }).map((_, i) => (
                  <span key={i} className={cn("w-1 h-1 rounded-full", sel ? "bg-primary-foreground/80" : "bg-primary/60")} />
                ))}
              </span>
            </button>
          );
        })}
      </div>

      {isToday && plan && !plan.plannedAt && now < 18 * 60 && (
        <button type="button" onClick={() => setMorning(true)} className="w-full rounded-2xl border border-dashed border-primary/50 bg-primary/5 hover:bg-primary/10 p-4 flex items-center gap-3 text-left">
          <Sunrise className="w-6 h-6 text-amber-500 shrink-0" />
          <span className="flex-1"><span className="block font-semibold">Plan today in 2 minutes</span><span className="block text-xs text-muted-foreground">Top 3, habits, and a check that it all fits.</span></span>
          <ChevronRight className="w-4 h-4 text-muted-foreground" />
        </button>
      )}

      {isToday && (items.some((i) => i.startTime) || habitBusy.length > 0) && <PushPrompt why="Get a reminder before each plan starts, even with the app closed." />}
      {isToday && <NowCard items={items} now={now} onDone={toggle} onMove={(m) => void moveWithUndo(m, [], m.length > 1 ? `Added 15 min, moved ${m.length - 1} after it` : "Added 15 min")} onFix={() => setFixing(true)} />}

      {/* Quick add */}
      <Card>
        <CardContent className="p-3">
          {multi ? (
            <div className="space-y-2">
              <p className="text-sm font-medium flex items-center gap-1.5"><ListPlus className="w-4 h-4 text-primary" /> Add many — one per line</p>
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                autoFocus
                rows={5}
                placeholder={"Standup 9:30-9:45am\nDeep work 10am 2h\nLunch 1pm 45m\nGroceries 30m\nCall the bank"}
                className="w-full rounded-xl border bg-background px-3 py-2 text-sm resize-y focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
              <div className="flex justify-between items-center">
                <p className="text-[11px] text-muted-foreground">Times are read automatically; durations fill free slots.</p>
                <div className="flex gap-2">
                  <Button size="sm" variant="ghost" onClick={() => setMulti(false)}>Cancel</Button>
                  <Button size="sm" disabled={!text.trim() || addItems.isPending} onClick={addMany}>Add {text.split("\n").filter((l) => l.trim()).length || ""}</Button>
                </div>
              </div>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-2">
                <Plus className="w-4 h-4 text-muted-foreground ml-1" />
                <input
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  onKeyDown={async (e) => {
                    if (e.key === "Enter" && text.trim()) {
                      e.preventDefault();
                      await add(text);
                      setText("");
                    }
                  }}
                  onPaste={(e) => {
                    if (e.clipboardData.getData("text").includes("\n")) {
                      e.preventDefault();
                      setText(e.clipboardData.getData("text"));
                      setMulti(true);
                    }
                  }}
                  placeholder="Add to your day — “Gym 7-8am”, “Call mom 3:30pm 30m”, “Read 25m”"
                  className="flex-1 min-w-0 h-10 bg-transparent outline-none text-sm"
                  aria-label="Add planner item"
                />
                <Button size="sm" variant="ghost" className="rounded-lg" onClick={() => setMulti(true)} title="Add many at once"><ListPlus className="w-4 h-4" /></Button>
              </div>
              {preview?.title && (preview.startTime || preview.minutes) && (
                <p className="text-[11px] text-primary mt-1 ml-7 flex items-center gap-1.5 animate-fade-in">
                  <Clock className="w-3 h-3" />
                  {preview.startTime ? `${preview.startTime}–${preview.endTime}` : `${preview.minutes} min — placed in your next free slot`}
                  <span className="text-muted-foreground">· {preview.title}</span>
                </p>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <div className="grid lg:grid-cols-3 gap-5 items-start">
        {/* Timeline */}
        <Card className="lg:col-span-2 overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b text-xs">
            <span className="text-muted-foreground">
              <b className="text-foreground">{doneCount}/{items.length}</b> done · {Math.round((plannedMinutes / 60) * 10) / 10}h planned ·{" "}
              <span className={freeMinutes < 60 ? "text-amber-600" : ""}>{Math.round((freeMinutes / 60) * 10) / 10}h free {isToday ? "left" : ""} (7am–10pm)</span>
            </span>
            {items.length > 0 && <div className="w-24 h-1.5 rounded-full bg-muted overflow-hidden"><div className="h-full bg-primary transition-all" style={{ width: `${(doneCount / items.length) * 100}%` }} /></div>}
          </div>
          <Timeline
            day={day}
            isToday={isToday}
            now={now}
            items={items}
            habitBlocks={habitBlocks}
            dropping={!!dragTask}
            onDropTask={(hour) => {
              const t = toSchedule.find((x) => x.id === dragTask);
              setDragTask(null);
              if (t) void scheduleTask(t, hour);
            }}
            onAdd={add}
            onOpen={setEditing}
            onToggle={(i) => toggle(i.id)}
            onMoveItem={moveItem}
            onOpenHabit={setOpenHabit}
            onWater={water}
            onMoveHabit={(b, time) => void moveHabit(b, time, false)}
          />
          {/* Anytime */}
          <div className="border-t p-3">
            <p className="text-xs font-semibold text-muted-foreground mb-1.5 flex items-center gap-1"><Sun className="w-3.5 h-3.5" /> Anytime today</p>
            {anytime.length + untimedHabits.length === 0 ? (
              <p className="text-[11px] text-muted-foreground">Items without a time land here.</p>
            ) : (
              <div className="space-y-1">
                {untimedHabits.map((b) => {
                  const status = isToday ? statusOf(b.habit) : "none";
                  return (
                    <div key={b.habit.id} className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-muted/60 cursor-pointer" onClick={() => setOpenHabit(b)}>
                      {isToday && (
                        <button type="button" onClick={(e) => (e.stopPropagation(), water(b))} aria-label={status === "done" ? `Undo watering ${b.habit.title}` : `Water ${b.habit.title}`} className={cn("w-4 h-4 rounded-full border-2 flex items-center justify-center", status === "done" ? "bg-primary border-primary text-primary-foreground" : "border-sky-500 text-sky-500")}>
                          {status === "done" ? <Check className="w-2.5 h-2.5" strokeWidth={3} /> : <Droplet className="w-2 h-2" fill="currentColor" />}
                        </button>
                      )}
                      <span className={cn("text-sm flex-1", status === "done" && "line-through text-muted-foreground")}>{b.habit.title}</span>
                      <span className="text-[10px] text-muted-foreground">habit</span>
                    </div>
                  );
                })}
                {anytime.map((i) => (
                  <div key={i.id} className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-muted/60 cursor-pointer" onClick={() => setEditing(i)}>
                    <button type="button" onClick={(e) => { e.stopPropagation(); toggle(i.id); }} className={cn("w-4 h-4 rounded-full border-2 flex items-center justify-center", i.completed ? "bg-primary border-primary text-primary-foreground" : "border-muted-foreground/50")} aria-label={`Toggle ${i.title}`}>
                      {i.completed && <Check className="w-2.5 h-2.5" strokeWidth={3} />}
                    </button>
                    <span className={cn("text-sm flex-1", i.completed && "line-through text-muted-foreground")}>{i.repeatId && <Repeat className="inline w-3 h-3 mr-1 text-muted-foreground" />}{i.title}</span>
                    <span className="w-2 h-2 rounded-full" style={{ backgroundColor: i.color }} />
                  </div>
                ))}
              </div>
            )}
          </div>
        </Card>

        {/* Side panel */}
        <div className="space-y-4">
          <Card>
            <CardContent className="p-4 space-y-2">
              <p className="text-sm font-semibold flex items-center gap-1.5"><Sparkles className="w-4 h-4 text-amber-500" /> Intention</p>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                onBlur={() => note !== (plan?.note ?? "") && updateNote.mutate({ date: day, note })}
                rows={2}
                maxLength={500}
                placeholder="Today will be a win if I…"
                className="w-full rounded-xl border bg-background px-3 py-2 text-sm resize-none"
              />
            </CardContent>
          </Card>

          <Card>
            <CardContent className="p-4 space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold flex items-center gap-1.5"><CheckSquare className="w-4 h-4 text-indigo-500" /> To schedule</p>
                {toSchedule.length > 0 && (
                  <Button size="sm" className="rounded-lg h-8" onClick={autoPlanDay} disabled={addItems.isPending} title="Fill your free time with your top tasks">
                    <Wand2 className="w-3.5 h-3.5 mr-1" /> Auto-plan
                  </Button>
                )}
              </div>
              {toSchedule.length === 0 ? (
                <p className="text-xs text-muted-foreground">No open tasks waiting. Add tasks with <kbd className="px-1 rounded border text-[10px]">Q</kbd>.</p>
              ) : (
                <div className="space-y-1">
                  {toSchedule.map((t) => (
                    <div
                      key={t.id}
                      draggable
                      onDragStart={() => setDragTask(t.id)}
                      onDragEnd={() => setDragTask(null)}
                      className="group flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-muted/60 cursor-grab active:cursor-grabbing"
                    >
                      <GripVertical className="w-3.5 h-3.5 text-muted-foreground/40 hidden lg:block" />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm truncate">{t.title}</p>
                        <p className="text-[10px] text-muted-foreground">
                          ~{taskMinutes(t)}m{dueKeyOf(t.topDate) === day ? " · ⭐ top 3" : ""}{t.dueDate && dueKeyOf(t.dueDate)! < day ? " · overdue" : ""}{t.goal ? ` · ${t.goal.title}` : ""}
                        </p>
                      </div>
                      <button type="button" onClick={() => scheduleTask(t)} className="text-[11px] px-2 py-1 rounded-md bg-primary/10 text-primary shrink-0" title="Put in the next free slot">
                        Schedule
                      </button>
                    </div>
                  ))}
                  <p className="text-[10px] text-muted-foreground pt-1 hidden lg:block">Tip: drag a task onto an hour in the timeline.</p>
                </div>
              )}
            </CardContent>
          </Card>

          {yUnfinished > 0 && (
            <Button
              variant="outline"
              className="w-full rounded-xl justify-start"
              disabled={carryOver.isPending}
              onClick={carry}
            >
              <CornerDownRight className="w-4 h-4 mr-2" /> Carry over {yUnfinished} unfinished from {format(dateKeyToUtcDate(addDaysToKey(day, -1)), "EEE")}
            </Button>
          )}

          <RhythmCard today={today} />
          {reality && <RealityCard ratio={reality.ratio} items={reality.items} />}

          <Card>
            <CardContent className="p-4 space-y-2.5">
              <p className="text-sm font-semibold flex items-center gap-1.5"><LayoutTemplate className="w-4 h-4 text-violet-500" /> Day templates</p>
              {templates?.length ? (
                <div className="flex flex-wrap gap-1.5">
                  {templates.map((t) => (
                    <span key={t.id} className="group inline-flex items-center rounded-lg border bg-background text-xs overflow-hidden">
                      <button type="button" onClick={() => applyTemplate(t)} className="px-2.5 py-1.5 hover:bg-muted" title={`Apply ${(t.items as unknown[]).length} items`}>{t.name}</button>
                      <button type="button" onClick={() => deleteTemplate.mutate({ id: t.id })} className="px-1.5 py-1.5 text-muted-foreground hover:text-destructive opacity-60 hover:opacity-100" aria-label={`Delete ${t.name}`}>×</button>
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-[11px] text-muted-foreground">Save a typical day (e.g. “Workday”) and apply it with one tap.</p>
              )}
              {items.length > 0 && (
                <form
                  className="flex gap-2"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (!templateName.trim()) return;
                    try {
                      await saveTemplate.mutateAsync({ name: templateName.trim(), date: day });
                      toast.success(`Saved template “${templateName.trim()}”`);
                      setTemplateName("");
                    } catch (err) {
                      toast.error((err as Error).message);
                    }
                  }}
                >
                  <input value={templateName} onChange={(e) => setTemplateName(e.target.value)} maxLength={40} placeholder="Save this day as…" className="flex-1 min-w-0 h-8 px-2.5 rounded-lg border bg-background text-xs" />
                  <Button type="submit" size="sm" variant="outline" className="h-8 rounded-lg" disabled={!templateName.trim()}><Save className="w-3.5 h-3.5" /></Button>
                </form>
              )}
            </CardContent>
          </Card>
        </div>
      </div>

      <ItemEditor
        item={editing}
        day={day}
        rule={repeats?.find((r) => r.id === editing?.repeatId)?.rule ?? null}
        learned={learned}
        onClose={() => setEditing(null)}
        onSave={(patch) => editing && updateItem.mutate({ itemId: editing.id, ...patch }, { onSuccess: () => setEditing(null) })}
        onSaveRepeat={async (patch, rule) => {
          if (!editing) return;
          // The repeat copies the block, so the block is saved first
          if (!(await updateItem.mutateAsync({ itemId: editing.id, ...patch }).catch(() => null))) return;
          if (await setRepeat.mutateAsync({ itemId: editing.id, rule }).catch(() => null)) toast.success(rule ? "This block now repeats" : "Stopped repeating");
          setEditing(null);
        }}
        onFocus={isToday ? startFocus : null}
        onDelete={() => {
          if (!editing) return;
          deferred.remove(editing.id, editing.title);
          setEditing(null);
        }}
      />
      <HabitSheet
        block={openHabit && (habitBlocks.find((b) => b.habit.id === openHabit.habit.id) ?? openHabit)}
        isToday={isToday}
        onClose={() => setOpenHabit(null)}
        onSet={(s) => {
          if (openHabit) void setStatus(openHabit.habit, s);
          setOpenHabit(null);
        }}
        onTime={(time, everyDay) => {
          if (openHabit) void moveHabit(openHabit, time, everyDay);
          setOpenHabit(null);
        }}
      />
      <FixDaySheet
        open={fixing && isToday && !!plan}
        onClose={() => setFixing(false)}
        items={items}
        now={now}
        busy={habitBusy}
        top={new Set(items.filter((i) => i.taskId && starred.has(i.taskId)).map((i) => i.id))}
        onApply={(moves, tomorrow) => void moveWithUndo(moves, tomorrow, "Your day is back on track")}
      />
      <MorningPlan
        open={morning}
        onClose={() => setMorning(false)}
        carry={{ count: yUnfinished, from: format(dateKeyToUtcDate(addDaysToKey(day, -1)), "EEEE"), run: carry }}
        tasks={[...(tasks ?? []).filter((t) => starred.has(t.id) && t.status !== "DONE"), ...toSchedule.filter((t) => !starred.has(t.id))].slice(0, 8).map((t) => ({ id: t.id, title: t.title, top: starred.has(t.id), note: t.dueDate && dueKeyOf(t.dueDate)! < day ? "overdue" : undefined }))}
        onStar={(id, on) => setTop.mutate({ id, dateKey: day, on })}
        habits={untimedHabits.filter((b) => statusOf(b.habit) === "none").map((b) => ({ id: b.habit.id, title: b.habit.title, suggestion: habitIdeas.find((x) => x.id === b.habit.id)?.startTime ?? null }))}
        onPlaceHabit={setHabitTime}
        intention={note}
        onIntention={(text) => (setNote(text), updateNote.mutate({ date: day, note: text }))}
        plannedMinutes={plannedMinutes + habitBusy.reduce((a, b) => a + toMinutes(b.endTime) - toMinutes(b.startTime), 0)}
        freeMinutes={freeMinutes}
        canAutoPlan={toSchedule.length > 0}
        onAutoPlan={autoPlanDay}
        onFinish={() => {
          markPlanned.mutate({ date: day });
          haptic("success");
          toast.success("Your day is ready");
        }}
      />
    </div>
  );
}
