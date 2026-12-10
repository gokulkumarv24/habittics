"use client";

/**
 * Offline outbox for habit logs. Each entry is the *desired final state* for a
 * habit/day (setLog is idempotent), so replaying is always safe and later taps
 * on the same habit/day simply overwrite earlier ones.
 */
export type QueuedLog = {
  habitId: string;
  dateKey: string;
  todayKey: string;
  status: "done" | "skipped" | "slipped" | "none";
  value?: number;
  queuedAt: number;
};

const KEY = "habitflow:outbox:v1";
const EVENT = "habitflow:outbox-changed";

function read(): QueuedLog[] {
  if (typeof localStorage === "undefined") return [];
  try {
    return JSON.parse(localStorage.getItem(KEY) || "[]");
  } catch {
    return [];
  }
}

function write(items: QueuedLog[]) {
  localStorage.setItem(KEY, JSON.stringify(items));
  window.dispatchEvent(new CustomEvent(EVENT, { detail: items.length }));
}

export function enqueueLog(item: Omit<QueuedLog, "queuedAt">) {
  const items = read().filter((i) => !(i.habitId === item.habitId && i.dateKey === item.dateKey));
  items.push({ ...item, queuedAt: Date.now() });
  write(items);
}

export function pendingLogs(): QueuedLog[] {
  return read();
}

export function removeLog(item: QueuedLog) {
  write(read().filter((i) => !(i.habitId === item.habitId && i.dateKey === item.dateKey && i.queuedAt === item.queuedAt)));
}

export function onOutboxChange(cb: (count: number) => void) {
  const handler = (e: Event) => cb((e as CustomEvent<number>).detail);
  window.addEventListener(EVENT, handler);
  return () => window.removeEventListener(EVENT, handler);
}

/** True when an error looks like "no network" rather than a server rejection. */
export function isNetworkError(err: unknown): boolean {
  if (typeof navigator !== "undefined" && !navigator.onLine) return true;
  const msg = (err as { message?: string })?.message ?? "";
  return /Failed to fetch|NetworkError|Load failed|network/i.test(msg);
}
