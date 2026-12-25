import { describe, expect, it } from "vitest";
import { SEASONS } from "@/lib/season";
import { mixHex, moodFor } from "@/lib/island-mood";
import { autoCeiling, settingsFor, govern, governorStart, MIN_SCALE, nextScale, startingQuality, typicalFps, type GovernorState } from "./quality";

const run = (s: GovernorState, fps: number, windows: number) => {
  for (let i = 0; i < windows; i++) s = govern(s, fps);
  return s;
};

describe("quality governor", () => {
  it("starts on medium unless the device is clearly weak", () => {
    expect(startingQuality({ coarse: true, memory: 4, cores: 8 })).toBe("medium");
    expect(startingQuality({ coarse: true, memory: 2, cores: 8 })).toBe("low");
    expect(startingQuality({ coarse: true, memory: 8, cores: 4 })).toBe("low");
    expect(startingQuality({ coarse: true, memory: 8, cores: 8 })).toBe("medium");
    expect(startingQuality({ coarse: false, memory: 8, cores: 12 })).toBe("medium");
  });
  it("lets only strong phones try high on their own", () => {
    expect(autoCeiling({ touch: true, memory: 8, cores: 8 })).toBe("high");
    expect(autoCeiling({ touch: true, memory: 4, cores: 8 })).toBe("medium");
    expect(autoCeiling({ touch: true, apple: true })).toBe("high");
    expect(settingsFor("high", true).shadowMap).toBeLessThan(settingsFor("high", false).shadowMap);
  });
  it("ignores a single hiccup, drops when it stays slow, and climbs back", () => {
    let s = run(governorStart("medium"), 38, 2);
    expect(run(s, 60, 1).tier).toBe("medium");
    s = run(governorStart("medium"), 38, 3);
    expect(s.tier).toBe("low");
    expect(run(governorStart("high"), 20, 1).tier).toBe("medium");
    expect(run(s, 60, 4).tier).toBe("low");
    expect(run(s, 60, 16).tier).toBe("medium");
  });
  it("gives up on a tier that failed twice, so it never flickers", () => {
    let s = governorStart("medium");
    s = run(run(run(s, 38, 3), 60, 16), 38, 3);
    expect(s.tier).toBe("low");
    expect(run(s, 60, 500).tier).toBe("low");
  });
  it("measures the typical frame, not the hiccups", () => {
    const smooth = Array(170).fill(1 / 60);
    expect(typicalFps([...smooth, 0.4, 0.4, 0.4, 0.3])).toBeCloseTo(60);
    expect(typicalFps(Array(90).fill(1 / 30))).toBeCloseTo(30);
  });
  it("shrinks the picture a little before giving up a tier, and never below the limit", () => {
    expect(nextScale(0.85, 60)).toBe(0.85);
    expect(nextScale(0.85, 50)).toBeCloseTo(0.77);
    expect(nextScale(0.85, 30)).toBeCloseTo(0.68);
    expect(nextScale(0.63, 20)).toBe(MIN_SCALE);
  });
  it("doesn't settle for a choppy high tier when medium would be smooth", () => {
    expect(run(governorStart("high"), 50, 2).tier).toBe("medium");
    expect(run(governorStart("medium"), 50, 20).tier).toBe("medium");
  });
  it("respects the ceiling", () => {
    let s = governorStart("medium");
    for (let i = 0; i < 50; i++) s = govern(s, 120, "medium");
    expect(s.tier).toBe("medium");
  });
});

describe("mood of the day", () => {
  const light = (c: string) => [1, 3, 5].reduce((s, i) => s + parseInt(c.slice(i, i + 2), 16), 0);
  it("is always a valid colour and changes smoothly", () => {
    for (const season of SEASONS)
      for (let h = 0; h < 24; h += 0.25) {
        const a = moodFor(h, season), b = moodFor(h + 0.1, season);
        for (const v of [a.top, a.horizon, a.sun, a.fill, a.deep]) expect(v).toMatch(/^#[0-9a-f]{6}$/);
        expect(Math.abs(light(a.horizon) - light(b.horizon))).toBeLessThan(90);
      }
  });
  it("is bright by day and dark by night", () => {
    expect(light(moodFor(12, "summer").top)).toBeGreaterThan(light(moodFor(1, "summer").top) * 3);
    expect(mixHex("#000000", "#ffffff", 0.5)).toBe("#808080");
  });
});
