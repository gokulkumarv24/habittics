import { describe, expect, it } from "vitest";
import { extendBlock, learnFrom, nowAndNext, repairDay, repeatsOn, type PlanBlock } from "./plan-day";

const b = (id: string, startTime: string | null, endTime: string | null, extra: Partial<PlanBlock> = {}): PlanBlock => ({ id, startTime, endTime, completed: false, ...extra });
const at = (h: number, m = 0) => h * 60 + m;

describe("now and next", () => {
  const day = [b("gym", "07:00", "08:00"), b("work", "09:00", "11:00"), b("lunch", "12:00", "13:00"), b("any", null, null), b("done", "08:00", "08:30", { completed: true })];
  it("finds the current, next and late blocks", () => {
    const r = nowAndNext(day, at(9, 30));
    expect([r.current?.id, r.next?.id, r.late.map((x) => x.id)]).toEqual(["work", "lunch", ["gym"]]);
  });
  it("handles gaps and the end of the day", () => {
    expect(nowAndNext(day, at(11, 30)).current).toBeNull();
    expect(nowAndNext(day, at(20)).next).toBeNull();
    expect(nowAndNext([], at(9))).toEqual({ current: null, next: null, late: [] });
  });
});

describe("+15 minutes", () => {
  it("pushes only what it runs into, and stops at a gap", () => {
    const m = extendBlock([b("a", "09:00", "10:00"), b("b", "10:00", "10:30"), b("c", "10:35", "11:00"), b("d", "14:00", "15:00")], "a", 15);
    expect(m.map((x) => [x.id, x.startTime, x.endTime])).toEqual([["a", "09:00", "10:15"], ["b", "10:15", "10:45"], ["c", "10:45", "11:10"]]);
  });
  it("leaves finished and parallel blocks alone, and never passes midnight", () => {
    expect(extendBlock([b("a", "09:00", "10:00"), b("x", "09:30", "10:30"), b("d", "10:00", "11:00", { completed: true })], "a", 15)).toHaveLength(1);
    const late = extendBlock([b("a", "22:00", "23:30"), b("b", "23:30", "23:50")], "a", 15);
    expect(late).toEqual([{ id: "a", startTime: "22:00", endTime: "23:45" }]);
  });
});

describe("fix my day", () => {
  it("moves missed blocks into free time without touching what's ahead", () => {
    const r = repairDay([b("gym", "07:00", "08:00"), b("meeting", "15:00", "16:00")], at(14, 2));
    expect(r).toEqual({ moves: [{ id: "gym", startTime: "16:00", endTime: "17:00", shortened: false }], overflow: [] });
  });
  it("lets important blocks choose first and sends the rest to overflow", () => {
    const r = repairDay([b("low", "08:00", "10:00"), b("urgent", "10:00", "12:00", { priority: 2 }), b("star", "12:00", "13:00")], at(18, 50), { top: new Set(["star"]) });
    expect(r.moves.map((m) => m.id)).toEqual(["star", "urgent"]);
    expect(r.moves[1].shortened).toBe(true);
    expect(r.overflow).toEqual(["low"]);
  });
  it("respects habit times and gives everything to tomorrow late at night", () => {
    expect(repairDay([b("a", "08:00", "09:00")], at(10, 55), { busy: [{ startTime: "11:00", endTime: "11:30" }] }).moves[0].startTime).toBe("11:30");
    expect(repairDay([b("a", "08:00", "09:00")], at(23, 50)).overflow).toEqual(["a"]);
  });
  it("never overlaps anything it places", () => {
    const blocks = Array.from({ length: 12 }, (_, i) => b(`m${i}`, `${String(7 + (i % 5)).padStart(2, "0")}:00`, `${String(8 + (i % 5)).padStart(2, "0")}:00`)).concat(b("fixed", "17:00", "18:00"));
    const all = [...repairDay(blocks, at(13)).moves, { startTime: "17:00", endTime: "18:00" }].sort((x, y) => x.startTime.localeCompare(y.startTime));
    for (let i = 1; i < all.length; i++) expect(all[i].startTime >= all[i - 1].endTime).toBe(true);
  });
});

describe("repeats", () => {
  it("matches each rule", () => {
    expect(repeatsOn("weekly:1,3,5", "2026-12-21", "2026-12-25")).toBe(true); // Friday
    expect(repeatsOn("weekly:1,3,5", "2026-12-21", "2026-12-24")).toBe(false);
    expect(repeatsOn("weekdays", "2026-12-21", "2026-12-26")).toBe(false);
    expect(repeatsOn("every:3", "2026-12-21", "2026-12-27")).toBe(true);
    expect(repeatsOn("every:3", "2026-12-21", "2026-12-26")).toBe(false);
    expect(repeatsOn("monthly:31", "2026-01-31", "2026-02-28")).toBe(true);
    expect(repeatsOn("daily", "2026-12-21", "2026-12-20")).toBe(false);
  });
});

describe("plan and reality", () => {
  it("advises only with three samples and a clear difference", () => {
    const row = (title: string, planned: number, focused: number) => ({ title, planned, focused });
    const r = learnFrom([row("Deep work", 60, 82), row("deep  work", 60, 78), row("Deep work", 60, 90), row("Email", 30, 33), row("Email", 30, 30), row("Email", 30, 28), row("Once", 60, 20), row("Skipped", 60, 0)]);
    expect(r.items[0]).toMatchObject({ title: "Deep work", count: 3, suggest: 80 });
    expect(r.items.find((i) => i.title === "Email")?.suggest).toBeNull();
    expect(r.items.find((i) => i.title === "Once")?.suggest).toBeNull();
    expect(learnFrom([]).ratio).toBeNull();
  });
});
