import { describe, it, expect } from "vitest";
import {
  computeStreak,
  isHabitDue,
  weeklyStreakDetail,
  computeQuitStreak,
  computeWeeklyStreak,
  computeMomentum,
  completionsInWeek,
  isOnVacationKey,
  isScheduledOnKey,
  milestoneReached,
} from "./streak";
import { addDaysToKey } from "./dates";

// 2026-07-13 is a Monday
const MONDAY = "2026-07-13";

function keysBack(from: string, count: number): Set<string> {
  const set = new Set<string>();
  for (let i = 0; i < count; i++) set.add(addDaysToKey(from, -i));
  return set;
}

describe("isScheduledOnKey", () => {
  it("DAILY is always scheduled", () => {
    expect(isScheduledOnKey("DAILY", [], MONDAY)).toBe(true);
    expect(isScheduledOnKey("DAILY", [], "2026-07-12")).toBe(true); // Sunday
  });

  it("WEEKDAYS excludes weekends", () => {
    expect(isScheduledOnKey("WEEKDAYS", [], MONDAY)).toBe(true);
    expect(isScheduledOnKey("WEEKDAYS", [], "2026-07-11")).toBe(false); // Saturday
    expect(isScheduledOnKey("WEEKDAYS", [], "2026-07-12")).toBe(false); // Sunday
  });

  it("WEEKENDS only includes weekends", () => {
    expect(isScheduledOnKey("WEEKENDS", [], "2026-07-11")).toBe(true);
    expect(isScheduledOnKey("WEEKENDS", [], MONDAY)).toBe(false);
  });

  it("CUSTOM matches selected days", () => {
    expect(isScheduledOnKey("CUSTOM", [1, 3], MONDAY)).toBe(true); // Monday
    expect(isScheduledOnKey("CUSTOM", [3], MONDAY)).toBe(false);
  });
});

describe("computeStreak", () => {
  it("counts consecutive completed days", () => {
    const result = computeStreak({
      completedKeys: keysBack(MONDAY, 5),
      todayKey: MONDAY,
      frequency: "DAILY",
      customDays: [],
    });
    expect(result.currentStreak).toBe(5);
    expect(result.freezesUsed).toHaveLength(0);
  });

  it("an incomplete today does not break the streak", () => {
    const completed = keysBack(addDaysToKey(MONDAY, -1), 3); // yesterday back 3 days
    const result = computeStreak({
      completedKeys: completed,
      todayKey: MONDAY,
      frequency: "DAILY",
      customDays: [],
    });
    expect(result.currentStreak).toBe(3);
  });

  it("skips non-scheduled days for WEEKDAYS habits", () => {
    // Completed Mon(today), and previous Fri/Thu/Wed — weekend gap must not break it
    const completed = new Set([
      MONDAY,
      "2026-07-10", // Friday
      "2026-07-09", // Thursday
      "2026-07-08", // Wednesday
    ]);
    const result = computeStreak({
      completedKeys: completed,
      todayKey: MONDAY,
      frequency: "WEEKDAYS",
      customDays: [],
    });
    expect(result.currentStreak).toBe(4);
  });

  it("bridges one missed day per month with a streak freeze", () => {
    // Completed every day for 10 days except one miss in the middle
    const completed = keysBack(MONDAY, 10);
    completed.delete("2026-07-09");
    const result = computeStreak({
      completedKeys: completed,
      todayKey: MONDAY,
      frequency: "DAILY",
      customDays: [],
    });
    expect(result.currentStreak).toBe(9); // freeze bridges, doesn't add
    expect(result.freezesUsed).toContain("2026-07-09");
  });

  it("breaks after a second miss in the same month", () => {
    const completed = keysBack(MONDAY, 10);
    completed.delete("2026-07-09");
    completed.delete("2026-07-07");
    const result = computeStreak({
      completedKeys: completed,
      todayKey: MONDAY,
      frequency: "DAILY",
      customDays: [],
    });
    // Streak = Mon 13, Sun 12, Sat 11, Fri 10 (4 days), freeze on Jul 9, Jul 8 counts,
    // then second miss Jul 7 breaks it: 4 + 1 = 5
    expect(result.currentStreak).toBe(5);
  });

  it("returns 0 when nothing is completed", () => {
    const result = computeStreak({
      completedKeys: new Set(),
      todayKey: MONDAY,
      frequency: "DAILY",
      customDays: [],
    });
    expect(result.currentStreak).toBe(0);
  });

  it("counts a same-day completion as streak 1", () => {
    const result = computeStreak({
      completedKeys: new Set([MONDAY]),
      todayKey: MONDAY,
      frequency: "DAILY",
      customDays: [],
    });
    expect(result.currentStreak).toBe(1);
  });

  it("CUSTOM habits only count scheduled days", () => {
    // Mon + Wed habit; completed last Mon 13th, Wed 8th, Mon 6th
    const completed = new Set([MONDAY, "2026-07-08", "2026-07-06"]);
    const result = computeStreak({
      completedKeys: completed,
      todayKey: MONDAY,
      frequency: "CUSTOM",
      customDays: [1, 3],
    });
    expect(result.currentStreak).toBe(3);
  });
});

