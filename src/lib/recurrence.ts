/**
 * Recurring tasks. Rules are compact strings:
 *   daily · weekdays · weekly:<days 0-6, comma separated> · monthly:<day 1-31> · every:<n days>
 */
import { addDaysToKey, dayOfWeekOfKey, type DateKey } from "@/lib/dates";

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DAY_WORDS: Record<string, number> = {
  sun: 0, sunday: 0, mon: 1, monday: 1, tue: 2, tues: 2, tuesday: 2, wed: 3, wednesday: 3,
  thu: 4, thur: 4, thurs: 4, thursday: 4, fri: 5, friday: 5, sat: 6, saturday: 6,
};

export function isValidRule(rule: string | null | undefined): rule is string {
  if (!rule) return false;
  return /^(daily|weekdays|weekly:[0-6](,[0-6])*|monthly:([1-9]|[12]\d|3[01])|every:([2-9]|[1-9]\d{1,2}))$/.test(rule);
}

function daysInMonth(y: number, m: number) {
  return new Date(Date.UTC(y, m, 0)).getUTCDate(); // m is 1-based here
}

/** First occurrence strictly after `fromKey`. */
export function nextOccurrence(rule: string, fromKey: DateKey): DateKey {
  if (rule === "daily") return addDaysToKey(fromKey, 1);
  if (rule === "weekdays") {
    let k = addDaysToKey(fromKey, 1);
    while (dayOfWeekOfKey(k) === 0 || dayOfWeekOfKey(k) === 6) k = addDaysToKey(k, 1);
    return k;
  }
  if (rule.startsWith("every:")) return addDaysToKey(fromKey, Number(rule.slice(6)));
  if (rule.startsWith("weekly:")) {
    const days = rule.slice(7).split(",").map(Number);
    let k = addDaysToKey(fromKey, 1);
    for (let i = 0; i < 7 && !days.includes(dayOfWeekOfKey(k)); i++) k = addDaysToKey(k, 1);
    return k;
  }
  if (rule.startsWith("monthly:")) {
    const dom = Number(rule.slice(8));
    let y = Number(fromKey.slice(0, 4));
    let m = Number(fromKey.slice(5, 7));
    const d = Number(fromKey.slice(8, 10));
    const clampFor = (yy: number, mm: number) => Math.min(dom, daysInMonth(yy, mm));
    if (d >= clampFor(y, m)) {
      m += 1;
      if (m > 12) {
        m = 1;
        y += 1;
      }
    }
    return `${y}-${String(m).padStart(2, "0")}-${String(clampFor(y, m)).padStart(2, "0")}`;
  }
  return addDaysToKey(fromKey, 1);
}

/** First occurrence on or after `fromKey` (used when a new recurring task has no date). */
export function firstOccurrence(rule: string, fromKey: DateKey): DateKey {
  return nextOccurrence(rule, addDaysToKey(fromKey, -1));
}

export function ruleLabel(rule: string | null | undefined): string | null {
  if (!isValidRule(rule)) return null;
  if (rule === "daily") return "Every day";
  if (rule === "weekdays") return "Weekdays";
  if (rule.startsWith("every:")) return `Every ${rule.slice(6)} days`;
  if (rule.startsWith("weekly:")) {
    const days = rule.slice(7).split(",").map(Number);
    return days.length === 1 ? `Every ${DAY_NAMES[days[0]]}` : `Every ${days.map((d) => DAY_NAMES[d]).join(", ")}`;
  }
  const n = Number(rule.slice(8));
  const sfx = n % 10 === 1 && n !== 11 ? "st" : n % 10 === 2 && n !== 12 ? "nd" : n % 10 === 3 && n !== 13 ? "rd" : "th";
  return `Monthly on the ${n}${sfx}`;
}

/**
 * Extracts a recurrence phrase from quick-add text. Returns the rule and the
 * text with the phrase removed. `anchorKey` gives weekly/monthly their day.
 */
export function extractRecurrence(text: string, anchorKey: DateKey): { rule: string | null; rest: string } {
  const t = ` ${text} `;
  const tryMatch = (re: RegExp, build: (m: RegExpMatchArray) => string | null) => {
    const m = t.match(re);
    if (!m) return null;
    const rule = build(m);
    return rule && isValidRule(rule) ? { rule, rest: t.replace(m[0], " ").replace(/\s+/g, " ").trim() } : null;
  };
  const dayAlt = Object.keys(DAY_WORDS).join("|");
  return (
    tryMatch(/\s(?:every\s+day|daily|everyday)(?=\s)/i, () => "daily") ??
    tryMatch(/\s(?:every\s+weekday|weekdays|every\s+workday)(?=\s)/i, () => "weekdays") ??
    tryMatch(/\severy\s+(\d{1,3})\s+days?(?=\s)/i, (m) => (Number(m[1]) === 1 ? "daily" : `every:${Number(m[1])}`)) ??
    tryMatch(new RegExp(`\\severy\\s+((?:${dayAlt})(?:\\s*(?:,|and|&)\\s*(?:${dayAlt}))*)(?=\\s)`, "i"), (m) => {
      const days = [...new Set(m[1].toLowerCase().split(/\s*(?:,|and|&)\s*/).map((w) => DAY_WORDS[w.trim()]))].sort();
      return days.some((d) => d === undefined) ? null : `weekly:${days.join(",")}`;
    }) ??
    tryMatch(/\s(?:every\s+week|weekly)(?=\s)/i, () => `weekly:${dayOfWeekOfKey(anchorKey)}`) ??
    tryMatch(/\s(?:every\s+month|monthly)(?=\s)/i, () => `monthly:${Number(anchorKey.slice(8, 10))}`) ?? {
      rule: null,
      rest: text.trim(),
    }
  );
}
