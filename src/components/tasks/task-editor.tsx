"use client";

import { useEffect, useState } from "react";
import { Trash2, Timer, Zap, Star } from "lucide-react";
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

export function TaskEditor({ task, onClose }: { task: TaskItem | null; onClose: () => void }) {
  const utils = trpc.useUtils();
  const update = trpc.task.update.useMutation();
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
    });
  }, [task]);

  if (!task) return null;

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