describe("milestoneReached", () => {
  it("detects crossing a milestone", () => {
    expect(milestoneReached(6, 7)).toBe(7);
    expect(milestoneReached(29, 30)).toBe(30);
    expect(milestoneReached(7, 8)).toBeNull();
    expect(milestoneReached(0, 1)).toBeNull();
    expect(milestoneReached(99, 100)).toBe(100);
  });
});

describe("skip days", () => {
  it("a skipped scheduled day neither breaks nor extends the streak", () => {
    // Daily habit: done 10, skipped 11 (rest), done 12 — today 12
    const r = computeStreak({
      completedKeys: new Set(["2026-12-10", "2026-12-12"]),
      skippedKeys: new Set(["2026-12-11"]),
      todayKey: "2026-12-12",
      frequency: "DAILY",
      customDays: [],
    });
    expect(r.currentStreak).toBe(2);
    expect(r.freezesUsed).toEqual([]);
  });
});

describe("quit streak", () => {
  it("counts days since the habit started when never slipped", () => {
    expect(
      computeQuitStreak({ slipKeys: new Set(), startKey: "2026-12-01", todayKey: "2026-12-11" })
    ).toBe(10);
  });
  it("counts days since the latest slip", () => {
    expect(
      computeQuitStreak({
        slipKeys: new Set(["2026-12-03", "2026-12-08"]),
        startKey: "2026-12-01",
        todayKey: "2026-12-11",
      })
    ).toBe(3);
  });
  it("a slip today resets to zero and future slips are ignored", () => {
    expect(
      computeQuitStreak({
        slipKeys: new Set(["2026-12-11", "2026-12-20"]),
        startKey: "2026-12-01",
        todayKey: "2026-12-11",
      })
    ).toBe(0);
  });
});

describe("vacation", () => {
  const vacation = { start: "2026-12-10", until: "2026-12-12" };

  it("isOnVacationKey checks the inclusive range", () => {
    expect(isOnVacationKey("2026-12-10", vacation)).toBe(true);
    expect(isOnVacationKey("2026-12-12", vacation)).toBe(true);
    expect(isOnVacationKey("2026-12-09", vacation)).toBe(false);
    expect(isOnVacationKey("2026-12-13", vacation)).toBe(false);
    expect(isOnVacationKey("2026-12-11", null)).toBe(false);
  });

  it("vacation days neither break the streak nor add to it", () => {
    // Daily habit: done 9th (today is 13th), vacation 10–12, done 13th today.
    const r = computeStreak({
      completedKeys: new Set(["2026-12-09", "2026-12-13"]),
      todayKey: "2026-12-13",
      frequency: "DAILY",
      customDays: [],
      vacation,
    });
    expect(r.currentStreak).toBe(2);
    expect(r.freezesUsed).toEqual([]);
  });

  it("misses after the vacation consume the regular freeze budget", () => {
    const r = computeStreak({
      completedKeys: new Set(["2026-12-09"]),
      todayKey: "2026-12-16",
      frequency: "DAILY",
      customDays: [],
      vacation, // Dec 10–12
    });
    // Dec 15 bridges via the monthly freeze; Dec 14 is a second miss → breaks.
    expect(r.currentStreak).toBe(0);
    expect(r.freezesUsed).toContain("2026-12-15");
  });
});

