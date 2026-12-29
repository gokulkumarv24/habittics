import { toMinutes } from "@/lib/plan-parse";
import { dayOfWeekOfKey, type DateKey } from "@/lib/dates";

/**
 * Which notifications a day holds, and when. Pure rules: no database, no clock.
 *
 * Two sorts. Reminders are times the user set (a habit, a planned block): they
 * always arrive. Extras are our own idea (morning, evening, come back…): never
 * more than MAX_EXTRAS a day, the most useful first.
 */
export interface NotifyPrefs {
  habits: boolean;
  planner: boolean;
  focus: boolean;
  morning: boolean;
  evening: boolean;
  comeback: boolean;
  goals: boolean;
  review: boolean;
  island: boolean;
  partner: boolean;
  /** Minutes before a planned time */
  lead: number;
  /** A second message at the very minute it starts */
  atStart: boolean;
  eveningTime: string;
  /** Messages from other people wait in the bell during these hours */
  quietFrom: string;
  quietTo: string;
}
export type NotifyKind = Exclude<keyof NotifyPrefs, "lead" | "atStart" | "eveningTime" | "quietFrom" | "quietTo">;

export const DEFAULT_PREFS: NotifyPrefs = {
  habits: true, planner: true, focus: true, morning: true, evening: true, comeback: true, goals: true, review: true, island: true, partner: true,
  lead: 10, atStart: true, eveningTime: "20:30", quietFrom: "22:00", quietTo: "07:00",
};
export const LEADS = [0, 5, 10, 15, 30, 60];
export const MAX_EXTRAS = 3;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Saved choices over the defaults; anything odd falls back. */
export function readPrefs(saved: unknown): NotifyPrefs {
  const out = { ...DEFAULT_PREFS };
  if (!saved || typeof saved !== "object") return out;
  const s = saved as Record<string, unknown>;
  for (const k of Object.keys(DEFAULT_PREFS) as (keyof NotifyPrefs)[]) {
    const v = s[k];
    if (typeof v !== typeof DEFAULT_PREFS[k]) continue;
    if (k === "lead" ? !LEADS.includes(v as number) : typeof v === "string" && !TIME.test(v)) continue;
    (out as Record<string, unknown>)[k] = v;
  }
  return out;
}

export function isQuiet(p: Pick<NotifyPrefs, "quietFrom" | "quietTo">, now: number): boolean {
  const from = toMinutes(p.quietFrom), to = toMinutes(p.quietTo);
  return from <= to ? now >= from && now < to : now >= from || now < to;
}

export interface Message {
  title: string;
  body: string;
  url: string;
  tag: string;
  habitId?: string;
  dateKey?: DateKey;
  badgeCount?: number;
}
export interface Due {
  /** Sent once per key. Holds day and time, so moving something arms it again */
  key: string;
  kind: NotifyKind;
  /** Minutes after local midnight: from when, and until when it still helps */
  at: number;
  until: number;
  extra: boolean;
  text: (now: number) => Message;
}

export interface DayFacts {
  userId: string;
  todayKey: DateKey;
  prefs: NotifyPrefs;
  morningTime: string;
  onVacation: boolean;
  habits: { id: string; title: string; quit: boolean; amount: string | null; reminderTime: string | null; plannedTime: string | null; /** due today and not done or rested */ open: boolean; streakDays: number }[];
  blocks: { id: string; title: string; startTime: string | null; endTime: string | null; completed: boolean }[];
  tasksDue: number;
  goals: { id: string; title: string; daysLeft: number; percent: number | null }[];
  /** Whole days since anything was done */
  silentDays: number;
  reviewed: boolean;
  usesIsland: boolean;
}

const COME_BACK_ON = [2, 5, 14, 30];
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const listOf = (titles: string[]) => titles.slice(0, 3).join(", ") + (titles.length > 3 ? "…" : "");
const quote = (t: string) => `\u201c${t}\u201d`;
/** "in 10 min (09:00)", "now", or "at 09:00" once it has begun */
const when = (start: number, time: string, now: number) => (now < start ? `in ${start - now} min (${time})` : now === start ? "now" : `at ${time}`);

