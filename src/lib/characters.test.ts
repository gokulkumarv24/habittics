import { describe, expect, it } from "vitest";
import { characterXp, stageFor, suggestArchetype } from "./characters";
import { earnedKeys, evaluateBadges, type BadgeMetrics } from "./badges";

describe("characters", () => {
  it("stages", () => {
    expect(stageFor(0)).toMatchObject({ index: 0, name: "Novice", next: "Apprentice", pct: 0 });
    expect(stageFor(200)).toMatchObject({ index: 1, name: "Apprentice", pct: 50, toNext: 100 });
    expect(stageFor(1500)).toMatchObject({ index: 4, name: "Master", isMaster: true, pct: 100 });
  });
  it("suggests archetypes from titles", () => {
    expect(suggestArchetype("Morning run 5k")).toBe("athlete");
    expect(suggestArchetype("Read 20 pages")).toBe("scholar");
    expect(suggestArchetype("Meditate")).toBe("sage");
    expect(suggestArchetype("Smoking", "QUIT")).toBe("guardian");
    expect(suggestArchetype("Water the plants")).toBeNull();
  });
  it("computes xp with archetype bonuses", () => {
    const base = { linkedCompletions: 3, linkedTasksDone: 2, linkedGoalsCompleted: 1 };
    expect(characterXp("athlete", base)).toBe(30 + 10 + 100);
    expect(characterXp("creator", { ...base, ideasCaptured: 5, ideasBloomed: 2 })).toBe(140 + 15 + 50);
    expect(characterXp("builder", { ...base, tasksDone: 4, focusMinutes: 50 })).toBe(140 + 20 + 10);
  });
});

describe("badges", () => {
  const zero = Object.fromEntries(
    ["habitsCreated", "bestStreak", "completions", "tasksDone", "goalsCompleted", "focusHours", "ideasCaptured", "ideasBloomed", "checkIns", "reviews", "earlyBird", "planDays", "quitClean", "partners", "charactersCollected", "gardenLevel"].map((k) => [k, 0])
  ) as BadgeMetrics;
  it("tiers and progress", () => {
    const b = evaluateBadges({ ...zero, bestStreak: 40 }).find((x) => x.id === "unbroken")!;
    expect(b.tier).toBe(2);
    expect(b.tierName).toBe("Silver");
    expect(b.next).toBe(100);
    expect(b.progress).toBe(14); // (40-30)/(100-30)
    expect(b.label).toBe("Reach a 100-day streak");
  });
  it("singular wording for a threshold of 1", () => {
    const e = evaluateBadges(zero);
    expect(e.find((x) => x.id === "goal-getter")!.label).toBe("Achieve 1 goal");
    expect(e.find((x) => x.id === "hall-of-heroes")!.label).toBe("Collect 1 master character");
    expect(e.find((x) => x.id === "reflector")!.label).toBe("Finish 1 weekly review");
  });
  it("earned keys", () => {
    expect(earnedKeys(evaluateBadges({ ...zero, habitsCreated: 5 }))).toEqual(["gardener:1", "gardener:2"]);
  });
});
