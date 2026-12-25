import { describe, expect, it } from "vitest";
import { canPlace, DECOR_ITEMS, getDecor, layoutProblem, parseLayout, type DecorMetrics } from "./island-decor";
import { pickQuest, pickReward, questOptions, questProgress, type QuestFacts } from "./island-quest";
import { buildsOnIsland, buildTarget, weeklyLoad } from "./island-build";
import { buildHistory, frameKeys, type HistoryInput } from "./island-history";
import { addDaysToKey } from "./dates";

const none: DecorMetrics = { level: 1, bestStreak: 0, goals: 0, focusMinutes: 0, quests: 0 };
const at = (item: string, x = 0, z = 0) => ({ item, x, z, rot: 0, at: "2026-12-01" });

describe("decorations", () => {
  it("something is free, locked items need progress, and placed ones are never taken away", () => {
    expect(layoutProblem([at("path"), at("flowerbed")], [], none)).toBeNull();
    expect(layoutProblem([at("bench")], [], none)).toMatch(/locked/);
    expect(layoutProblem([at("bench")], [], { ...none, bestStreak: 7 })).toBeNull();
    expect(layoutProblem([at("statue", 0.2)], [at("statue")], none)).toBeNull();
  });
  it("enforces limits and the shore", () => {
    const all = { level: 99, bestStreak: 99, goals: 99, focusMinutes: 9999, quests: 99 };
    expect(layoutProblem([at("house"), at("house"), at("house")], [], all)).toMatch(/up to 2/);
    expect(layoutProblem([at("path", 0.9, 0.9)], [], all)).toMatch(/on the island/);
  });
  it("ignores malformed stored data", () => {
    expect(parseLayout(null)).toEqual([]);
    expect(parseLayout([at("path"), { item: "nope" }, null, { ...at("path"), x: "1" }])).toEqual([at("path")]);
  });
  it("keeps solid things apart, lets paths touch, and refuses water", () => {
    const bench = getDecor("bench")!, path = getDecor("path")!;
    expect(canPlace(bench, 0, 0, 1, [], [])).toBe(true);
    expect(canPlace(bench, 0, 0, 0, [], [])).toBe(false);
    expect(canPlace(bench, 0, 0, 1, [{ x: 0.5, z: 0, r: 0.5 }], [])).toBe(false);
    expect(canPlace(bench, 0, 0, 1, [], [{ x: 0.6, z: 0, r: 0.5, flat: false }])).toBe(false);
    expect(canPlace(path, 0, 0, 1, [], [{ x: 0.5, z: 0, r: 0.3, flat: true }])).toBe(true);
  });
  it("has unique ids", () => expect(new Set(DECOR_ITEMS.map((d) => d.id)).size).toBe(DECOR_ITEMS.length));
});

describe("daily quest", () => {
  const facts: QuestFacts = {
    due: [{ id: "a", done: true, momentum: 90 }, { id: "b", done: false, momentum: 20 }, { id: "c", done: false, momentum: 60 }],
    done: 1, doneEarly: 1, focusMinutes: 0, tasksDone: 0, openTasks: 2, checkedIn: false, hour: 9,
  };
  it("only offers things that are possible and not finished yet", () => {
    for (const q of questOptions(facts)) expect(questProgress(q, facts)).toBeLessThan(q.target);
    expect(questOptions(facts).find((q) => q.kind === "habit")?.habitId).toBe("b");
    expect(questOptions({ ...facts, hour: 11 }).some((q) => q.kind === "early")).toBe(false);
    expect(questOptions({ ...facts, due: [], focusMinutes: 30, openTasks: 0, checkedIn: true })).toEqual([]);
  });
  it("is stable for a day and varies between days", () => {
    expect(pickQuest(facts, "u|2026-12-25")).toEqual(pickQuest(facts, "u|2026-12-25"));
    const days = Array.from({ length: 60 }, (_, i) => `u|${addDaysToKey("2026-12-01", i)}`);
    expect(new Set(days.map((d) => pickQuest(facts, d)!.kind)).size).toBe(6);
    const flowers = days.filter((d) => pickReward(d) === "flower").length;
    expect(flowers).toBeGreaterThan(18);
    expect(flowers).toBeLessThan(42);
  });
  it("completes from real activity", () => {
    const q = questOptions(facts).find((x) => x.kind === "water")!;
    expect(q.target).toBe(3);
    expect(questProgress(q, { ...facts, done: 5 })).toBe(3);
  });
});

describe("shared builds", () => {
  it("sizes the project to both partners' plans", () => {
    expect(weeklyLoad({ frequency: "DAILY", customDays: [], weeklyTarget: 3 })).toBe(3);
    expect(weeklyLoad({ frequency: "CUSTOM", customDays: [1, 3], weeklyTarget: null })).toBe(2);
    expect([buildTarget(0), buildTarget(35), buildTarget(500)]).toEqual([8, 21, 60]);
  });
  it("shows the furthest project of each kind", () => {
    expect(buildsOnIsland([{ kind: "bridge", fraction: 0.2 }, { kind: "bridge", fraction: 1 }, { kind: "boat", fraction: 0 }])).toEqual([{ kind: "bridge", fraction: 1 }]);
  });
});

describe("time-lapse", () => {
  const days = (from: string, n: number) => new Set(Array.from({ length: n }, (_, i) => addDaysToKey(from, i)));
  const base: HistoryInput = {
    todayKey: "2026-12-25", weekStartDay: 1, vacation: null, level: 4,
    habits: [
      { id: "run", kind: "BUILD", species: "fern", frequency: "DAILY", customDays: [], weeklyTarget: null, startKey: "2026-11-25", completed: days("2026-11-25", 30), skipped: new Set(), slipped: new Set() },
      { id: "quit", kind: "QUIT", species: "sprout", frequency: "DAILY", customDays: [], weeklyTarget: null, startKey: "2026-12-15", completed: new Set(), skipped: new Set(), slipped: new Set() },
    ],
    tasks: [], checkIns: [], reviews: [], goals: [{ id: "g", color: "#fff", key: "2026-12-20" }], focus: [{ key: "2026-12-10", minutes: 50 }], flowers: [],
  };
  it("samples days from first to last", () => {
    expect(frameKeys("2026-12-25", "2026-12-25")).toEqual(["2026-12-25"]);
    const year = frameKeys("2025-12-25", "2026-12-25");
    expect([year.length, year[0], year[59]]).toEqual([60, "2025-12-25", "2026-12-25"]);
  });
  it("grows from nothing to today", () => {
    const f = buildHistory(base);
    expect(f).toHaveLength(31);
    expect(f[0]).toMatchObject({ key: "2026-11-25", level: 1, pines: 0, goals: [] });
    expect(f[0].plots[1]).toBeNull();
    expect(f[0].plots[0]?.stage).toBe(1);
    expect(f[30]).toMatchObject({ key: "2026-12-25", pines: 2, goals: [{ id: "g" }] });
    expect(f[30].plots[0]?.stage).toBe(5);
    expect(f[30].plots[1]?.days).toBe(10);
    for (let i = 1; i < f.length; i++) expect(f[i].level).toBeGreaterThanOrEqual(f[i - 1].level);
    expect(f[30].level).toBeLessThanOrEqual(4);
  });
  it("is empty without habits", () => expect(buildHistory({ ...base, habits: [] })).toEqual([]));
});