describe("weekly streaks", () => {
  // Week of Mon 2026-12-07 … Sun 2026-12-13; the next is Mon 2026-12-14.
  it("counts consecutive met weeks", () => {
    // 2 completions in each of the two past weeks, none yet this week.
    const r = computeWeeklyStreak({
      completedKeys: new Set(["2026-12-01", "2026-12-03", "2026-12-08", "2026-12-10"]),
      todayKey: "2026-12-15", // Tuesday of the new week
      weeklyTarget: 2,
    });
    expect(r).toBe(2);
  });

  it("the in-progress week is pending, not broken, when under target", () => {
    const r = computeWeeklyStreak({
      completedKeys: new Set(["2026-12-01", "2026-12-03"]),
      todayKey: "2026-12-10", // Thursday, only 1 done this week
      weeklyTarget: 2,
    });
    expect(r).toBe(1);
  });

  it("a met current week counts immediately", () => {
    const r = computeWeeklyStreak({
      completedKeys: new Set(["2026-12-14", "2026-12-15", "2026-12-07", "2026-12-09"]),
      todayKey: "2026-12-15",
      weeklyTarget: 2,
    });
    expect(r).toBe(2);
  });

  it("a missed past week breaks the streak", () => {
    const r = computeWeeklyStreak({
      completedKeys: new Set(["2026-12-01", "2026-12-02", "2026-11-23", "2026-11-25"]),
      todayKey: "2026-12-15",
      weeklyTarget: 2,
    });
    // Week of Dec 1 met, week of Nov 24 missed (Nov 23 is Sunday — belongs to the previous week).
    expect(r).toBe(0);
  });

  it("a week fully inside a vacation bridges without adding", () => {
    const r = computeWeeklyStreak({
      completedKeys: new Set(["2026-11-23", "2026-11-25", "2026-12-15", "2026-12-16"]),
      todayKey: "2026-12-16", // week of Dec 14: 2 done
      weeklyTarget: 2,
      vacation: { start: "2026-11-30", until: "2026-12-13" }, // covers week of Nov 30 and Dec 7
    });
    // Week Dec 14: met (1) → weeks Dec 7 & Nov 30 fully on vacation (bridge) → week Nov 23: met (2).
    expect(r).toBe(2);
  });

  it("weeks ending before the start date don't count", () => {
    const r = computeWeeklyStreak({
      completedKeys: new Set(["2026-12-10", "2026-12-12"]),
      todayKey: "2026-12-15",
      weeklyTarget: 2,
      startDateKey: "2026-12-09",
    });
    expect(r).toBe(1); // only the week of Dec 7 counts
  });

  it("completionsInWeek counts only days up to the given key", () => {
    const completed = new Set(["2026-12-07", "2026-12-09", "2026-12-06"]);
    // Dec 6 is the Sunday before the week starting Mon Dec 7.
    expect(completionsInWeek(completed, "2026-12-12", 1)).toBe(2);
    expect(completionsInWeek(completed, "2026-12-06", 1)).toBe(1);
  });
});

