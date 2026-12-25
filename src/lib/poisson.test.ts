import { describe, expect, it } from "vitest";
import { poissonDisk } from "./poisson";

describe("poisson-disk sampling", () => {
  it("never puts points closer than their gap, stays inside, and repeats exactly", () => {
    const o = { radius: 10, count: 400, gap: () => 0.6, seed: 3 };
    const p = poissonDisk(o);
    expect(p.length).toBeGreaterThan(300);
    for (let i = 0; i < p.length; i++) {
      expect(Math.hypot(p[i].x, p[i].z)).toBeLessThan(10);
      for (let j = i + 1; j < p.length; j++) expect(Math.hypot(p[i].x - p[j].x, p[i].z - p[j].z)).toBeGreaterThanOrEqual(0.6);
    }
    expect(poissonDisk(o)).toEqual(p);
  });
  it("leaves forbidden areas empty", () => {
    expect(poissonDisk({ radius: 8, count: 300, gap: (x) => (x > 0 ? 0.5 : 0) }).every((p) => p.x > 0)).toBe(true);
  });
});
