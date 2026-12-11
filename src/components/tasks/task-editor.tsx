"use client";

import { useEffect, useState } from "react";
import { Trash2, Timer, Zap, Star, Repeat, ListChecks, Plus, X, CalendarClock } from "lucide-react";
import { format } from "date-fns";
import { dateKeyToUtcDate, dayOfWeekOfKey, localDateKey } from "@/lib/dates";
import { ruleLabel } from "@/lib/recurrence";
import Link from "next/link";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { Sheet } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { dueKeyOf, PRIORITIES, STATUSES, type TaskStatus } from "@/lib/task-ui";
import { useTaskActions, type TaskItem } from "@/hooks/use-task-actions";

const field = "w-full h-10 px-3 rounded-xl border bg-background text-sm";
type CheckItem = { id: string; text: string; done: boolean };
const newId = () => Math.random().toString(36).slice(2, 10);

function addMinutes(hhmm: string, mins: number) {
  const [h, m] = hhmm.split(":").map(Number);
  const t = Math.min(23 * 60 + 59, h * 60 + m + mins);
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}

/** Repeat options anchored on the task's due date (or today). */
function repeatOptions(anchorKey: string, current: string | null) {
  const dow = dayOfWeekOfKey(anchorKey);
  const dom = Number(anchorKey.slice(8, 10));
  const rules = ["daily", "weekdays", `weekly:${dow}`, "every:2", `monthly:${dom}`];
  if (current && !rules.includes(current)) rules.push(current);
  return rules.map((r) => ({ value: r, label: ruleLabel(r) ?? r }));
}

