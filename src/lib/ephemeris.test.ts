import { describe, expect, it } from "vitest";
import { geocentric, lightHours, phaseAngle, separation, sunTimes, throughLens, whereIs, type BodyId } from "./ephemeris";

const at = (s: string) => Date.parse(s);
const apart = (a: BodyId, b: BodyId, t: string) => separation(geocentric(a, at(t)), geocentric(b, at(t)));

describe("the solar system matches real events", () => {
  it("great conjunction of Jupiter and Saturn, 21 December 2020", () => expect(apart("jupiter", "saturn", "2020-12-21T18:00:00Z")).toBeLessThan(0.35));
  it("Jupiter opposite the Sun, 7 December 2024", () => expect(apart("jupiter", "sun", "2024-12-07T20:00:00Z")).toBeGreaterThan(178));
  it("Mars opposite the Sun, 16 January 2025", () => expect(apart("mars", "sun", "2025-01-16T03:00:00Z")).toBeGreaterThan(175));
  it("Venus furthest from the Sun, 10 January 2025 (47.2°)", () => expect(apart("venus", "sun", "2025-01-10T05:00:00Z")).toBeCloseTo(47.2, 0));
  it("Venus crossing the Sun, 6 June 2012", () => expect(apart("venus", "sun", "2012-06-06T01:30:00Z")).toBeLessThan(0.4));
  it("solar eclipse of 8 April 2024 and full moon of 25 January 2024", () => {
    expect(apart("moon", "sun", "2024-04-08T18:20:00Z")).toBeLessThan(1.2);
    expect(phaseAngle("moon", at("2024-01-25T17:54:00Z"))).toBeLessThan(8);
    expect(phaseAngle("moon", at("2024-01-11T11:57:00Z"))).toBeGreaterThan(170);
  });
  it("inner planets never stray far from the Sun", () => {
    for (let d = 0; d < 800; d += 9) {
      const t = at("2026-01-01T00:00:00Z") + d * 86_400_000;
      expect(separation(geocentric("mercury", t), geocentric("sun", t))).toBeLessThan(28.5);
      expect(separation(geocentric("venus", t), geocentric("sun", t))).toBeLessThan(48);
    }
  });
});

describe("the view from here", () => {
  const chennai = { lat: 13.08, lon: 80.27 };
  it("knows sunrise and sunset (Chennai, 26 December 2026: about 6:29 and 17:50)", () => {
    const { rise, set } = sunTimes(at("2026-12-26T00:00:00+05:30"), chennai);
    expect(Math.abs(rise - 6.5)).toBeLessThan(0.15);
    expect(Math.abs(set - 17.8)).toBeLessThan(0.15);
  });
  it("puts the winter noon sun high in the south", () => {
    const s = whereIs("sun", at("2026-12-21T12:07:00+05:30"), chennai);
    expect(s.alt).toBeCloseTo(53.5, 0);
    expect(Math.abs(s.az - 180)).toBeLessThan(4);
  });
  it("keeps clock and light in step, and the lens keeps order", () => {
    const t = { rise: 6.5, set: 17.8 };
    expect(lightHours(6.5, t)).toBeCloseTo(6.4);
    expect(lightHours(17.8, t)).toBeCloseTo(18.6);
    for (let h = 0.1; h < 24; h += 0.1) expect(lightHours(h, t)).toBeGreaterThan(lightHours(h - 0.1, t));
    expect(throughLens(10, 90).azimuth).toBeLessThan(throughLens(10, 180).azimuth);
    expect(throughLens(60, 180).elevation).toBeGreaterThan(throughLens(30, 180).elevation);
    expect(throughLens(-5, 180).elevation).toBeLessThan(0);
  });
});
