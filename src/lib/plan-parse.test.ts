import { describe, expect, it } from "vitest";
import { autoPlace, freeSlots, parsePlanLine } from "./plan-parse";

describe("ranges that share am/pm", () => {
  it.each([
    ["Write 1:45-2:30pm", "13:45", "14:30"],
    ["Brunch 9:30-1pm", "09:30", "13:00"],
    ["Late 11:30-12:30pm", "11:30", "12:30"],
    ["Run 6:15-7am", "06:15", "07:00"],
    ["Sync 13:30-2:30pm", "13:30", "14:30"],
    ["Code 09:00-10:30", "09:00", "10:30"],
  ])("%s", (text, start, end) => expect(parsePlanLine(text)).toMatchObject({ startTime: start, endTime: end }));
});

describe("parsePlanLine", () => {
  const p = (s: string) => parsePlanLine(s);
  it("ranges with shared suffix", () => {
    expect(p("Gym 7-8am")).toEqual({ title: "Gym", startTime: "07:00", endTime: "08:00", minutes: 60 });
    expect(p("Meeting 3-4pm")).toMatchObject({ startTime: "15:00", endTime: "16:00" });
    expect(p("Lunch 11-1pm")).toMatchObject({ startTime: "11:00", endTime: "13:00" });
  });
  it("24h ranges and from/to", () => {
    expect(p("Standup 09:15-09:30")).toMatchObject({ title: "Standup", startTime: "09:15", endTime: "09:30", minutes: 15 });
    expect(p("Write from 9am to 11:30am")).toMatchObject({ title: "Write", startTime: "09:00", endTime: "11:30" });
  });
  it("start + duration", () => {
    expect(p("Call mom 3:30pm 30m")).toEqual({ title: "Call mom", startTime: "15:30", endTime: "16:00", minutes: 30 });
    expect(p("Deep work 9am 2h")).toMatchObject({ startTime: "09:00", endTime: "11:00", minutes: 120 });
    expect(p("Study at 7pm for 1h30")).toMatchObject({ title: "Study", startTime: "19:00", endTime: "20:30" });
  });
  it("start only defaults to an hour; 12am/12pm", () => {
    expect(p("Dentist 12pm")).toMatchObject({ startTime: "12:00", endTime: "13:00" });
    expect(p("Night owl 12am")).toMatchObject({ startTime: "00:00" });
    expect(p("Review 16:45")).toMatchObject({ startTime: "16:45", endTime: "17:45" });
  });
  it("duration only", () => {
    expect(p("Read 25m")).toEqual({ title: "Read", startTime: null, endTime: null, minutes: 25 });
    expect(p("Clean garage 1.5h")).toMatchObject({ minutes: 90, startTime: null });
  });
  it("never treats bare numbers as times", () => {
    expect(p("Read 20 pages")).toEqual({ title: "Read 20 pages", startTime: null, endTime: null, minutes: null });
    expect(p("Chapters 7-8")).toMatchObject({ title: "Chapters 7-8", startTime: null });
  });
});

describe("free slots & auto-place", () => {
  it("finds gaps between blocks", () => {
    expect(freeSlots([{ startTime: "09:00", endTime: "10:00" }, { startTime: "12:00", endTime: "13:00" }], "08:00", "14:00")).toEqual([
      [480, 540],
      [600, 720],
      [780, 840],
    ]);
  });
  it("respects notBefore and ignores tiny gaps", () => {
    expect(freeSlots([{ startTime: "10:00", endTime: "10:50" }], "08:00", "12:00", "10:40")).toEqual([[650, 720]]);
  });
  it("places items greedily with a buffer", () => {
    const placed = autoPlace([{ id: "a", minutes: 50 }, { id: "b", minutes: 30 }, { id: "c", minutes: 200 }], [[480, 600]]);
    expect(placed.map((x) => [x.id, x.startTime, x.endTime])).toEqual([
      ["a", "08:00", "08:50"],
      ["b", "09:00", "09:30"],
    ]);
  });
});
