"use client";

import { Suspense, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { format } from "date-fns";
import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import {
  CheckSquare, Columns3, Grid2x2, Rocket, ListTodo, ChevronLeft, ChevronRight, ArrowRight, Play, Check,
  Search, HelpCircle, CornerDownRight,
} from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { addDaysToKey, dateKeyToUtcDate, localDateKey, weekStartKeyOf } from "@/lib/dates";
import { QUADRANTS, STATUSES, dueKeyOf, type TaskStatus } from "@/lib/task-ui";
import { useTaskActions, type TaskItem } from "@/hooks/use-task-actions";
import { QuickAdd, QUICK_ADD_HELP } from "@/components/tasks/quick-add";
import { TaskRow, TaskMeta, TaskCheckbox } from "@/components/tasks/task-row";
import { TaskEditor } from "@/components/tasks/task-editor";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

const VIEWS = [
  { id: "board", label: "Board", icon: Columns3 },
  { id: "matrix", label: "Matrix", icon: Grid2x2 },
  { id: "sprint", label: "Sprint", icon: Rocket },
  { id: "list", label: "List", icon: ListTodo },
] as const;
type View = (typeof VIEWS)[number]["id"];

function TasksInner() {
  const params = useSearchParams();
  const router = useRouter();
  const view = (VIEWS.find((v) => v.id === params.get("view"))?.id ?? "board") as View;
  const [editing, setEditing] = useState<TaskItem | null>(null);
  const [showHelp, setShowHelp] = useState(false);
  const [query, setQuery] = useState("");
  const { data: tasks, isLoading } = trpc.task.list.useQuery();

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return tasks ?? [];
    return (tasks ?? []).filter(
      (t) =>
        t.title.toLowerCase().includes(q) ||
        t.tags.some((g) => g.includes(q.replace(/^#/, ""))) ||
        t.goal?.title.toLowerCase().includes(q)
    );
  }, [tasks, query]);

  const open = (tasks ?? []).filter((t) => t.status !== "DONE").length;

  return (
    <div className="max-w-[1400px] mx-auto space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <CheckSquare className="w-6 h-6 text-primary" /> Tasks
          </h1>
          <p className="text-muted-foreground text-sm">{open} open · plan in sprints, prioritise with the matrix, ship on the board.</p>
        </div>
        <div className="flex p-1 rounded-xl bg-muted/70 border">
          {VIEWS.map((v) => (
            <button
              key={v.id}
              type="button"
              onClick={() => router.replace(`/tasks?view=${v.id}`, { scroll: false })}
              className={cn(
                "relative flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors",
                view === v.id ? "text-foreground" : "text-muted-foreground hover:text-foreground"
              )}
            >
              {view === v.id && <motion.span layoutId="task-view-pill" className="absolute inset-0 rounded-lg bg-card shadow-sm" transition={{ type: "spring", stiffness: 500, damping: 35 }} />}
              <v.icon className="relative w-4 h-4" />
              <span className="relative hidden sm:inline">{v.label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-col md:flex-row gap-2">
        <QuickAdd className="flex-1" defaults={view === "sprint" ? { dueKey: localDateKey() } : undefined} />
        <div className="flex gap-2">
          <div className="flex items-center gap-2 h-11 px-3 rounded-xl border bg-background/70 md:w-56">
            <Search className="w-4 h-4 text-muted-foreground" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Filter…" className="bg-transparent outline-none text-sm flex-1 min-w-0" aria-label="Filter tasks" />
          </div>
          <Button variant="outline" size="icon" className="h-11 w-11 rounded-xl shrink-0" onClick={() => setShowHelp((s) => !s)} aria-label="Quick add syntax">
            <HelpCircle className="w-4 h-4" />
          </Button>
        </div>
      </div>

      <AnimatePresence>
        {showHelp && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-1.5 p-4 rounded-xl border bg-muted/30 text-xs">
              {QUICK_ADD_HELP.map(([syntax, meaning]) => (
                <div key={syntax} className="flex justify-between gap-2">
                  <code className="font-mono text-primary">{syntax}</code>
                  <span className="text-muted-foreground">{meaning}</span>
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {isLoading ? (
        <div className="grid md:grid-cols-3 gap-4">
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-72 rounded-2xl" />)}
        </div>
      ) : view === "board" ? (
        <BoardView tasks={filtered} onOpen={setEditing} />
      ) : view === "matrix" ? (
        <MatrixView tasks={filtered} onOpen={setEditing} />
      ) : view === "sprint" ? (
        <SprintView onOpen={setEditing} />
      ) : (
        <ListView tasks={filtered} onOpen={setEditing} />
      )}

      <TaskEditor task={editing} onClose={() => setEditing(null)} />
    </div>
  );
}

/* ---------------- Board (Kanban) ---------------- */

function BoardView({ tasks, onOpen }: { tasks: TaskItem[]; onOpen: (t: TaskItem) => void }) {
  const { moveTask } = useTaskActions();
  const [dragId, setDragId] = useState<string | null>(null);
  const [overCol, setOverCol] = useState<TaskStatus | null>(null);

  const byStatus = (s: TaskStatus) => tasks.filter((t) => t.status === s).sort((a, b) => a.order - b.order);

  const dropOn = (status: TaskStatus, beforeId?: string) => {
    const task = tasks.find((t) => t.id === dragId);
    setDragId(null);
    setOverCol(null);
    if (!task) return;
    const col = byStatus(status).filter((t) => t.id !== task.id);
    let order: number;
    if (beforeId) {
      const i = col.findIndex((t) => t.id === beforeId);
      const prev = col[i - 1]?.order ?? col[i].order - 2;
      order = (prev + col[i].order) / 2;
    } else order = (col[col.length - 1]?.order ?? 0) + 1;
    if (task.status === status && Math.abs(task.order - order) < 1e-9) return;
    void moveTask(task, { status, order });
  };

  return (
    <div className="flex md:grid md:grid-cols-3 gap-4 overflow-x-auto snap-x snap-mandatory -mx-4 px-4 md:mx-0 md:px-0 pb-2">
      {STATUSES.map((col) => {
        const items = byStatus(col.id);
        const effort = items.reduce((a, t) => a + (t.points ?? 0), 0);
        return (
          <div
            key={col.id}
            onDragOver={(e) => {
              e.preventDefault();
              setOverCol(col.id);
            }}
            onDragLeave={() => setOverCol(null)}
            onDrop={(e) => {
              e.preventDefault();
              dropOn(col.id);
            }}
            className={cn(
              "snap-center shrink-0 w-[85vw] sm:w-[60vw] md:w-auto rounded-2xl border bg-muted/30 p-3 flex flex-col min-h-[320px] transition-colors",
              overCol === col.id && "bg-primary/5 border-primary/40"
            )}
          >
            <div className="flex items-center gap-2 px-1 mb-3">
              <span className={cn("w-2.5 h-2.5 rounded-full bg-gradient-to-br", col.accent)} />
              <span className="text-sm font-semibold">{col.label}</span>
              <span className="text-xs text-muted-foreground font-mono">{items.length}</span>
              {effort > 0 && <span className="ml-auto text-[10px] font-mono text-muted-foreground">{effort} pts</span>}
            </div>
            <div className="space-y-2 flex-1">
              <AnimatePresence initial={false}>
                {items.map((t) => (
                  <motion.div
                    key={t.id}
                    layout
                    initial={{ opacity: 0, scale: 0.96 }}
                    animate={{ opacity: dragId === t.id ? 0.4 : 1, scale: 1 }}
                    exit={{ opacity: 0, scale: 0.9 }}
                    transition={{ type: "spring", stiffness: 500, damping: 38 }}
                  >
                    <div
                      draggable
                      onDragStart={(e) => {
                        setDragId(t.id);
                        e.dataTransfer.effectAllowed = "move";
                      }}
                      onDragEnd={() => setDragId(null)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        dropOn(col.id, t.id);
                      }}
                      onClick={() => onOpen(t)}
                      className="group relative rounded-xl border bg-card p-3 shadow-sm hover:shadow-card hover:-translate-y-0.5 transition-all cursor-grab active:cursor-grabbing"
                    >
                      <div className="flex items-start gap-2.5">
                        <div className="pt-0.5">
                          <TaskCheckbox done={t.status === "DONE"} onClick={() => moveTask(t, { status: t.status === "DONE" ? "TODO" : "DONE" })} label={`Toggle ${t.title}`} />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className={cn("text-sm font-medium leading-snug", t.status === "DONE" && "line-through text-muted-foreground")}>{t.title}</p>
                          <TaskMeta task={t} />
                        </div>
                      </div>
                      {t.status !== "DONE" && (
                        <div className="flex justify-end gap-1 mt-2 md:mt-0 md:absolute md:bottom-2 md:right-2 md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100 transition-opacity">
                          {t.status === "TODO" && (
                            <button type="button" onClick={(e) => { e.stopPropagation(); void moveTask(t, { status: "DOING" }); }} className="text-[11px] px-2 py-1 rounded-md bg-sky-500/10 text-sky-600 dark:text-sky-400 flex items-center gap-1">
                              <Play className="w-3 h-3" /> Start
                            </button>
                          )}
                          <button type="button" onClick={(e) => { e.stopPropagation(); void moveTask(t, { status: "DONE" }); }} className="text-[11px] px-2 py-1 rounded-md bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 flex items-center gap-1">
                            <Check className="w-3 h-3" /> Done
                          </button>
                        </div>
                      )}
                    </div>
                  </motion.div>
                ))}
              </AnimatePresence>
              {items.length === 0 && (
                <div className="h-24 rounded-xl border-2 border-dashed border-border/60 flex items-center justify-center text-xs text-muted-foreground">
                  {col.id === "DONE" ? "Finished tasks land here" : "Drop tasks here"}
                </div>
              )}
            </div>
            {col.id !== "DONE" && <QuickAdd size="sm" className="mt-3" placeholder="Add…" defaults={{ status: col.id }} />}
          </div>
        );
      })}
    </div>
  );
}

/* ---------------- Eisenhower matrix ---------------- */

const TONES = {
  rose: "border-rose-300/50 bg-rose-500/[0.04] dark:border-rose-900/50",
  emerald: "border-emerald-300/50 bg-emerald-500/[0.04] dark:border-emerald-900/50",
  amber: "border-amber-300/50 bg-amber-500/[0.04] dark:border-amber-900/50",
  slate: "border-slate-300/50 bg-slate-500/[0.04] dark:border-slate-800",
} as const;
const TONE_TEXT = { rose: "text-rose-600", emerald: "text-emerald-600", amber: "text-amber-600", slate: "text-slate-500" } as const;

function MatrixView({ tasks, onOpen }: { tasks: TaskItem[]; onOpen: (t: TaskItem) => void }) {
  const { moveTask } = useTaskActions();
  const [dragId, setDragId] = useState<string | null>(null);
  const openTasks = tasks.filter((t) => t.status !== "DONE");

  return (
    <div className="grid md:grid-cols-2 gap-4">
      {QUADRANTS.map((q) => {
        const items = openTasks.filter((t) => t.urgent === q.urgent && t.important === q.important);
        return (
          <div
            key={q.id}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const t = tasks.find((x) => x.id === dragId);
              setDragId(null);
              if (t && (t.urgent !== q.urgent || t.important !== q.important)) void moveTask(t, { urgent: q.urgent, important: q.important });
            }}
            className={cn("rounded-2xl border p-4 min-h-[220px] flex flex-col", TONES[q.tone])}
          >
            <div className="flex items-baseline justify-between mb-2">
              <div>
                <p className={cn("text-sm font-bold", TONE_TEXT[q.tone])}>{q.title}</p>
                <p className="text-[11px] text-muted-foreground">{q.hint}</p>
              </div>
              <span className="text-xs font-mono text-muted-foreground">{items.length}</span>
            </div>
            <div className="space-y-0.5 flex-1">
              {items.map((t) => (
                <div key={t.id} draggable onDragStart={() => setDragId(t.id)} onDragEnd={() => setDragId(null)} className="cursor-grab">
                  <TaskRow task={t} onOpen={onOpen} />
                </div>
              ))}
              {items.length === 0 && <p className="text-xs text-muted-foreground py-6 text-center">Drag tasks here</p>}
            </div>
          </div>
        );
      })}
      <p className="md:col-span-2 text-xs text-muted-foreground">
        Tip: add <code className="text-primary">!!</code> (urgent) or <code className="text-primary">*</code> (important) when typing a task. On mobile, open a task to move it between quadrants.
      </p>
    </div>
  );
}

/* ---------------- Sprint (weekly) ---------------- */

function SprintView({ onOpen }: { onOpen: (t: TaskItem) => void }) {
  const today = localDateKey();
  const { data: settings } = trpc.user.getSettings.useQuery();
  const current = weekStartKeyOf(today, settings?.weekStartDay ?? 1);
  const [week, setWeek] = useState<string | null>(null);
  const weekStartKey = week ?? current;
  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.task.sprint.useQuery({ weekStartKey, todayKey: today }, { enabled: !!settings });
  const carry = trpc.task.carryOver.useMutation({
    onSuccess: (r) => {
      toast.success(`Moved ${r.moved} unfinished task${r.moved === 1 ? "" : "s"} to next sprint`);
      void utils.task.invalidate();
    },
  });

  const pct = data && data.committed ? Math.round((data.completed / data.committed) * 100) : 0;
  const chart = data?.burndown.map((b) => ({ ...b, day: format(dateKeyToUtcDate(b.dateKey), "EEE") })) ?? [];
  const days = Array.from({ length: 7 }, (_, i) => addDaysToKey(weekStartKey, i));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button variant="outline" size="icon" className="rounded-xl" onClick={() => setWeek(addDaysToKey(weekStartKey, -7))} aria-label="Previous sprint">
            <ChevronLeft className="w-4 h-4" />
          </Button>
          <div className="text-sm">
            <p className="font-semibold">{weekStartKey === current ? "This sprint" : weekStartKey > current ? "Upcoming sprint" : "Past sprint"}</p>
            <p className="text-xs text-muted-foreground">
              {format(dateKeyToUtcDate(weekStartKey), "MMM d")} – {format(dateKeyToUtcDate(addDaysToKey(weekStartKey, 6)), "MMM d")}
            </p>
          </div>
          <Button variant="outline" size="icon" className="rounded-xl" onClick={() => setWeek(addDaysToKey(weekStartKey, 7))} aria-label="Next sprint">
            <ChevronRight className="w-4 h-4" />
          </Button>
        </div>
        {data && data.open > 0 && weekStartKey <= current && (
          <Button variant="outline" size="sm" className="rounded-xl" disabled={carry.isPending} onClick={() => carry.mutate({ weekStartKey, toKey: addDaysToKey(weekStartKey, 7) })}>
            <CornerDownRight className="w-4 h-4 mr-1.5" /> Carry {data.open} unfinished → next sprint
          </Button>
        )}
      </div>

      {isLoading || !data ? (
        <Skeleton className="h-64 rounded-2xl" />
      ) : (
        <div className="grid lg:grid-cols-5 gap-4">
          <Card className="lg:col-span-2">
            <CardContent className="p-5">
              <div className="flex items-center gap-5">
                <ProgressRing pct={pct} />
                <div className="space-y-1 text-sm">
                  <p><b className="font-mono">{data.completed}</b> <span className="text-muted-foreground">of</span> <b className="font-mono">{data.committed}</b> <span className="text-muted-foreground">points done</span></p>
                  <p className="text-muted-foreground">{data.tasks.length} tasks · {data.open} open</p>
                  <p className="text-xs text-muted-foreground">Unestimated tasks count as 1 point.</p>
                </div>
              </div>
            </CardContent>
          </Card>
          <Card className="lg:col-span-3">
            <CardHeader className="pb-0">
              <CardTitle className="text-sm">Burndown</CardTitle>
            </CardHeader>
            <CardContent className="h-44 pt-2">
              {data.committed ? (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chart} margin={{ top: 6, right: 10, left: -26, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
                    <XAxis dataKey="day" tick={{ fontSize: 11 }} tickLine={false} axisLine={false} />
                    <YAxis tick={{ fontSize: 11 }} tickLine={false} axisLine={false} allowDecimals={false} />
                    <Tooltip contentStyle={{ borderRadius: 12, fontSize: 12 }} />
                    <Line type="linear" dataKey="ideal" name="Ideal" stroke="hsl(var(--muted-foreground))" strokeDasharray="5 5" dot={false} strokeWidth={1.5} />
                    <Line type="monotone" dataKey="remaining" name="Remaining" stroke="hsl(var(--primary))" strokeWidth={2.5} dot={{ r: 3 }} connectNulls={false} />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <p className="text-sm text-muted-foreground pt-8 text-center">Give tasks a due date this week to build your sprint.</p>
              )}
            </CardContent>
          </Card>

          <div className="lg:col-span-5 grid sm:grid-cols-2 lg:grid-cols-7 gap-3">
            {days.map((d) => {
              const items = data.tasks.filter((t) => dueKeyOf(t.dueDate) === d);
              const isToday = d === today;
              return (
                <div key={d} className={cn("rounded-2xl border p-2.5 min-h-[140px] bg-card/60", isToday && "border-primary/50 ring-1 ring-primary/20")}>
                  <p className={cn("text-xs font-semibold px-1 mb-1", isToday ? "text-primary" : "text-muted-foreground")}>
                    {format(dateKeyToUtcDate(d), "EEE d")}
                  </p>
                  <div className="space-y-0.5">
                    {items.map((t) => (
                      <TaskRow key={t.id} task={t} onOpen={onOpen} showStar={false} />
                    ))}
                  </div>
                  <QuickAdd size="sm" className="mt-1.5" placeholder="Add" defaults={{ dueKey: d }} />
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

function ProgressRing({ pct }: { pct: number }) {
  const R = 38;
  const C = 2 * Math.PI * R;
  return (
    <div className="relative w-24 h-24 shrink-0">
      <svg viewBox="0 0 96 96" className="w-full h-full -rotate-90">
        <circle cx="48" cy="48" r={R} className="stroke-muted" strokeWidth="9" fill="none" />
        <motion.circle
          cx="48" cy="48" r={R} fill="none" strokeWidth="9" strokeLinecap="round" stroke="hsl(var(--primary))"
          strokeDasharray={C}
          initial={{ strokeDashoffset: C }}
          animate={{ strokeDashoffset: C * (1 - pct / 100) }}
          transition={{ duration: 1, ease: [0.16, 1, 0.3, 1] }}
        />
      </svg>
      <span className="absolute inset-0 flex items-center justify-center text-xl font-bold font-mono">{pct}%</span>
    </div>
  );
}

/* ---------------- List ---------------- */

function ListView({ tasks, onOpen }: { tasks: TaskItem[]; onOpen: (t: TaskItem) => void }) {
  const today = localDateKey();
  const week = addDaysToKey(today, 7);
  const groups = [
    { id: "overdue", title: "Overdue", tone: "text-rose-600", items: tasks.filter((t) => t.status !== "DONE" && dueKeyOf(t.dueDate) && dueKeyOf(t.dueDate)! < today) },
    { id: "today", title: "Today", tone: "text-emerald-600", items: tasks.filter((t) => t.status !== "DONE" && dueKeyOf(t.dueDate) === today) },
    { id: "week", title: "Next 7 days", tone: "text-sky-600", items: tasks.filter((t) => t.status !== "DONE" && dueKeyOf(t.dueDate) && dueKeyOf(t.dueDate)! > today && dueKeyOf(t.dueDate)! <= week) },
    { id: "later", title: "Later", tone: "text-muted-foreground", items: tasks.filter((t) => t.status !== "DONE" && dueKeyOf(t.dueDate) && dueKeyOf(t.dueDate)! > week) },
    { id: "someday", title: "No date", tone: "text-muted-foreground", items: tasks.filter((t) => t.status !== "DONE" && !t.dueDate) },
    { id: "done", title: "Recently done", tone: "text-muted-foreground", items: tasks.filter((t) => t.status === "DONE") },
  ].filter((g) => g.items.length);

  if (!groups.length) {
    return (
      <Card>
        <CardContent className="py-16 text-center">
          <ListTodo className="w-10 h-10 mx-auto text-muted-foreground/40 mb-3" />
          <p className="font-semibold">A clear runway</p>
          <p className="text-sm text-muted-foreground">Add your first task above — natural language works.</p>
        </CardContent>
      </Card>
    );
  }
  return (
    <div className="grid lg:grid-cols-2 gap-4">
      {groups.map((g) => (
        <Card key={g.id}>
          <CardHeader className="pb-1">
            <CardTitle className={cn("text-sm flex items-center gap-2", g.tone)}>
              {g.title} <span className="text-xs font-mono text-muted-foreground">{g.items.length}</span>
              {g.id === "overdue" && <ArrowRight className="w-3 h-3" />}
            </CardTitle>
          </CardHeader>
          <CardContent className="px-2 pb-2">
            <AnimatePresence initial={false}>
              {g.items.map((t) => (
                <TaskRow key={t.id} task={t} onOpen={onOpen} />
              ))}
            </AnimatePresence>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

export default function TasksPage() {
  return (
    <Suspense>
      <TasksInner />
    </Suspense>
  );
}
