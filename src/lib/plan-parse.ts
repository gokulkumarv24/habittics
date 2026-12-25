/**
 * Planner quick-add: pulls a time range / start time / duration out of a line.
 *   "Gym 7-8am"            → 07:00–08:00
 *   "Call mom 3:30pm 30m"  → 15:30–16:00
 *   "Deep work 9am 2h"     → 09:00–11:00
 *   "Standup 09:15-09:30"  → 09:15–09:30
 *   "Read 25m"             → 25 minutes, no start (auto-placed)
 * Bare numbers ("Read 20 pages", "chapters 7-8") are never treated as times.
 */
export interface ParsedPlanLine {
  title: string;
  startTime: string | null;
  endTime: string | null;
  minutes: number | null;
}

const pad = (n: number) => String(n).padStart(2, "0");
export const toHHmm = (mins: number) => `${pad(Math.floor(mins / 60) % 24)}:${pad(mins % 60)}`;
export const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

function clock(h: number, m: number, suffix?: string): number | null {
  if (suffix) {
    const s = suffix.toLowerCase();
    if (h < 1 || h > 12) return null;
    if (s.startsWith("p") && h !== 12) h += 12;
    if (s.startsWith("a") && h === 12) h = 0;
  }
  if (h > 23 || m > 59) return null;
  return h * 60 + m;
}

const T = String.raw`(\d{1,2})(?::(\d{2}))?\s*(am|pm|a|p)?`;

export function parsePlanLine(input: string): ParsedPlanLine {
  let text = ` ${input.trim()} `;
  let start: number | null = null;
  let end: number | null = null;
  let minutes: number | null = null;

  // Range: 7-8am · 3pm-4:30pm · 09:00-10:30 · from 9am to 11am
  const range = text.match(new RegExp(String.raw`\s(?:from\s+)?${T}\s*(?:-|–|to|until)\s*${T}(?=\s)`, "i"));
  if (range) {
    const [, h1, m1, s1, h2, m2, s2] = range;
    const hasClockSignal = s1 || s2 || m1 || m2;
    if (hasClockSignal) {
      let sfx1 = s1;
      // "3-4pm", "1:45-2:30pm": share the trailing suffix when it keeps the range forward
      if (!s1 && s2 && Number(h1) >= 1 && Number(h1) <= 12) {
        const pmFirst = clock(Number(h1), Number(m1 ?? 0), s2);
        const second = clock(Number(h2), Number(m2 ?? 0), s2);
        sfx1 = pmFirst !== null && second !== null && pmFirst <= second ? s2 : s2.startsWith("p") ? "am" : "pm";
      }
      const a = clock(Number(h1), Number(m1 ?? 0), sfx1);
      const b = clock(Number(h2), Number(m2 ?? 0), s2 ?? (s1 && !m2 ? s1 : undefined));
      if (a !== null && b !== null && b > a) {
        start = a;
        end = b;
        text = text.replace(range[0], " ");
      }
    }
  }

  // Duration: 30m · 45 min · 1h · 1.5h · 2 hours · 1h30
  const dur = text.match(/\s(?:for\s+)?(\d+(?:\.\d+)?)\s*(h|hr|hrs|hour|hours)(?:\s*(\d{1,2})\s*(?:m|min|mins)?)?(?=\s)|\s(?:for\s+)?(\d{1,3})\s*(m|min|mins|minutes)(?=\s)/i);
  if (dur) {
    minutes = dur[1] ? Math.round(Number(dur[1]) * 60) + Number(dur[3] ?? 0) : Number(dur[4]);
    if (minutes <= 0 || minutes > 16 * 60) minutes = null;
    else text = text.replace(dur[0], " ");
  }

  // Single start time: 7am · 7:30pm · 15:30 · at 3pm · @9
  if (start === null) {
    const single = text.match(new RegExp(String.raw`\s(?:at\s+|@\s*)?${T}(?=\s)`, "i"));
    if (single) {
      const [, h, m, sfx] = single;
      const hasSignal = sfx || m || /\s(at|@)/i.test(single[0]);
      const t = hasSignal ? clock(Number(h), Number(m ?? 0), sfx) : null;
      if (t !== null) {
        start = t;
        text = text.replace(single[0], " ");
      }
    }
  }

  if (start !== null && end === null) end = Math.min(start + (minutes ?? 60), 23 * 60 + 59);
  if (start !== null && end !== null) minutes = end - start;

  return {
    title: text.replace(/\s+/g, " ").trim(),
    startTime: start !== null ? toHHmm(start) : null,
    endTime: end !== null ? toHHmm(end) : null,
    minutes,
  };
}

export interface Block {
  startTime: string | null;
  endTime: string | null;
}

/** Free gaps (in minutes since midnight) between dayStart and dayEnd. */
export function freeSlots(blocks: Block[], dayStart = "08:00", dayEnd = "20:00", notBefore?: string): [number, number][] {
  let cursor = Math.max(toMinutes(dayStart), notBefore ? toMinutes(notBefore) : 0);
  const end = toMinutes(dayEnd);
  const busy = blocks
    .filter((b) => b.startTime && b.endTime)
    .map((b) => [toMinutes(b.startTime!), toMinutes(b.endTime!)] as [number, number])
    .sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  for (const [s, e] of busy) {
    if (s > cursor && Math.min(s, end) - cursor >= 15) out.push([cursor, Math.min(s, end)]);
    cursor = Math.max(cursor, e);
    if (cursor >= end) break;
  }
  if (end - cursor >= 15) out.push([cursor, end]);
  return out;
}

/** Greedily places work items (in order) into free slots, with a short buffer. */
export function autoPlace<T extends { minutes: number }>(items: T[], slots: [number, number][], buffer = 10) {
  const free = slots.map(([s, e]) => [s, e] as [number, number]);
  const placed: (T & { startTime: string; endTime: string })[] = [];
  for (const item of items) {
    const slot = free.find(([s, e]) => e - s >= item.minutes);
    if (!slot) continue;
    placed.push({ ...item, startTime: toHHmm(slot[0]), endTime: toHHmm(slot[0] + item.minutes) });
    slot[0] += item.minutes + buffer;
  }
  return placed;
}
