import { describe, expect, it } from "vitest";
import { extractRecurrence, firstOccurrence, isValidRule, nextOccurrence, ruleLabel } from "./recurrence";

// 2026-12-11 is a Friday
describe("recurrence", () => {
  it("validates rules", () => {
    expect(isValidRule("daily")).toBe(true);
    expect(isValidRule("weekly:1,3")).toBe(true);
    expect(isValidRule("monthly:31")).toBe(true);
    expect(isValidRule("every:3")).toBe(true);
    expect(isValidRule("weekly:7")).toBe(false);
    expect(isValidRule("monthly:0")).toBe(false);
    expect(isValidRule("every:1")).toBe(false);
  });

  it("computes the next occurrence", () => {
    expect(nextOccurrence("daily", "2026-12-11")).toBe("2026-12-12");
    expect(nextOccurrence("weekdays", "2026-12-11")).toBe("2026-12-14"); // Fri → Mon
    expect(nextOccurrence("weekly:1,3", "2026-12-14")).toBe("2026-12-16"); // Mon → Wed
    expect(nextOccurrence("weekly:5", "2026-12-11")).toBe("2026-12-18");
    expect(nextOccurrence("every:3", "2026-12-11")).toBe("2026-12-14");
    expect(nextOccurrence("monthly:15", "2026-12-11")).toBe("2026-12-15");
    expect(nextOccurrence("monthly:15", "2026-12-15")).toBe("2027-01-15");
    expect(nextOccurrence("monthly:31", "2027-01-31")).toBe("2027-02-28"); // clamps short months
    expect(nextOccurrence("monthly:31", "2027-02-28")).toBe("2027-03-31");
  });

  it("first occurrence includes the start day", () => {
    expect(firstOccurrence("weekly:5", "2026-12-11")).toBe("2026-12-11");
    expect(firstOccurrence("weekdays", "2026-12-12")).toBe("2026-12-14");
  });

  it("parses phrases out of quick-add text", () => {
    expect(extractRecurrence("Water plants every day", "2026-12-11")).toEqual({ rule: "daily", rest: "Water plants" });
    expect(extractRecurrence("Standup weekdays #work", "2026-12-11")).toEqual({ rule: "weekdays", rest: "Standup #work" });
    expect(extractRecurrence("Gym every mon, wed and fri", "2026-12-11").rule).toBe("weekly:1,3,5");
    expect(extractRecurrence("Review weekly", "2026-12-11").rule).toBe("weekly:5");
    expect(extractRecurrence("Pay rent monthly", "2026-12-11").rule).toBe("monthly:11");
    expect(extractRecurrence("Backup every 3 days", "2026-12-11").rule).toBe("every:3");
    expect(extractRecurrence("Buy milk", "2026-12-11")).toEqual({ rule: null, rest: "Buy milk" });
  });

  it("labels rules", () => {
    expect(ruleLabel("weekly:1,3")).toBe("Every Mon, Wed");
    expect(ruleLabel("monthly:22")).toBe("Monthly on the 22nd");
    expect(ruleLabel("every:5")).toBe("Every 5 days");
  });
});