export function dueToday(f: DayFacts): Due[] {
  const { prefs: p, todayKey, userId } = f, out: Due[] = [];
  const twice = p.atStart && p.lead > 0; // once before, once at the start
  const open = f.habits.filter((h) => h.open && !h.quit);

  // ---- Reminders the user set ----
  if (p.habits) {
    const at = new Map<number, { h: DayFacts["habits"][number]; start: number; time: string; last: number }[]>();
    const add = (h: DayFacts["habits"][number], minute: number, start: number, time: string, last = Math.max(minute, start) + 45) => at.set(minute, [...(at.get(minute) ?? []), { h, start, time, last }]);
    for (const h of f.habits) {
      if (h.quit ? f.onVacation : !h.open) continue;
      const planned = h.quit || !h.plannedTime ? null : toMinutes(h.plannedTime), first = planned === null ? null : Math.max(0, planned - p.lead);
      if (planned !== null) {
        add(h, first!, planned, h.plannedTime!, twice ? planned - 1 : undefined);
        if (twice) add(h, planned, planned, h.plannedTime!);
      }
      if (!h.reminderTime) continue;
      const own = toMinutes(h.reminderTime);
      // Its own reminder time too, unless that says the same thing twice
      if (first === null || (Math.abs(own - first) > 30 && !(twice && Math.abs(own - planned!) <= 30))) add(h, own, own, h.reminderTime);
    }
    for (const [minute, list] of at) {
      const quits = list.filter((x) => x.h.quit), builds = list.filter((x) => !x.h.quit);
      for (const { h, time } of quits)
        out.push({ key: `habit:${h.id}:${todayKey}:${time}`, kind: "habits", at: minute, until: minute + 60, extra: false, text: () => ({ title: "Stay strong 💪", body: `Another day free of ${quote(h.title)}. You've got this.`, url: `/habits/${h.id}`, tag: `habit-${h.id}` }) });
      if (builds.length >= 3) {
        const { start, time, last } = builds[0];
        out.push({ key: `habits:${userId}:${todayKey}:${time}:${minute}:${builds.length}`, kind: "habits", at: minute, until: last, extra: false, text: (now) => ({ title: `${builds.length} habits ${when(start, time, now)} 🌱`, body: listOf(builds.map((b) => b.h.title)), url: "/dashboard", tag: "habits", badgeCount: open.length }) });
      } else
        for (const { h, start, time, last } of builds)
          out.push({ key: `habit:${h.id}:${todayKey}:${time}:${minute}`, kind: "habits", at: minute, until: last, extra: false, text: (now) => ({ title: `${h.title} ${when(start, time, now)} 🌱`, body: h.amount ?? (h.streakDays > 1 ? `Day ${h.streakDays + 1} of your streak.` : "Time to water this habit."), url: "/dashboard", tag: `habit-${h.id}`, habitId: h.id, dateKey: todayKey, badgeCount: open.length }) });
    }
  }
  if (p.planner)
    for (const b of f.blocks) {
      if (!b.startTime || b.completed) continue;
      const start = toMinutes(b.startTime);
      const ring = (minute: number, until: number) => out.push({ key: `plan:${b.id}:${todayKey}:${b.startTime}:${minute}`, kind: "planner", at: minute, until, extra: false, text: (now) => ({ title: `${b.title} ${when(start, b.startTime!, now)}`, body: b.endTime ? `Until ${b.endTime}. Tap to open your plan.` : "Tap to open your plan.", url: "/planner", tag: `plan-${b.id}` }) });
      ring(Math.max(0, start - p.lead), twice ? Math.max(0, start - 1) : start + 15);
      if (twice) ring(start, start + 15); // same tag, so it replaces the first one on the phone
    }

  // ---- Our own ideas, best first ----
  const extra = (kind: NotifyKind, at: number, last: number, key: string, text: () => Message) => out.push({ key: `x:${userId}:${todayKey}:${key}`, kind, at, until: Math.min(1439, at + last), extra: true, text });
  if (f.onVacation) return out;
  const morning = toMinutes(f.morningTime), blocks = f.blocks.filter((b) => b.startTime && !b.completed).sort((a, b) => a.startTime!.localeCompare(b.startTime!));

  // A habit planned for later tonight has its own reminder coming
  const left = open.filter((h) => ![h.plannedTime, h.reminderTime].some((t) => t && t > p.eveningTime));
  if (p.evening && left.length) {
    const best = [...left].sort((a, b) => b.streakDays - a.streakDays)[0], rest = left.length - 1;
    extra("evening", toMinutes(p.eveningTime), 90, "evening", () =>
      best.streakDays >= 2
        ? { title: `Keep your ${best.streakDays}-day streak 🔥`, body: `${quote(best.title)} is still open${rest ? `, and ${plural(rest, "more habit")}` : ""}. Two minutes is enough.`, url: "/dashboard", tag: "evening", badgeCount: open.length, ...(rest ? {} : { habitId: best.id, dateKey: todayKey }) }
        : { title: `${plural(left.length, "habit")} left today`, body: `${listOf(left.map((h) => h.title))}. A small version counts.`, url: "/dashboard", tag: "evening", badgeCount: open.length }
    );
  }
  if (f.silentDays >= 2) {
    // Someone who stopped needs one kind word now and then, not a daily alarm
    if (p.comeback && open.length && COME_BACK_ON.includes(f.silentDays))
      extra("comeback", morning, 180, "comeback", () => ({ title: "Start small today 🌱", body: `Your garden is still here. Do only ${quote(open[0].title)}, even for two minutes.`, url: "/dashboard", tag: "morning" }));
  } else if (p.morning && (open.length || f.tasksDue || blocks.length)) {
    extra("morning", morning, 120, "morning", () => ({
      title: `Today: ${[open.length && plural(open.length, "habit"), f.tasksDue && plural(f.tasksDue, "task"), blocks.length && plural(blocks.length, "plan")].filter(Boolean).join(", ")}`,
      body: blocks.length ? `First: ${blocks[0].startTime} ${blocks[0].title}.` : open.length ? listOf(open.map((h) => h.title)) : "Tap to plan your day.",
      url: blocks.length || !open.length ? "/planner" : "/dashboard", tag: "morning", badgeCount: open.length,
    }));
  }
  if (p.review && !f.reviewed && dayOfWeekOfKey(todayKey) === 0) extra("review", 18 * 60, 150, "review", () => ({ title: "Your weekly review is ready 🌿", body: "Two minutes to look back and plan next week.", url: "/review", tag: "review" }));
  if (p.goals)
    for (const g of f.goals.filter((g) => [3, 1, 0].includes(g.daysLeft)).slice(0, 1))
      extra("goals", 17 * 60, 150, `goal:${g.id}`, () => ({ title: g.daysLeft === 0 ? "Goal ends today 🎯" : `${plural(g.daysLeft, "day")} left for your goal 🎯`, body: `${quote(g.title)}${g.percent === null ? "" : `: ${g.percent}% done`}`, url: "/goals", tag: `goal-${g.id}` }));
  if (p.island && f.usesIsland && f.silentDays < 2) extra("island", 13 * 60, 120, "island", () => ({ title: "Today's island quest 🏝️", body: "A small goal is waiting on your island.", url: "/island", tag: "island" }));
  // Added best first, so a full day drops the least useful ones, not the last ones
  const chosen = new Set(out.filter((d) => d.extra).slice(0, MAX_EXTRAS));
  return out.filter((d) => !d.extra || chosen.has(d));
}

/** What to send at `now`, given the keys already sent today. */
export function dueNow(all: Due[], now: number, sent: Set<string>): Due[] {
  let room = MAX_EXTRAS - all.filter((d) => d.extra && sent.has(d.key)).length;
  return all.filter((d) => d.at <= now && now <= d.until && !sent.has(d.key) && (!d.extra || room-- > 0));
}

/** The next minute that needs a look: something is due, or comes later today. Null: nothing more today. */
export function nextMinute(all: Due[], now: number, sent: Set<string>): number | null {
  if (dueNow(all, now, sent).length) return now;
  const later = all.filter((d) => d.at > now && !sent.has(d.key)).map((d) => d.at);
  return later.length ? Math.min(...later) : null;
}
