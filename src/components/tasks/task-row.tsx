"use client";

import { motion } from "framer-motion";
import { Check, Flag, Star, Target, Timer, Hash, Repeat, ListChecks } from "lucide-react";
import { ruleLabel } from "@/lib/recurrence";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { localDateKey } from "@/lib/dates";
import { dueKeyOf, dueLabel, DUE_TONE, PRIORITIES } from "@/lib/task-ui";
import { useTaskActions, type TaskItem } from "@/hooks/use-task-actions";

export function TaskCheckbox({ done, onClick, label }: { done: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      onPointerDown={(e) => e.stopPropagation()}
      aria-label={label}
      aria-pressed={done}
      className={cn(
        "relative w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-all",
        done ? "bg-primary border-primary text-primary-foreground scale-100" : "border-muted-foreground/40 hover:border-primary hover:bg-primary/10"
      )}
    >
      {done && (
        <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", stiffness: 600, damping: 20 }}>
          <Check className="w-3 h-3" strokeWidth={3} />
        </motion.span>
      )}
    </button>
  );
}

export function TaskMeta({ task, showGoal = true }: { task: TaskItem; showGoal?: boolean }) {
  const todayKey = localDateKey();
  const due = task.status !== "DONE" ? dueLabel(dueKeyOf(task.dueDate), todayKey) : null;
  const checklist = Array.isArray(task.checklist) ? (task.checklist as { done: boolean }[]) : [];
  const repeat = ruleLabel(task.recurrence);
  const hasAny = due || repeat || checklist.length || task.priority > 0 || (showGoal && task.goal) || task.tags.length || task.points != null || task.spentMinutes > 0;
  if (!hasAny) return null;
  return (
    <div className="flex flex-wrap items-center gap-1 mt-1">
      {due && <span className={cn("text-[10px] font-medium px-1.5 py-0.5 rounded-md", DUE_TONE[due.tone])}>{due.text}</span>}
      {repeat && (
        <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-cyan-600 dark:text-cyan-400" title={repeat}>
          <Repeat className="w-2.5 h-2.5" /> {repeat}
        </span>
      )}
      {checklist.length > 0 && (
        <span className={cn("inline-flex items-center gap-0.5 text-[10px] font-medium", checklist.every((c) => c.done) ? "text-emerald-600" : "text-muted-foreground")}>
          <ListChecks className="w-2.5 h-2.5" /> {checklist.filter((c) => c.done).length}/{checklist.length}
        </span>
      )}
      {task.priority > 0 && (
        <span className={cn("inline-flex items-center gap-0.5 text-[10px] font-medium", PRIORITIES[task.priority].color)}>
          <Flag className="w-2.5 h-2.5" fill="currentColor" /> {PRIORITIES[task.priority].label}
        </span>
      )}
      {showGoal && task.goal && (
        <Link
          href={`/goals/${task.goal.id}`}
          onClick={(e) => e.stopPropagation()}
          className="inline-flex items-center gap-0.5 text-[10px] font-medium px-1.5 py-0.5 rounded-md hover:underline"
          style={{ color: task.goal.color, backgroundColor: `${task.goal.color}18` }}
        >
          <Target className="w-2.5 h-2.5" /> {task.goal.title}
        </Link>
      )}
      {task.tags.map((t) => (
        <span key={t} className="inline-flex items-center text-[10px] text-muted-foreground">
          <Hash className="w-2.5 h-2.5" />{t}
        </span>
      ))}
      {task.points != null && <span className="text-[10px] font-mono text-muted-foreground px-1 rounded bg-muted">{task.points}pt</span>}
      {task.spentMinutes > 0 && (
        <span className="inline-flex items-center gap-0.5 text-[10px] text-sky-600 dark:text-sky-400">
          <Timer className="w-2.5 h-2.5" /> {task.spentMinutes}m
        </span>
      )}
    </div>
  );
}

/** Compact list row: checkbox, title, meta, Top-3 star. */
export function TaskRow({ task, onOpen, showStar = true }: { task: TaskItem; onOpen?: (t: TaskItem) => void; showStar?: boolean }) {
  const { toggleDone, setTop } = useTaskActions();
  const done = task.status === "DONE";
  const isTop = !!task.topDate && dueKeyOf(task.topDate) === localDateKey();
  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, x: -20 }}
      className={cn(
        "group flex items-start gap-3 px-3 py-2.5 rounded-xl hover:bg-muted/50 transition-colors cursor-pointer",
        done && "opacity-60"
      )}
      onClick={() => onOpen?.(task)}
    >
      <div className="pt-0.5">
        <TaskCheckbox done={done} onClick={() => toggleDone(task)} label={done ? `Reopen ${task.title}` : `Complete ${task.title}`} />
      </div>
      <div className="flex-1 min-w-0">
        <p className={cn("text-sm font-medium leading-snug", done && "line-through text-muted-foreground")}>
          {task.status === "DOING" && <span className="inline-block w-1.5 h-1.5 rounded-full bg-sky-500 mr-1.5 align-middle animate-pulse" />}
          {task.title}
        </p>
        <TaskMeta task={task} />
      </div>
      {showStar && !done && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            void setTop(task, !isTop);
          }}
          aria-label={isTop ? "Remove from today's Top 3" : "Add to today's Top 3"}
          title={isTop ? "In today's Top 3" : "Add to today's Top 3"}
          className={cn(
            "p-1 rounded-lg transition-all",
            isTop ? "text-amber-500" : "text-muted-foreground/30 opacity-100 lg:opacity-0 group-hover:opacity-100 hover:text-amber-500"
          )}
        >
          <Star className="w-4 h-4" fill={isTop ? "currentColor" : "none"} />
        </button>
      )}
    </motion.div>
  );
}
