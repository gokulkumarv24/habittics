import { describe, expect, it } from "vitest";
import { accumulate, clampDelta, FIXED_STEP } from "./loop";
import { nearest, resolveCollisions, SpatialGrid } from "../systems/colliders";

describe("fixed-step loop", () => {
  it("clamps huge frame gaps", () => {
    expect(clampDelta(3)).toBe(0.05);
    expect(clampDelta(-1)).toBe(0);
  });
  it("runs whole fixed steps and keeps the remainder for interpolation", () => {
    const r = accumulate(0, FIXED_STEP * 2.5);
    expect(r.steps).toBe(2);
    expect(r.alpha).toBeCloseTo(0.5, 5);
  });
  it("is frame-rate independent: one second = 60 steps at 60 Hz or 144 Hz", () => {
    const run = (hz: number) => {
      let acc = 0, steps = 0;
      for (let i = 0; i < hz; i++) {
        const r = accumulate(acc, 1 / hz);
        acc = r.accumulator;
        steps += r.steps;
      }
      return steps;
    };
    expect(Math.abs(run(60) - 60)).toBeLessThanOrEqual(1);
    expect(Math.abs(run(144) - 60)).toBeLessThanOrEqual(1);
  });
});

describe("collisions", () => {
  const grid = new SpatialGrid(2);
  grid.insert({ id: "tree", x: 0, z: 0, r: 0.5 });
  grid.insert({ id: "rock", x: 5, z: 5, r: 1 });
  it("pushes the player out of an obstacle", () => {
    const [x, z] = resolveCollisions(0.2, 0, 0.3, grid);
    expect(Math.hypot(x, z)).toBeCloseTo(0.8, 5);
  });
  it("leaves free movement untouched", () => {
    expect(resolveCollisions(2.5, -2, 0.3, grid)).toEqual([2.5, -2]);
  });
  it("grid only returns nearby candidates", () => {
    expect(grid.query(0, 0, 0.5).map((c) => c.id)).toEqual(["tree"]);
  });
  it("finds the nearest interactable in reach", () => {
    const items = [{ id: "a", x: 1, z: 0, r: 0.5 }, { id: "b", x: 3, z: 0, r: 0.5 }];
    expect(nearest(0, 0, 1, items)?.id).toBe("a");
    expect(nearest(10, 10, 1, items)).toBeNull();
  });
});
