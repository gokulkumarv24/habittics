import { describe, expect, it } from "vitest";
import { moodFor, overcast } from "./island-mood";

const spread = (c: string) => {
  const v = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
  return Math.max(...v) - Math.min(...v);
};

describe("overcast", () => {
  it("turns a clear noon grey and dim, at every hour and with valid colours", () => {
    for (let h = 0; h < 24; h += 1.5) {
      const clear = moodFor(h, "summer"), grey = overcast(clear);
      expect(grey.sunPower).toBeLessThan(clear.sunPower);
      for (const k of ["top", "horizon", "sun", "fill", "bounce", "shallow", "deep"] as const) expect(grey[k]).toMatch(/^#[0-9a-f]{6}$/);
      expect(spread(grey.top)).toBeLessThan(spread(clear.top));
      expect(spread(grey.deep)).toBeLessThan(spread(clear.deep));
    }
  });
});
