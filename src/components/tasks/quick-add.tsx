"use client";

import { useMemo, useRef, useState } from "react";
import { CalendarDays, Flag, Hash, Target, Plus, Zap, Star, Loader2, Repeat } from "lucide-react";
import { ruleLabel } from "@/lib/recurrence";
import { cn } from "@/lib/utils";
import { localDateKey } from "@/lib/dates";
import { parseQuickAdd } from "@/lib/quick-add";
import { dueLabel, DUE_TONE, PRIORITIES, type TaskStatus } from "@/lib/task-ui";
import { useTaskActions } from "@/hooks/use-task-actions";

export const QUICK_ADD_EVENT = "habitflow:quick-add";
export const openQuickAdd = () => window.dispatchEvent(new Event(QUICK_ADD_EVENT));

/** Natural-language task input with a live preview of what was understood. */
export function QuickAdd({
  defaults,
  placeholder = "Add a task… try “Call mom tomorrow !high #family”",
  autoFocus,
  onCreated,
  className,
  size = "md",
  floatingPreview = false,
}: {
  defaults?: { goalId?: string; dueKey?: string; status?: TaskStatus; topKey?: string };
  placeholder?: string;
  autoFocus?: boolean;
  onCreated?: () => void;
  className?: string;
  size?: "sm" | "md";
  /** Show the parsed-token chips in a floating popover (for the header). */
  floatingPreview?: boolean;
}) {
  const [text, setText] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const { quickAdd, creating, goals } = useTaskActions();
  const todayKey = localDateKey();
  const parsed = useMemo(() => (text.trim() ? parseQuickAdd(text, todayKey) : null), [text, todayKey]);
  const goal = parsed?.goalQuery
    ? goals.find((g) => g.title.toLowerCase().startsWith(parsed.goalQuery!.toLowerCase())) ??
      goals.find((g) => g.title.toLowerCase().includes(parsed.goalQuery!.toLowerCase()))
    : undefined;
  const due = dueLabel(parsed?.dueKey ?? defaults?.dueKey ?? null, todayKey);

  const submit = async () => {
    if (!parsed?.title || creating) return;
    const t = await quickAdd(text, defaults);
    if (t) {
      setText("");
      onCreated?.();
      inputRef.current?.focus();
    }
  };

  return (
    <div className={cn("w-full", floatingPreview && "relative", className)}>
      <div
        className={cn(
          "flex items-center gap-2 rounded-xl border bg-background/70 focus-within:ring-2 focus-within:ring-primary/30 focus-within:border-primary/40 transition-all",
          size === "sm" ? "px-2.5 h-9" : "px-3 h-11"
        )}
      >
        <Plus className="w-4 h-4 text-muted-foreground shrink-0" />
        <input
          ref={inputRef}
          value={text}
          autoFocus={autoFocus}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void submit();
            } else if (e.key === "Escape") setText("");
          }}
          placeholder={placeholder}
          className="flex-1 min-w-0 bg-transparent outline-none text-sm placeholder:text-muted-foreground/70"
          aria-label="Quick add task"
          enterKeyHint="done"
        />
        {creating ? (
          <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
        ) : (
          text.trim() && (
            <button type="button" onClick={submit} className="text-xs font-semibold text-primary px-2 py-1 rounded-lg hover:bg-primary/10">
              Add
            </button>
          )
        )}
      </div>
      {parsed && (parsed.dueKey || parsed.priority || parsed.tags.length || parsed.goalQuery || parsed.points || parsed.recurrence || parsed.urgent || parsed.important || defaults?.goalId || defaults?.topKey) ? (
        <div
          className={cn(
            "flex flex-wrap gap-1.5 animate-fade-in",
            floatingPreview ? "absolute z-50 top-full left-0 right-0 mt-1.5 p-2 rounded-xl border bg-card shadow-float" : "mt-1.5 px-1"
          )}
        >
          {due && (
            <Chip className={DUE_TONE[due.tone]}>
              <CalendarDays className="w-3 h-3" /> {due.text}
            </Chip>
          )}
          {parsed.recurrence && (
            <Chip className="text-cyan-700 bg-cyan-500/10 dark:text-cyan-400">
              <Repeat className="w-3 h-3" /> {ruleLabel(parsed.recurrence)}
            </Chip>
          )}
          {parsed.priority > 0 && (
            <Chip className={PRIORITIES[parsed.priority].color}>
              <Flag className="w-3 h-3" fill="currentColor" /> {PRIORITIES[parsed.priority].label}
            </Chip>
          )}
          {parsed.urgent && <Chip className="text-rose-600 bg-rose-500/10"><Zap className="w-3 h-3" /> Urgent</Chip>}
          {(parsed.important || parsed.priority === 3) && <Chip className="text-violet-600 bg-violet-500/10"><Star className="w-3 h-3" /> Important</Chip>}
          {parsed.tags.map((t) => (
            <Chip key={t}><Hash className="w-3 h-3" />{t}</Chip>
          ))}
          {parsed.goalQuery && (
            <Chip className={goal ? "text-amber-700 bg-amber-500/10 dark:text-amber-400" : "text-muted-foreground line-through"}>
              <Target className="w-3 h-3" /> {goal?.title ?? parsed.goalQuery}
            </Chip>
          )}
          {parsed.points != null && <Chip>~{parsed.points} pts</Chip>}
        </div>
      ) : null}
    </div>
  );
}

function Chip({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-muted", className)}>
      {children}
    </span>
  );
}

export const QUICK_ADD_HELP = [
  ["tomorrow, fri, in 3 days, 24/12", "due date"],
  ["!high  !2  p1", "priority"],
  ["!!  or  !urgent", "urgent"],
  ["*  or  !important", "important"],
  ["#tag", "tag"],
  ["@goal name", "link to a goal"],
  ["~3", "effort points"],
  ["every mon, daily, monthly", "repeat"],
] as const;