describe("momentum", () => {
  it("is 100 when nothing was due yet", () => {
    const r = computeMomentum({
      completedKeys: new Set(),
      todayKey: "2026-12-15",
      frequency: "DAILY",
      customDays: [],
      startDateKey: "2026-12-15", // starts today
    });
    expect(r).toBe(100);
  });

  it("scores completions over the trailing 30 days excluding today", () => {
    // Yesterday and all of the 13 days before done; today (15th) not done — excluded.
    const completed = new Set<string>();
    for (let d = 1; d <= 14; d++) completed.add(`2026-12-${String(d).padStart(2, "0")}`);
    const r = computeMomentum({
      completedKeys: completed,
      todayKey: "2026-12-15",
      frequency: "DAILY",
      customDays: [],
      startDateKey: "2026-12-01",
      windowDays: 30,
    });
    expect(r).toBe(100);
  });

  it("is reduced by missed scheduled days", () => {
    const completed = new Set<string>();
    for (let d = 1; d <= 15; d++) completed.add(`2026-12-${String(d).padStart(2, "0")}`);
    completed.delete("2026-12-10"); // one miss among the counted days
    const r = computeMomentum({
      completedKeys: completed,
      todayKey: "2026-12-15",
      frequency: "DAILY",
      customDays: [],
      startDateKey: "2026-12-01",
      windowDays: 30,
    });
    // Days 1–14 scheduled (today excluded) → 13/14 ≈ 93%.
    expect(r).toBe(93);
  });

  it("skipped (rest) days are excluded from the denominator", () => {
    const r = computeMomentum({
      completedKeys: new Set(["2026-12-14"]),
      skippedKeys: new Set(["2026-12-13", "2026-12-12"]),
      todayKey: "2026-12-15",
      frequency: "DAILY",
      customDays: [],
      startDateKey: "2026-12-12",
    });
    // 12th & 13th rest, 14th done → 1/1 = 100.
    expect(r).toBe(100);
  });

  it("vacation days are excluded from the denominator", () => {
    const r = computeMomentum({
      completedKeys: new Set(["2026-12-14"]),
      todayKey: "2026-12-15",
      frequency: "DAILY",
      customDays: [],
      startDateKey: "2026-12-10",
      vacation: { start: "2026-12-10", until: "2026-12-13" },
    });
    expect(r).toBe(100);
  });

  it("weekly habits are scored against the pro-rated weekly target", () => {
    // Monday-start weeks: week of Dec 7 (Mon) is current; today = Fri Dec 11 → elapsed 5/7.
    const r = computeMomentum({
      completedKeys: new Set(["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11"]),
      todayKey: "2026-12-11",
      frequency: "DAILY",
      customDays: [],
      weeklyTarget: 7,
      startDateKey: "2026-12-07",
      windowDays: 7,
    });
    // Expected = 7 × 5/7 = 5, done = 5 → 100.
    expect(r).toBe(100);
  });
});

describe("forgiveness rules", () => {
  // 2026-12-14 is a Monday; today is Wednesday 2026-12-23
  const today = "2026-12-23";
  const weekly = (completed: string[], extra = {}) =>
    weeklyStreakDetail({ completedKeys: new Set(completed), todayKey: today, weeklyTarget: 3, ...extra });

  it("a part-week vacation shrinks the target: keeps the streak, adds nothing", () => {
    const met = ["2026-12-07", "2026-12-08", "2026-12-09"];
    const vacation = { start: "2026-12-14", until: "2026-12-17" }; // 4 of 7 days off: 1 needed
    expect(weekly([...met, "2026-12-19"], { vacation })).toEqual({ currentStreak: 1, broke: true });
    expect(weekly(met, { vacation })).toEqual({ currentStreak: 0, broke: true });
  });

  it("uses the chosen first day of the week", () => {
    // Sun 13, Mon 14, Tue 15: one week if it starts Sunday, split if Monday
    const done = ["2026-12-13", "2026-12-14", "2026-12-15"];
    expect(weekly(done, { weekStartDay: 0 }).currentStreak).toBe(1);
    expect(weekly(done, { weekStartDay: 1 }).currentStreak).toBe(0);
  });

  it("reports a lapsed daily streak as broken", () => {
    const base = { frequency: "DAILY" as const, customDays: [], todayKey: today };
    expect(computeStreak({ ...base, completedKeys: new Set(["2026-12-10"]) })).toMatchObject({ currentStreak: 0, broke: true });
    expect(computeStreak({ ...base, completedKeys: new Set([today, "2026-12-22"]), maxLookbackDays: 2 })).toMatchObject({ currentStreak: 2, broke: false });
  });

  it("isHabitDue covers weekly targets, vacation, quitting and undo", () => {
    const daily = { kind: "BUILD", frequency: "DAILY", customDays: [] };
    const flexible = { ...daily, weeklyTarget: 3 };
    const vacation = { start: today, until: today };
    expect(isHabitDue(daily, today, { weekDone: 0, loggedToday: false })).toBe(true);
    expect(isHabitDue(daily, today, { weekDone: 0, loggedToday: false, vacation })).toBe(false);
    expect(isHabitDue(flexible, today, { weekDone: 2, loggedToday: false })).toBe(true);
    expect(isHabitDue(flexible, today, { weekDone: 3, loggedToday: false })).toBe(false);
    expect(isHabitDue(flexible, today, { weekDone: 3, loggedToday: true })).toBe(true); // still listed, so it can be undone
    expect(isHabitDue({ ...daily, kind: "QUIT" }, today, { weekDone: 0, loggedToday: true })).toBe(false);
  });
});
