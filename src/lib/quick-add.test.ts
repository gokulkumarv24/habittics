import { describe, expect, it } from "vitest";
import { parseQuickAdd } from "./quick-add";

const TODAY = "2026-12-11"; // a Friday

describe("parseQuickAdd", () => {
  it("parses a full sentence", () => {
    const r = parseQuickAdd("Finish report tomorrow !high #work @Promotion ~3 !!", TODAY);
    expect(r).toEqual({
      title: "Finish report",
      dueKey: "2026-12-12",
      priority: 3,
      urgent: true,
      important: false,
      tags: ["work"],
      goalQuery: "Promotion",
      points: 3,
      recurrence: null,
    });
  });

  it("plain text stays a title", () => {
    expect(parseQuickAdd("Buy milk", TODAY).title).toBe("Buy milk");
    expect(parseQuickAdd("Buy milk", TODAY).dueKey).toBeNull();
  });

  it("weekday names resolve to the next occurrence, including today", () => {
    expect(parseQuickAdd("Call mom monday", TODAY).dueKey).toBe("2026-12-14");
    expect(parseQuickAdd("Call mom friday", TODAY).dueKey).toBe("2026-12-11");
    expect(parseQuickAdd("Gym on wed", TODAY).dueKey).toBe("2026-12-16");
  });

  it("relative and explicit dates", () => {
    expect(parseQuickAdd("x in 3 days", TODAY).dueKey).toBe("2026-12-14");
    expect(parseQuickAdd("x in 2 weeks", TODAY).dueKey).toBe("2026-12-25");
    expect(parseQuickAdd("x next week", TODAY).dueKey).toBe("2026-12-14");
    expect(parseQuickAdd("x 2027-01-05", TODAY).dueKey).toBe("2027-01-05");
    expect(parseQuickAdd("x 24/12", TODAY).dueKey).toBe("2026-12-24");
    expect(parseQuickAdd("x 05/01", TODAY).dueKey).toBe("2027-01-05");
  });

  it("todoist-style priorities and matrix flags", () => {
    expect(parseQuickAdd("a p1", TODAY).priority).toBe(3);
    expect(parseQuickAdd("a p3", TODAY).priority).toBe(1);
    expect(parseQuickAdd("a !2", TODAY).priority).toBe(2);
    const r = parseQuickAdd("Plan Q1 * !urgent", TODAY);
    expect(r.important).toBe(true);
    expect(r.urgent).toBe(true);
    expect(r.title).toBe("Plan Q1");
  });

  it("multi-word goal names stop at the next token", () => {
    const r = parseQuickAdd("Run 5k @Get Fit tomorrow #health", TODAY);
    expect(r.goalQuery).toBe("Get Fit");
    expect(r.dueKey).toBe("2026-12-12");
    expect(r.tags).toEqual(["health"]);
    expect(r.title).toBe("Run 5k");
  });

  it("recurring tasks get a rule and a first due date", () => {
    const r = parseQuickAdd("Gym every mon and thu #health", TODAY);
    expect(r.recurrence).toBe("weekly:1,4");
    expect(r.dueKey).toBe("2026-12-14");
    expect(r.title).toBe("Gym");
    expect(parseQuickAdd("Journal daily", TODAY).dueKey).toBe(TODAY);
  });

  it("does not eat words that merely contain weekday letters", () => {
    expect(parseQuickAdd("Monitor sunlight", TODAY).dueKey).toBeNull();
    expect(parseQuickAdd("Monitor sunlight", TODAY).title).toBe("Monitor sunlight");
  });
});
