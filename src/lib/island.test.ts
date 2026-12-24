import { describe, expect, it } from "vitest";
import { habitPositions, islandHeight, islandRadiusFor, noise2, ringPositions, skyFor, unlockedDecorations, weekConsistency } from "./island";

describe("island world rules", () => {
  it("noise is deterministic and bounded", () => {
    expect(noise2(1.3, 4.7)).toBe(noise2(1.3, 4.7));
    for (let i = 0; i < 50; i++) {
      const n = noise2(i * 0.37, i * 0.91);
      expect(n).toBeGreaterThanOrEqual(0);
      expect(n).toBeLessThanOrEqual(1);
    }
  });

  it("is land in the middle and sea beyond the rim", () => {
    expect(islandHeight(0, 0, 10)).toBeGreaterThan(0.8);
    expect(islandHeight(13, 0, 10)).toBeLessThan(0);
  });

  it("places habits inside the island without stacking", () => {
    const pts = habitPositions(12, 10);
    expect(pts).toHaveLength(12);
    for (const [x, z] of pts) expect(Math.hypot(x, z)).toBeLessThan(10 * 0.7);
    for (let i = 0; i < pts.length; i++)
      for (let j = i + 1; j < pts.length; j++) expect(Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1])).toBeGreaterThan(1);
  });

  it("rings, growth and unlocks", () => {
    const ring = ringPositions(4, 5);
    expect(ring[0][0]).toBeCloseTo(5);
    expect(ring[1][1]).toBeCloseTo(5);
    expect(islandRadiusFor(1)).toBe(9);
    expect(islandRadiusFor(50)).toBe(16);
    expect(unlockedDecorations(1)).toEqual([]);
    expect(unlockedDecorations(6)).toEqual(["lanterns", "dock", "windmill"]);
  });

  it("completing something today never lowers the week's consistency", () => {
    const week = (completed: number) => [
      { dateKey: "2026-12-21", total: 9, completed: 8 },
      { dateKey: "2026-12-22", total: 9, completed: completed },
      { dateKey: "2026-12-23", total: 9, completed: 0 }, // future
    ];
    let last = weekConsistency(week(0), "2026-12-22")!;
    expect(last).toBe(89);
    for (let i = 1; i <= 9; i++) {
      const next = weekConsistency(week(i), "2026-12-22")!;
      expect(next).toBeGreaterThanOrEqual(last);
      last = next;
    }
    expect(weekConsistency([], "2026-12-22")).toBeNull();
  });

  it("sky follows the clock", () => {
    expect(skyFor(3).phase).toBe("night");
    expect(skyFor(7).phase).toBe("dawn");
    expect(skyFor(12).phase).toBe("day");
    expect(skyFor(12).sun[1]).toBeGreaterThan(25);
    expect(skyFor(19).phase).toBe("dusk");
    expect(skyFor(23).sun[1]).toBeLessThanOrEqual(0);
  });
});
