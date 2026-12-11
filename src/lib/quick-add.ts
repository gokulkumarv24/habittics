/**
 * Natural-language quick add, e.g.
 *   "Finish report tomorrow !high #work @Promotion ~3 !urgent"
 * → title "Finish report", due tomorrow, priority 3, tag work, goal "Promotion",
 *   3 points, urgent.
 *
 * Tokens (anywhere in the text):
 *   dates     today · tod · tonight · tomorrow · tmr · mon…sun (next occurrence,
 *             today included) · next week · in 3 days · in 2 weeks · 2026-12-24 · 24/12
 *   priority  !1 !2 !3 · !high !med !low · p1 p2 p3 (p1 = highest)
 *   matrix    !! or !urgent → urgent · * or !important → important
 *   tags      #tag
 *   goal      @goal-name (matched against goal titles by the caller)
 *   points    ~3
 *   repeat    daily · weekdays · every mon, wed · weekly · monthly · every 3 days
 */
import { addDaysToKey, dayOfWeekOfKey, type DateKey } from "@/lib/dates";
import { extractRecurrence, firstOccurrence } from "@/lib/recurrence";

export interface ParsedTask {
  title: string;
  dueKey: DateKey | null;
  priority: number;
  urgent: boolean;
  important: boolean;
  tags: string[];
  goalQuery: string | null;
  points: number | null;
  recurrence: string | null;
}

const WEEKDAY_WORDS: Record<string, number> = {
  sun: 0, sunday: 0,
  mon: 1, monday: 1,
  tue: 2, tues: 2, tuesday: 2,
  wed: 3, weds: 3, wednesday: 3,
  thu: 4, thur: 4, thurs: 4, thursday: 4,
  fri: 5, friday: 5,
  sat: 6, saturday: 6,
};

export function parseQuickAdd(input: string, todayKey: DateKey, weekStartDay = 1): ParsedTask {
  const out: ParsedTask = {
    title: "",
    dueKey: null,
    priority: 0,
    urgent: false,
    important: false,
    tags: [],
    goalQuery: null,
    points: null,
    recurrence: null,
  };
  // Recurrence first ("every mon" must not be read as a one-off "mon")
  const rec = extractRecurrence(input, todayKey);
  out.recurrence = rec.rule;
  let text = ` ${rec.rest} `;
  const take = (re: RegExp, fn: (m: RegExpMatchArray) => void) => {
    const m = text.match(re);
    if (m) {
      fn(m);
      text = text.replace(m[0], " ");
      return true;
    }
    return false;
  };

  // Matrix flags (before priority so "!!" isn't read as "!")
  while (take(/\s(!!|!urgent)(?=\s)/i, () => (out.urgent = true)));
  while (take(/\s(\*|!important|!imp)(?=\s)/i, () => (out.important = true)));

  take(/\s!(1|2|3|high|hi|med|medium|low)(?=\s)/i, (m) => {
    const v = m[1].toLowerCase();
    out.priority = v === "1" || v === "low" ? 1 : v === "2" || v.startsWith("med") ? 2 : 3;
  });
  if (!out.priority) take(/\sp([123])(?=\s)/i, (m) => (out.priority = 4 - Number(m[1])));

  while (take(/\s#([\p{L}\p{N}_-]{1,24})(?=\s)/u, (m) => out.tags.push(m[1].toLowerCase())));
  take(/\s@([^\s#!~*]+(?:\s(?![#!~*@]|today|tomorrow|tmr|tod|next|in\s)[^\s#!~*@]+)*)/i, (m) => {
    out.goalQuery = m[1].trim();
  });
  take(/\s~(\d{1,2})(?=\s)/, (m) => (out.points = Number(m[1])));

  // Dates
  const setDue = (k: DateKey) => {
    if (!out.dueKey) out.dueKey = k;
  };
  take(/\s(\d{4}-\d{2}-\d{2})(?=\s)/, (m) => setDue(m[1]));
  take(/\s(\d{1,2})\/(\d{1,2})(?=\s)/, (m) => {
    const year = Number(todayKey.slice(0, 4));
    let key = `${year}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
    if (key < todayKey) key = `${year + 1}${key.slice(4)}`;
    setDue(key);
  });
  take(/\s(today|tod|tonight)(?=\s)/i, () => setDue(todayKey));
  take(/\s(tomorrow|tmr|tmrw)(?=\s)/i, () => setDue(addDaysToKey(todayKey, 1)));
  take(/\snext\s+week(?=\s)/i, () => {
    const offset = (dayOfWeekOfKey(todayKey) - weekStartDay + 7) % 7;
    setDue(addDaysToKey(todayKey, 7 - offset));
  });
  take(/\sin\s+(\d{1,3})\s+(day|days|week|weeks)(?=\s)/i, (m) =>
    setDue(addDaysToKey(todayKey, Number(m[1]) * (m[2].toLowerCase().startsWith("week") ? 7 : 1)))
  );
  take(new RegExp(`\\s(?:on\\s+|next\\s+)?(${Object.keys(WEEKDAY_WORDS).join("|")})(?=\\s)`, "i"), (m) => {
    const idx = WEEKDAY_WORDS[m[1].toLowerCase()];
    setDue(addDaysToKey(todayKey, (idx - dayOfWeekOfKey(todayKey) + 7) % 7));
  });

  if (out.recurrence && !out.dueKey) out.dueKey = firstOccurrence(out.recurrence, todayKey);
  out.title = text.replace(/\s+/g, " ").trim().replace(/\s+(on|by|due)$/i, "");
  return out;
}
