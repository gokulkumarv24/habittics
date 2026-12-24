"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { format } from "date-fns";
import { AnimatePresence, motion } from "framer-motion";
import {
  CalendarDays, ChevronLeft, ChevronRight, Check, Clock, Trash2, Sparkles, ListPlus, Plus, Wand2, CornerDownRight,
  LayoutTemplate, Save, Sprout, CheckSquare, GripVertical, Sun,
} from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { addDaysToKey, dateKeyToUtcDate, localDateKey, weekStartKeyOf } from "@/lib/dates";
import { isScheduledOnKey, type Frequency } from "@/lib/streak";
import { autoPlace, freeSlots, parsePlanLine, toHHmm, toMinutes } from "@/lib/plan-parse";
import { dueKeyOf } from "@/lib/task-ui";
import { haptic } from "@/lib/haptics";
import { useDeferredDelete } from "@/hooks/use-deferred-delete";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Sheet } from "@/components/ui/sheet";

const START_H = 6;
const END_H = 23;
const HOUR_PX = 60;
const COLORS = ["#10b981", "#3b82f6", "#8b5cf6", "#f59e0b", "#ef4444", "#ec4899", "#14b8a6", "#64748b"];
const PRIORITY = ["Normal", "High", "Urgent"];
const DAY_START = "07:00";
const DAY_END = "22:00";

type PlanItem = {
  id: string;
  title: string;
  startTime: string | null;
  endTime: string | null;
  completed: boolean;
  priority: number;
  color: string;
  taskId: string | null;
};

