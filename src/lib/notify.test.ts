import { describe, expect, it } from "vitest";
import { DEFAULT_PREFS, dueNow, dueToday, isQuiet, MAX_EXTRAS, nextMinute, readPrefs, type DayFacts } from "./notify";

const m = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const habit = (o: Partial<DayFacts["habits"][number]> = {}): DayFacts["habits"][number] => ({ id: "h1", title: "Read", quit: false, amount: null, reminderTime: null, plannedTime: null, open: true, streakDays: 0, ...o });
const facts = (o: Partial<DayFacts> = {}): DayFacts => ({ userId: "u", todayKey: "2026-12-30", prefs: DEFAULT_PREFS, morningTime: "08:00", onVacation: false, habits: [], blocks: [], tasksDue: 0, goals: [], silentDays: 0, reviewed: false, usesIsland: false, ...o });
const none = new Set<string>();
const at = (f: DayFacts, time: string, sent = none) => dueNow(dueToday(f), m(time), sent).map((d) => ({ kind: d.kind, ...d.text(m(time)) }));

describe("reminders before a planned time", () => {
  const once = { ...DEFAULT_PREFS, atStart: false, morning: false };
  const plan = facts({ blocks: [{ id: "b", title: "Study", startTime: "10:00", endTime: "11:00", completed: false }], prefs: once });
  it("can also ring at the very minute it starts, whatever minute that is", () => {
    const f = facts({ prefs: { ...once, atStart: true }, blocks: [{ id: "b", title: "Study", startTime: "17:07", endTime: "17:31", completed: false }], habits: [habit({ plannedTime: "18:43" })] });
    const all = dueToday(f), sent = new Set<string>(), got: string[] = [];
    for (let now = 0; now < 1200; now++) for (const d of dueNow(all, now, sent)) (sent.add(d.key), got.push(`${now} ${d.text(now).title}`));
    expect(got).toEqual([`${m("16:57")} Study in 10 min (17:07)`, `${m("17:07")} Study now`, `${m("18:33")} Read in 10 min (18:43) 🌱`, `${m("18:43")} Read now 🌱`]);
    expect(at(f, "17:09")).toEqual([expect.objectContaining({ title: "Study at 17:07" })]); // the timer ran late: one message, not two
  });
  it("comes the chosen minutes before a planner block, and says how long is left", () => {
    expect(at(plan, "09:49")).toEqual([]);
    expect(at(plan, "09:50")[0]).toMatchObject({ kind: "planner", title: "Study in 10 min (10:00)", url: "/planner" });
    expect(at(plan, "09:55")[0].title).toBe("Study in 5 min (10:00)"); // the timer ran late
    expect(at(plan, "10:16")).toEqual([]); // too late to help
  });
  it("follows the setting, and is armed again when the block moves", () => {
    const f = { ...plan, prefs: { ...plan.prefs, lead: 30 } };
    expect(at(f, "09:30")).toHaveLength(1);
    const sent = new Set(dueToday(plan).map((d) => d.key));
    expect(at(plan, "09:50", sent)).toEqual([]);
    expect(at({ ...plan, blocks: [{ ...plan.blocks[0], startTime: "12:00", endTime: null }] }, "11:50", sent)).toHaveLength(1);
  });
  it("does the same for a habit with a planned time, and keeps its own reminder time exact", () => {
    const f = facts({ prefs: plan.prefs, habits: [habit({ plannedTime: "07:00", reminderTime: "07:00" })] });
    expect(at(f, "06:50")[0]).toMatchObject({ title: "Read in 10 min (07:00) 🌱", habitId: "h1" });
    expect(dueToday(f).filter((d) => d.kind === "habits")).toHaveLength(1); // not twice
    expect(dueToday(facts({ prefs: plan.prefs, habits: [habit({ plannedTime: "07:00", reminderTime: "21:00" })] })).filter((d) => d.kind === "habits").map((d) => d.at)).toEqual([410, 1260]);
    expect(at(facts({ prefs: plan.prefs, habits: [habit({ reminderTime: "21:00" })] }), "21:00")[0].title).toBe("Read now 🌱");
  });
  it("says nothing about what is done, and joins three habits at one time", () => {
    expect(dueToday(facts({ habits: [habit({ reminderTime: "09:00", open: false })] }))).toEqual([]);
    const three = facts({ prefs: { ...plan.prefs, evening: false }, habits: ["a", "b", "c"].map((id) => habit({ id, title: id, reminderTime: "09:00" })) });
    expect(at(three, "09:00")).toEqual([expect.objectContaining({ title: "3 habits now 🌱", body: "a, b, c" })]);
  });
});

