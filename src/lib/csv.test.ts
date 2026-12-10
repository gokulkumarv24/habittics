import { describe, expect, it } from "vitest";
import { csvToImportRows, parseCsv } from "./csv";

describe("csv", () => {
  it("parses quoted fields", () => {
    expect(parseCsv('a,"b, c","d ""q"""\r\n1,2,3\n')).toEqual([
      ["a", "b, c", 'd "q"'],
      ["1", "2", "3"],
    ]);
  });

  it("reads HabitFlow's long export format", () => {
    const { rows, format } = csvToImportRows(
      "habit,category,date,completed,value,note\nRead,Learning,2026-12-01,true,20,\nRead,Learning,2026-12-02,false,0,"
    );
    expect(format).toBe("long");
    expect(rows).toEqual([
      { habit: "Read", dateKey: "2026-12-01", completed: true, value: 20 },
      { habit: "Read", dateKey: "2026-12-02", completed: false, value: 0 },
    ]);
  });

  it("reads Loop's wide checkmarks format", () => {
    const { rows, format } = csvToImportRows("Date,Meditate,Run\n2026-12-02,2,0\n2026-12-01,-1,2\n");
    expect(format).toBe("wide");
    expect(rows).toEqual([
      { habit: "Meditate", dateKey: "2026-12-02", completed: true },
      { habit: "Run", dateKey: "2026-12-02", completed: false },
      { habit: "Run", dateKey: "2026-12-01", completed: true },
    ]);
  });
});
