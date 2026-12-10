import { describe, expect, it } from "vitest";
import { computeXp, levelForXp, levelProgress, xpForLevel, isSpeciesUnlocked } from "./garden";

describe("garden xp", () => {
  it("level thresholds grow by 100 each level", () => {
    expect(xpForLevel(1)).toBe(0);
    expect(xpForLevel(2)).toBe(100);
    expect(xpForLevel(3)).toBe(300);
    expect(xpForLevel(4)).toBe(600);
  });

  it("maps xp to levels at the boundaries", () => {
    expect(levelForXp(0)).toBe(1);
    expect(levelForXp(99)).toBe(1);
    expect(levelForXp(100)).toBe(2);
    expect(levelForXp(299)).toBe(2);
    expect(levelForXp(300)).toBe(3);
  });

  it("computes xp from activity", () => {
    expect(
      computeXp({ completions: 3, checkIns: 2, reviews: 1, focusMinutes: 52, milestones: 1 })
    ).toBe(30 + 10 + 25 + 10 + 50);
  });

  it("reports progress within the level", () => {
    const p = levelProgress(150);
    expect(p.level).toBe(2);
    expect(p.intoLevel).toBe(50);
    expect(p.levelSize).toBe(200);
    expect(p.pct).toBe(25);
  });

  it("locks species by level", () => {
    expect(isSpeciesUnlocked("sprout", 1)).toBe(true);
    expect(isSpeciesUnlocked("sunflower", 4)).toBe(false);
    expect(isSpeciesUnlocked("sunflower", 5)).toBe(true);
    expect(isSpeciesUnlocked("nope", 99)).toBe(false);
  });
});