const nowHHmm = () => {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

/** Assigns side-by-side lanes to overlapping timed items. */
function layoutLanes(items: PlanItem[]) {
  const timed = items.filter((i) => i.startTime).sort((a, b) => toMinutes(a.startTime!) - toMinutes(b.startTime!));
  const out: { item: PlanItem; lane: number; lanes: number }[] = [];
  let group: typeof out = [];
  let groupEnd = -1;
  const flush = () => {
    const lanes = Math.max(1, ...group.map((g) => g.lane + 1));
    group.forEach((g) => out.push({ ...g, lanes }));
    group = [];
  };
  for (const item of timed) {
    const s = toMinutes(item.startTime!);
    const e = item.endTime ? toMinutes(item.endTime) : s + 30;
    if (s >= groupEnd) {
      flush();
      groupEnd = e;
    } else groupEnd = Math.max(groupEnd, e);
    const used = new Set(group.filter((g) => toMinutes(g.item.endTime ?? toHHmm(toMinutes(g.item.startTime!) + 30)) > s).map((g) => g.lane));
    let lane = 0;
    while (used.has(lane)) lane++;
    group.push({ item, lane, lanes: 1 });
  }
  flush();
  return out;
}

export default function PlannerPage() {
  const today = localDateKey();
  const [day, setDay] = useState(today);
  const utils = trpc.useUtils();
  const { data: settings } = trpc.user.getSettings.useQuery();
  const weekStart = weekStartKeyOf(day, settings?.weekStartDay ?? 1);
  const { data: plan } = trpc.dayPlan.getByDate.useQuery({ date: day });
  const { data: week } = trpc.dayPlan.getUpcoming.useQuery({ days: 7, dateKey: weekStart });
  const { data: yesterday } = trpc.dayPlan.getByDate.useQuery({ date: addDaysToKey(day, -1) });
  const { data: habits } = trpc.habit.getAll.useQuery({ dateKey: today });
  const { data: tasks } = trpc.task.list.useQuery();
  const { data: templates } = trpc.dayPlan.listTemplates.useQuery();

  const invalidate = () => {
    void utils.dayPlan.invalidate();
    void utils.task.invalidate();
  };
  const addItem = trpc.dayPlan.addItem.useMutation({ onSuccess: invalidate });
  const addItems = trpc.dayPlan.addItems.useMutation({ onSuccess: invalidate });
  const toggle = trpc.dayPlan.toggleItem.useMutation({ onSuccess: invalidate });
  const updateItem = trpc.dayPlan.updateItem.useMutation({ onSuccess: invalidate });
  const deleteItem = trpc.dayPlan.deleteItem.useMutation({ onSuccess: invalidate });
  const updateNote = trpc.dayPlan.updateNote.useMutation({ onSuccess: invalidate });
  const carryOver = trpc.dayPlan.carryOver.useMutation({ onSuccess: invalidate });
  const saveTemplate = trpc.dayPlan.saveTemplate.useMutation({ onSuccess: () => void utils.dayPlan.listTemplates.invalidate() });
  const deleteTemplate = trpc.dayPlan.deleteTemplate.useMutation({ onSuccess: () => void utils.dayPlan.listTemplates.invalidate() });
  const deferred = useDeferredDelete((itemId) => deleteItem.mutateAsync({ itemId }).then(() => {}));

  const items: PlanItem[] = (plan?.items ?? []).filter((i) => !deferred.isHidden(i.id)) as PlanItem[];
  const timed = items.filter((i) => i.startTime);
  const anytime = items.filter((i) => !i.startTime);
  const scheduledTaskIds = new Set(items.map((i) => i.taskId).filter(Boolean));
  const isToday = day === today;

  const [text, setText] = useState("");
  const [multi, setMulti] = useState(false);
  const [editing, setEditing] = useState<PlanItem | null>(null);
  const [slotInput, setSlotInput] = useState<{ hour: number; value: string } | null>(null);
  const [note, setNote] = useState("");
  const [templateName, setTemplateName] = useState("");
  const [dragTask, setDragTask] = useState<string | null>(null);
  const [now, setNow] = useState(nowHHmm());
  const timelineRef = useRef<HTMLDivElement>(null);
  // Wider screens reserve a column for habit placeholders; phones keep a slim strip.
  const [wide, setWide] = useState(true);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 640px)");
    const on = () => setWide(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);

  useEffect(() => setNote(plan?.note ?? ""), [plan?.note, day]);
  useEffect(() => {
    const id = setInterval(() => setNow(nowHHmm()), 60_000);
    return () => clearInterval(id);
  }, []);
  // Scroll the timeline to "now" (or 8am) when the day changes
  useEffect(() => {
    const target = isToday ? Math.max(START_H, Number(now.slice(0, 2)) - 1) : 8;
    timelineRef.current?.scrollTo({ top: (target - START_H) * HOUR_PX, behavior: "smooth" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [day]);

  const preview = useMemo(() => (text.trim() && !multi ? parsePlanLine(text) : null), [text, multi]);

  const scheduledHabits = (habits ?? []).filter(
    (h) => h.scheduledTime && h.kind !== "QUIT" && (day === today ? h.dueToday : isScheduledOnKey(h.frequency as Frequency, h.customDays, day))
  );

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

  const taskMinutes = (t: { points: number | null }) => (t.points ? Math.min(120, Math.max(30, t.points * 30)) : 45);
  const notBefore = isToday ? toHHmm(Math.ceil((toMinutes(now) + 5) / 15) * 15) : undefined;
  const slots = freeSlots(timed, DAY_START, DAY_END, notBefore);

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
  const plannedMinutes = timed.reduce((a, i) => a + (i.endTime ? toMinutes(i.endTime) - toMinutes(i.startTime!) : 30), 0);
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
      const placed = placeIn(p.minutes, slots, timed);
      start = placed.startTime;
      end = placed.endTime;
    }
    await addItem.mutateAsync({ date: day, title: p.title, startTime: start ?? undefined, endTime: end ?? undefined, color: COLORS[items.length % COLORS.length] });
    haptic("tap");
  };

  const addMany = async () => {
    const lines = text.split("\n").map((l) => l.replace(/^[-*•\d.)\s]+/, "").trim()).filter(Boolean).slice(0, 50);
    if (!lines.length) return;
    let blocks: { startTime: string | null; endTime: string | null }[] = [...timed, ...lines.map(parsePlanLine).filter((p) => p.startTime)];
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
      const placed = placeIn(taskMinutes(t), slots, timed);
      start = placed.startTime;
      end = placed.endTime;
    }
    await addItem.mutateAsync({ date: day, title: t.title, startTime: start, endTime: end, taskId: t.id, priority: t.priority >= 3 ? 1 : 0, color: t.goal?.color ?? "#6366f1" });
    haptic("success");
    toast.success(`Scheduled “${t.title}” at ${start}`);
  };

  const autoPlanDay = async () => {
    const picks = toSchedule.slice(0, 6).map((t) => ({ t, minutes: taskMinutes(t) }));
    let blocks: { startTime: string | null; endTime: string | null }[] = [...timed];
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
  const yUnfinished = yesterday?.items.filter((i) => !i.completed).length ?? 0;
  const lanes = layoutLanes(timed);
  const nowTop = (toMinutes(now) - START_H * 60) * (HOUR_PX / 60);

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
          <div ref={timelineRef} className="relative max-h-[640px] overflow-y-auto">
            <div className="relative" style={{ height: (END_H - START_H) * HOUR_PX }}>
              {/* hour rows */}
              {Array.from({ length: END_H - START_H }, (_, i) => START_H + i).map((h) => (
                <div
                  key={h}
                  className={cn("absolute inset-x-0 border-t border-border/50 group", dragTask && "hover:bg-primary/5")}
                  style={{ top: (h - START_H) * HOUR_PX, height: HOUR_PX }}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const t = toSchedule.find((x) => x.id === dragTask);
                    setDragTask(null);
                    if (t) void scheduleTask(t, h);
                  }}
                  onClick={() => setSlotInput({ hour: h, value: "" })}
                >
                  <span className="absolute left-2 -top-2 text-[10px] text-muted-foreground bg-card px-1 select-none">
                    {format(new Date(2000, 0, 1, h), "h a")}
                  </span>
                  <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] text-muted-foreground opacity-0 group-hover:opacity-100 pointer-events-none">+ add at {format(new Date(2000, 0, 1, h), "h a")}</span>
                </div>
              ))}

              {/* inline add at a clicked hour */}
              {slotInput && (
                <div className="absolute left-14 right-3 z-20" style={{ top: (slotInput.hour - START_H) * HOUR_PX + 6 }} onClick={(e) => e.stopPropagation()}>
                  <input
                    autoFocus
                    value={slotInput.value}
                    onChange={(e) => setSlotInput({ ...slotInput, value: e.target.value })}
                    onKeyDown={async (e) => {
                      if (e.key === "Enter" && slotInput.value.trim()) {
                        await add(slotInput.value, slotInput.hour);
                        setSlotInput(null);
                      }
                      if (e.key === "Escape") setSlotInput(null);
                    }}
                    onBlur={() => setTimeout(() => setSlotInput(null), 150)}
                    placeholder={`What at ${format(new Date(2000, 0, 1, slotInput.hour), "h a")}? (add “30m” for a shorter block)`}
                    className="w-full h-10 px-3 rounded-xl border-2 border-primary bg-card shadow-float text-sm outline-none"
                  />
                </div>
              )}

              {/* habit ghosts */}
              {scheduledHabits.map((h) => {
                const s = toMinutes(h.scheduledTime!);
                if (s < START_H * 60) return null;
                return (
                  <div
                    key={h.id}
                    title={h.title}
                    className="absolute right-2 sm:right-3 w-[13%] sm:w-[30%] rounded-lg border border-dashed border-emerald-400/60 bg-emerald-500/5 px-1.5 sm:px-2 py-1 text-[11px] text-emerald-700 dark:text-emerald-400 pointer-events-none flex items-center justify-center sm:justify-start gap-1"
                    style={{ top: (s - START_H * 60) * (HOUR_PX / 60) + 2, height: HOUR_PX / 2 - 4 }}
                  >
                    <Sprout className="w-3 h-3 shrink-0" /> <span className="truncate hidden sm:inline">{h.title}</span>
                  </div>
                );
              })}

              {/* items */}
              <AnimatePresence>
                {lanes.map(({ item, lane, lanes: n }) => {
                  const s = toMinutes(item.startTime!);
                  const e = item.endTime ? toMinutes(item.endTime) : s + 30;
                  const top = (Math.max(s, START_H * 60) - START_H * 60) * (HOUR_PX / 60);
                  const height = Math.max(26, (e - Math.max(s, START_H * 60)) * (HOUR_PX / 60) - 3);
                  const widthPct = (scheduledHabits.length ? (wide ? 66 : 84) : 100) / n;
                  return (
                    <motion.div
                      key={item.id}
                      layout
                      initial={{ opacity: 0, scale: 0.97 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.95 }}
                      className={cn("absolute z-10 rounded-xl border-l-4 shadow-sm overflow-hidden cursor-pointer group/item", item.completed ? "opacity-55" : "hover:shadow-card")}
                      style={{
                        top: top + 1,
                        height,
                        left: `calc(3.5rem + (100% - 4.25rem) * ${(lane * widthPct) / 100})`,
                        width: `calc((100% - 4.25rem) * ${widthPct / 100} - 4px)`,
                        borderLeftColor: item.color,
                        backgroundColor: `${item.color}1a`,
                      }}
                      onClick={(ev) => {
                        ev.stopPropagation();
                        setEditing(item);
                      }}
                    >
                      <div className="flex items-start gap-2 px-2 py-1 h-full">
                        <button
                          type="button"
                          onClick={(ev) => {
                            ev.stopPropagation();
                            toggle.mutate({ itemId: item.id });
                            haptic(item.completed ? "tap" : "success");
                          }}
                          className={cn("mt-0.5 w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0", item.completed ? "bg-primary border-primary text-primary-foreground" : "border-muted-foreground/50 bg-card")}
                          aria-label={item.completed ? `Reopen ${item.title}` : `Complete ${item.title}`}
                        >
                          {item.completed && <Check className="w-2.5 h-2.5" strokeWidth={3} />}
                        </button>
                        <div className="min-w-0 flex-1">
                          <p className={cn("text-xs font-semibold leading-tight truncate", item.completed && "line-through")}>
                            {item.taskId && <CheckSquare className="inline w-3 h-3 mr-1 -mt-0.5 text-indigo-500" />}
                            {item.title}
                          </p>
                          {height > 34 && <p className="text-[10px] text-muted-foreground">{item.startTime}–{item.endTime ?? ""}{item.priority ? ` · ${PRIORITY[item.priority]}` : ""}</p>}
                        </div>
                      </div>
                    </motion.div>
                  );
                })}
              </AnimatePresence>

              {/* now line */}
              {isToday && nowTop > 0 && nowTop < (END_H - START_H) * HOUR_PX && (
                <div className="absolute left-12 right-0 z-20 pointer-events-none flex items-center" style={{ top: nowTop }}>
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500 -ml-1 shadow" />
                  <span className="flex-1 h-0.5 bg-rose-500/80" />
                </div>
              )}
            </div>
          </div>
          {/* Anytime */}
          <div className="border-t p-3">
            <p className="text-xs font-semibold text-muted-foreground mb-1.5 flex items-center gap-1"><Sun className="w-3.5 h-3.5" /> Anytime today</p>
            {anytime.length === 0 ? (
              <p className="text-[11px] text-muted-foreground">Items without a time land here.</p>
            ) : (
              <div className="space-y-1">
                {anytime.map((i) => (
                  <div key={i.id} className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-muted/60 cursor-pointer" onClick={() => setEditing(i)}>
                    <button type="button" onClick={(e) => { e.stopPropagation(); toggle.mutate({ itemId: i.id }); }} className={cn("w-4 h-4 rounded-full border-2 flex items-center justify-center", i.completed ? "bg-primary border-primary text-primary-foreground" : "border-muted-foreground/50")} aria-label={`Toggle ${i.title}`}>
                      {i.completed && <Check className="w-2.5 h-2.5" strokeWidth={3} />}
                    </button>
                    <span className={cn("text-sm flex-1", i.completed && "line-through text-muted-foreground")}>{i.title}</span>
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
              onClick={async () => {
                const r = await carryOver.mutateAsync({ fromDate: addDaysToKey(day, -1), toDate: day });
                toast.success(`Carried over ${r.moved} item${r.moved === 1 ? "" : "s"}`);
              }}
            >
              <CornerDownRight className="w-4 h-4 mr-2" /> Carry over {yUnfinished} unfinished from {format(dateKeyToUtcDate(addDaysToKey(day, -1)), "EEE")}
            </Button>
          )}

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
        onClose={() => setEditing(null)}
        onSave={(patch) => editing && updateItem.mutate({ itemId: editing.id, ...patch }, { onSuccess: () => setEditing(null) })}
        onDelete={() => {
          if (!editing) return;
          deferred.remove(editing.id, editing.title);
          setEditing(null);
        }}
      />
    </div>
  );
}

function ItemEditor({
  item,
  onClose,
  onSave,
  onDelete,
}: {
  item: PlanItem | null;
  onClose: () => void;
  onSave: (p: { title: string; startTime: string | null; endTime: string | null; priority: number; color: string }) => void;
  onDelete: () => void;
}) {
  const [f, setF] = useState({ title: "", startTime: "", endTime: "", priority: 0, color: COLORS[0] });
  const [forId, setForId] = useState<string | null>(null);
  if (item && item.id !== forId) {
    setForId(item.id);
    setF({ title: item.title, startTime: item.startTime ?? "", endTime: item.endTime ?? "", priority: item.priority, color: item.color });
  }
  const shift = (mins: number) => {
    if (!f.startTime) return;
    const s = Math.max(0, Math.min(23 * 60, toMinutes(f.startTime) + mins));
    const len = f.endTime ? toMinutes(f.endTime) - toMinutes(f.startTime) : 60;
    setF({ ...f, startTime: toHHmm(s), endTime: toHHmm(Math.min(23 * 60 + 59, s + len)) });
  };
  return (
    <Sheet open={!!item} onOpenChange={(o) => !o && (setForId(null), onClose())} title="Plan block">
      <div className="space-y-3">
        <input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={200} className="w-full h-11 px-3 rounded-xl border bg-background font-medium" />
        <div className="grid grid-cols-2 gap-2">
          <label className="text-xs text-muted-foreground space-y-1">Start<input type="time" value={f.startTime} onChange={(e) => setF({ ...f, startTime: e.target.value })} className="w-full h-10 px-3 rounded-xl border bg-background text-sm text-foreground" /></label>
          <label className="text-xs text-muted-foreground space-y-1">End<input type="time" value={f.endTime} onChange={(e) => setF({ ...f, endTime: e.target.value })} className="w-full h-10 px-3 rounded-xl border bg-background text-sm text-foreground" /></label>
        </div>
        {f.startTime && (
          <div className="flex gap-1.5">
            {[-60, -15, 15, 60].map((m) => (
              <button key={m} type="button" onClick={() => shift(m)} className="flex-1 text-xs py-1.5 rounded-lg border hover:bg-muted">{m > 0 ? "+" : "−"}{Math.abs(m) >= 60 ? `${Math.abs(m) / 60}h` : `${Math.abs(m)}m`}</button>
            ))}
            <button type="button" onClick={() => setF({ ...f, startTime: "", endTime: "" })} className="flex-1 text-xs py-1.5 rounded-lg border hover:bg-muted">Anytime</button>
          </div>
        )}
        <div className="flex gap-1.5">
          {PRIORITY.map((p, i) => (
            <button key={p} type="button" onClick={() => setF({ ...f, priority: i })} className={cn("flex-1 text-xs py-2 rounded-lg border", f.priority === i ? "border-primary bg-primary/5" : "hover:bg-muted")}>{p}</button>
          ))}
        </div>
        <div className="flex gap-2">
          {COLORS.map((c) => (
            <button key={c} type="button" onClick={() => setF({ ...f, color: c })} aria-label={`Colour ${c}`} className={cn("w-7 h-7 rounded-full", f.color === c && "ring-2 ring-offset-2 ring-primary")} style={{ backgroundColor: c }} />
          ))}
        </div>
        <div className="flex gap-2 pt-1">
          <Button
            className="flex-1 rounded-xl"
            disabled={!f.title.trim() || (!!f.startTime && !!f.endTime && f.endTime <= f.startTime)}
            onClick={() => onSave({ title: f.title.trim(), startTime: f.startTime || null, endTime: f.startTime ? f.endTime || null : null, priority: f.priority, color: f.color })}
          >
            Save
          </Button>
          <Button variant="outline" className="rounded-xl hover:bg-destructive/10 hover:text-destructive" onClick={onDelete} aria-label="Delete"><Trash2 className="w-4 h-4" /></Button>
        </div>
        {!!f.startTime && !!f.endTime && f.endTime <= f.startTime && <p className="text-xs text-destructive">End must be after start.</p>}
      </div>
    </Sheet>
  );
}