describe("our own messages", () => {
  const busy = facts({ habits: [habit({ streakDays: 12 }), habit({ id: "h2", title: "Run" })], tasksDue: 2, blocks: [{ id: "b", title: "Study", startTime: "09:00", endTime: null, completed: false }] });
  it("sums up the morning and saves the streak in the evening", () => {
    expect(at(busy, "08:00")[0]).toMatchObject({ kind: "morning", title: "Today: 2 habits, 2 tasks, 1 plan", body: "First: 09:00 Study." });
    expect(at(busy, "20:30")[0]).toMatchObject({ kind: "evening", title: "Keep your 12-day streak 🔥" });
    expect(at(facts({ habits: [habit({ plannedTime: "21:00" })] }), "20:30")).toEqual([]); // its own reminder comes at 20:50
    expect(at(facts(), "08:00")).toEqual([]); // an empty day needs no message
  });
  it("goes quiet when someone stops, except for a kind word on a few days", () => {
    const on = (silentDays: number) => at(facts({ habits: [habit()], silentDays }), "08:00").map((d) => d.kind);
    expect([0, 1, 2, 3, 4, 5, 6, 14, 15, 30, 31].filter((d) => on(d).length)).toEqual([0, 1, 2, 5, 14, 30]);
    expect(on(2)).toEqual(["comeback"]);
  });
  it("never sends more than three a day, but always what the user set", () => {
    const sunday = { ...busy, todayKey: "2026-12-27", usesIsland: true, goals: [{ id: "g", title: "Book", daysLeft: 1, percent: 40 }], habits: [...busy.habits, habit({ id: "h3", title: "Walk", reminderTime: "21:00" })] };
    const all = dueToday(sunday), sent = new Set<string>(), got: string[] = [];
    for (let now = 0; now < 1440; now++) for (const d of dueNow(all, now, sent)) (sent.add(d.key), got.push(d.kind));
    expect(got.filter((k) => !["habits", "planner"].includes(k))).toEqual(["morning", "review", "evening"]); // the quest and the goal give way
    expect(MAX_EXTRAS).toBe(3);
    expect(got).toContain("habits");
  });
  it("rests on vacation", () => expect(dueToday({ ...busy, onVacation: true, blocks: [], habits: [] })).toEqual([]));
});

describe("choices and timing", () => {
  it("reads saved choices safely", () => {
    expect(readPrefs(null)).toEqual(DEFAULT_PREFS);
    expect(readPrefs({ planner: false, lead: 30, eveningTime: "25:00", habits: "yes", other: 1 })).toEqual({ ...DEFAULT_PREFS, planner: false, lead: 30 });
  });
  it("knows quiet hours across midnight", () => {
    expect([m("23:00"), m("06:59"), m("07:00"), m("21:59")].map((t) => isQuiet(DEFAULT_PREFS, t))).toEqual([true, true, false, false]);
  });
  it("says when to look next, so the database can sleep until then", () => {
    const all = dueToday(facts({ prefs: { ...DEFAULT_PREFS, morning: false, evening: false }, habits: [habit({ reminderTime: "09:00" }), habit({ id: "x", reminderTime: "12:00" })] }));
    expect(nextMinute(all, m("07:00"), none)).toBe(540);
    expect(nextMinute(all, m("09:00"), none)).toBe(540);
    expect(nextMinute(all, m("09:01"), new Set([all[0].key]))).toBe(720);
    expect(nextMinute(all, m("13:00"), none)).toBeNull();
  });
});
