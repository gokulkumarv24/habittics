import { format } from "date-fns";
import { addDaysToKey, dateKeyToUtcDate, type DateKey } from "@/lib/dates";

export const PRIORITIES = [
  { value: 0, label: "None", color: "text-muted-foreground", dot: "bg-muted-foreground/40" },
  { value: 1, label: "Low", color: "text-sky-500", dot: "bg-sky-500" },
  { value: 2, label: "Medium", color: "text-amber-500", dot: "bg-amber-500" },
  { value: 3, label: "High", color: "text-rose-500", dot: "bg-rose-500" },
] as const;

export const STATUSES = [
  { id: "TODO", label: "To do", accent: "from-slate-400 to-slate-300" },
  { id: "DOING", label: "In progress", accent: "from-sky-500 to-cyan-400" },
  { id: "DONE", label: "Done", accent: "from-emerald-500 to-lime-400" },
] as const;

export type TaskStatus = (typeof STATUSES)[number]["id"];

export const QUADRANTS = [
  { id: "do", title: "Do first", hint: "Urgent & important", urgent: true, important: true, tone: "rose" },
  { id: "schedule", title: "Schedule", hint: "Important, not urgent", urgent: false, important: true, tone: "emerald" },
  { id: "delegate", title: "Delegate / batch", hint: "Urgent, not important", urgent: true, important: false, tone: "amber" },
  { id: "drop", title: "Drop", hint: "Neither", urgent: false, important: false, tone: "slate" },
] as const;

export function dueKeyOf(d: Date | string | null | undefined): DateKey | null {
  if (!d) return null;
  return new Date(d).toISOString().slice(0, 10);
}

export function dueLabel(key: DateKey | null, todayKey: DateKey): { text: string; tone: "overdue" | "today" | "soon" | "later" } | null {
  if (!key) return null;
  if (key < todayKey) return { text: `Overdue · ${format(dateKeyToUtcDate(key), "MMM d")}`, tone: "overdue" };
  if (key === todayKey) return { text: "Today", tone: "today" };
  if (key === addDaysToKey(todayKey, 1)) return { text: "Tomorrow", tone: "soon" };
  if (key <= addDaysToKey(todayKey, 6)) return { text: format(dateKeyToUtcDate(key), "EEEE"), tone: "soon" };
  return { text: format(dateKeyToUtcDate(key), "MMM d"), tone: "later" };
}

export const DUE_TONE = {
  overdue: "text-rose-600 bg-rose-500/10 dark:text-rose-400",
  today: "text-emerald-700 bg-emerald-500/10 dark:text-emerald-400",
  soon: "text-sky-700 bg-sky-500/10 dark:text-sky-400",
  later: "text-muted-foreground bg-muted",
} as const;