export function TaskEditor({ task, onClose }: { task: TaskItem | null; onClose: () => void }) {
  const utils = trpc.useUtils();
  const update = trpc.task.update.useMutation();
  const addPlanItem = trpc.dayPlan.addItem.useMutation();
  const [checklist, setChecklist] = useState<CheckItem[]>([]);
  const [newItem, setNewItem] = useState("");
  const [block, setBlock] = useState({ date: "", start: "09:00", minutes: 60 });
  const { moveTask, remove, goals } = useTaskActions();
  const [f, setF] = useState({
    title: "",
    notes: "",
    priority: 0,
    urgent: false,
    important: false,
    dueKey: "",
    points: "",
    tags: "",
    goalId: "",
    recurrence: "",
  });

  useEffect(() => {
    if (!task) return;
    setF({
      title: task.title,
      notes: task.notes ?? "",
      priority: task.priority,
      urgent: task.urgent,
      important: task.important,
      dueKey: dueKeyOf(task.dueDate) ?? "",
      points: task.points?.toString() ?? "",
      tags: task.tags.join(" "),
      goalId: task.goalId ?? "",
      recurrence: task.recurrence ?? "",
    });
    setChecklist(Array.isArray(task.checklist) ? (task.checklist as CheckItem[]) : []);
    setNewItem("");
    setBlock({ date: dueKeyOf(task.dueDate) ?? localDateKey(), start: "09:00", minutes: 60 });
  }, [task]);

  if (!task) return null;

  /** Checklist edits save immediately — ticking a box shouldn't need "Save". */
  const saveChecklist = (next: CheckItem[]) => {
    setChecklist(next);
    update.mutate(
      { id: task.id, checklist: next },
      { onSuccess: () => void utils.task.invalidate(), onError: (e) => toast.error("Couldn't save checklist", { description: e.message }) }
    );
  };

  const timeBlock = async () => {
    try {
      await addPlanItem.mutateAsync({
        date: block.date,
        title: task.title,
        startTime: block.start,
        endTime: addMinutes(block.start, block.minutes),
        priority: Math.min(2, Math.max(0, f.priority - 1)),
        color: task.goal?.color ?? "#6366f1",
      });
      void utils.dayPlan.invalidate();
      toast.success(`Blocked ${block.minutes} min on ${format(dateKeyToUtcDate(block.date), "EEE, MMM d")} at ${block.start}`, {
        action: { label: "Open planner", onClick: () => (window.location.href = "/planner") },
      });
    } catch (e) {
      toast.error("Couldn't add to planner", { description: (e as Error).message });
    }
  };

  const save = async () => {
    try {
      await update.mutateAsync({
        id: task.id,
        title: f.title.trim() || task.title,
        notes: f.notes || null,
        priority: f.priority,
        urgent: f.urgent,
        important: f.important,
        dueKey: f.dueKey || null,
        points: f.points ? Math.max(0, Math.min(100, parseInt(f.points) || 0)) : null,
        tags: f.tags.split(/[\s,]+/).map((t) => t.replace(/^#/, "").toLowerCase()).filter(Boolean).slice(0, 10),
        goalId: f.goalId || null,
        recurrence: f.recurrence || null,
        checklist,
      });
      void utils.task.invalidate();
      void utils.goal.invalidate();
      onClose();
    } catch (e) {
      toast.error("Couldn't save", { description: (e as Error).message });
    }
  };

  return (
    <Sheet open={!!task} onOpenChange={(o) => !o && onClose()} title="Task details">
      <div className="space-y-4">
        <Input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} className="h-11 rounded-xl text-base font-medium" maxLength={200} />

        <div className="flex gap-1.5 p-1 rounded-xl bg-muted/60">
          {STATUSES.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => void moveTask(task, { status: s.id as TaskStatus })}
              className={cn(
                "flex-1 text-xs font-medium py-2 rounded-lg transition-all",
                task.status === s.id ? "bg-card shadow-sm text-foreground" : "text-muted-foreground hover:text-foreground"
              )}
            >
              {s.label}
            </button>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1">
            <span className="text-xs text-muted-foreground">Due</span>
            <input type="date" value={f.dueKey} onChange={(e) => setF({ ...f, dueKey: e.target.value })} className={field} />
          </label>
          <label className="space-y-1">
            <span className="text-xs text-muted-foreground">Effort (points)</span>
            <input type="number" min={0} max={100} value={f.points} onChange={(e) => setF({ ...f, points: e.target.value })} className={field} placeholder="—" />
          </label>
        </div>

        <div>
          <span className="text-xs text-muted-foreground">Priority</span>
          <div className="flex gap-1.5 mt-1">
            {PRIORITIES.map((p) => (
              <button
                key={p.value}
                type="button"
                onClick={() => setF({ ...f, priority: p.value })}
                className={cn("flex-1 text-xs py-2 rounded-lg border flex items-center justify-center gap-1.5", f.priority === p.value ? "border-primary bg-primary/5" : "hover:bg-muted")}
              >
                <span className={cn("w-2 h-2 rounded-full", p.dot)} /> {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex gap-2">
          <button type="button" onClick={() => setF({ ...f, urgent: !f.urgent })} className={cn("flex-1 text-xs py-2 rounded-lg border flex items-center justify-center gap-1.5", f.urgent ? "border-rose-400 bg-rose-500/10 text-rose-600" : "hover:bg-muted")}>
            <Zap className="w-3.5 h-3.5" /> Urgent
          </button>
          <button type="button" onClick={() => setF({ ...f, important: !f.important })} className={cn("flex-1 text-xs py-2 rounded-lg border flex items-center justify-center gap-1.5", f.important ? "border-violet-400 bg-violet-500/10 text-violet-600" : "hover:bg-muted")}>
            <Star className="w-3.5 h-3.5" /> Important
          </button>
        </div>

        <label className="block space-y-1">
          <span className="text-xs text-muted-foreground flex items-center gap-1"><Repeat className="w-3 h-3" /> Repeat</span>
          <select value={f.recurrence} onChange={(e) => setF({ ...f, recurrence: e.target.value })} className={field}>
            <option value="">Doesn&apos;t repeat</option>
            {repeatOptions(f.dueKey || localDateKey(), task.recurrence).map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
          {f.recurrence && <span className="text-[11px] text-muted-foreground">Completing it schedules the next one automatically.</span>}
        </label>

        <div className="space-y-1.5">
          <span className="text-xs text-muted-foreground flex items-center gap-1">
            <ListChecks className="w-3 h-3" /> Checklist {checklist.length > 0 && `· ${checklist.filter((c) => c.done).length}/${checklist.length}`}
          </span>
          {checklist.length > 0 && (
            <div className="h-1 rounded-full bg-muted overflow-hidden">
              <div className="h-full bg-primary transition-all duration-500" style={{ width: `${(checklist.filter((c) => c.done).length / checklist.length) * 100}%` }} />
            </div>
          )}
          <div className="space-y-1">
            {checklist.map((c) => (
              <div key={c.id} className="group flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={c.done}
                  onChange={() => saveChecklist(checklist.map((x) => (x.id === c.id ? { ...x, done: !x.done } : x)))}
                  className="w-4 h-4 accent-[hsl(var(--primary))]"
                  aria-label={c.text}
                />
                <span className={cn("flex-1", c.done && "line-through text-muted-foreground")}>{c.text}</span>
                <button type="button" onClick={() => saveChecklist(checklist.filter((x) => x.id !== c.id))} className="opacity-60 sm:opacity-0 group-hover:opacity-100 p-0.5 text-muted-foreground hover:text-destructive" aria-label={`Remove ${c.text}`}>
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
          <div className="flex gap-2">
            <input
              value={newItem}
              onChange={(e) => setNewItem(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && newItem.trim() && checklist.length < 50) {
                  e.preventDefault();
                  saveChecklist([...checklist, { id: newId(), text: newItem.trim().slice(0, 300), done: false }]);
                  setNewItem("");
                }
              }}
              placeholder="Add a step… (Enter)"
              className="flex-1 h-9 px-3 rounded-lg border bg-background text-sm"
            />
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-9 w-9 rounded-lg"
              disabled={!newItem.trim()}
              onClick={() => {
                saveChecklist([...checklist, { id: newId(), text: newItem.trim().slice(0, 300), done: false }]);
                setNewItem("");
              }}
              aria-label="Add step"
            >
              <Plus className="w-4 h-4" />
            </Button>
          </div>
        </div>

        <div className="rounded-xl border border-dashed p-3 space-y-2">
          <span className="text-xs font-medium flex items-center gap-1"><CalendarClock className="w-3.5 h-3.5 text-primary" /> Block time on your planner</span>
          <div className="grid grid-cols-3 gap-2">
            <input type="date" value={block.date} onChange={(e) => setBlock({ ...block, date: e.target.value })} className={cn(field, "px-2 text-xs")} aria-label="Day" />
            <input type="time" value={block.start} onChange={(e) => setBlock({ ...block, start: e.target.value })} className={cn(field, "px-2 text-xs")} aria-label="Start time" />
            <select value={block.minutes} onChange={(e) => setBlock({ ...block, minutes: Number(e.target.value) })} className={cn(field, "px-2 text-xs")} aria-label="Duration">
              {[15, 30, 45, 60, 90, 120, 180].map((m) => <option key={m} value={m}>{m < 60 ? `${m} min` : `${m / 60} h`}</option>)}
            </select>
          </div>
          <Button type="button" variant="outline" size="sm" className="w-full rounded-lg" disabled={!block.date || !block.start || addPlanItem.isPending} onClick={timeBlock}>
            {addPlanItem.isPending ? "Adding…" : "Add to planner"}
          </Button>
        </div>

        <label className="block space-y-1">
          <span className="text-xs text-muted-foreground">Goal</span>
          <select value={f.goalId} onChange={(e) => setF({ ...f, goalId: e.target.value })} className={field}>
            <option value="">No goal</option>
            {goals.filter((g) => g.status !== "COMPLETED" || g.id === f.goalId).map((g) => (
              <option key={g.id} value={g.id}>{g.title}</option>
            ))}
          </select>
        </label>

        <label className="block space-y-1">
          <span className="text-xs text-muted-foreground">Tags</span>
          <input value={f.tags} onChange={(e) => setF({ ...f, tags: e.target.value })} className={field} placeholder="work deep-work" />
        </label>

        <label className="block space-y-1">
          <span className="text-xs text-muted-foreground">Notes</span>
          <textarea value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} rows={3} maxLength={5000} className="w-full px-3 py-2 rounded-xl border bg-background text-sm resize-y" placeholder="Details, links, next step…" />
        </label>

        {task.spentMinutes > 0 && <p className="text-xs text-muted-foreground flex items-center gap-1"><Timer className="w-3 h-3" /> {task.spentMinutes} focused minutes so far</p>}

        <div className="flex items-center gap-2 pt-1">
          <Button onClick={save} disabled={update.isPending} className="rounded-xl flex-1">{update.isPending ? "Saving…" : "Save"}</Button>
          <Link href={`/focus?task=${task.id}`} onClick={onClose}>
            <Button variant="outline" className="rounded-xl" title="Focus on this task"><Timer className="w-4 h-4" /></Button>
          </Link>
          <Button
            variant="outline"
            className="rounded-xl hover:bg-destructive/10 hover:text-destructive"
            onClick={() => {
              remove(task);
              onClose();
            }}
            aria-label="Delete task"
          >
            <Trash2 className="w-4 h-4" />
          </Button>
        </div>
      </div>
    </Sheet>
  );
}
