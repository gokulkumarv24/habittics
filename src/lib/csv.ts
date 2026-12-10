/** Minimal RFC-4180 CSV parser (quotes, escaped quotes, CRLF). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (inQuotes) {
      if (c === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((f) => f.trim() !== ""));
}

export interface ImportRow {
  habit: string;
  dateKey: string;
  completed: boolean;
  value?: number;
}

const TRUTHY = new Set(["1", "2", "true", "yes", "y", "done", "x", "✓", "completed"]);

function normalizeDate(raw: string): string | null {
  const s = raw.trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/); // dd/mm/yyyy
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return null;
}

/**
 * Accepts two layouts:
 *  - long:  habit,date,completed[,value]   (HabitFlow's own export, most apps)
 *  - wide:  Date,<Habit A>,<Habit B>,...   (Loop Habit Tracker "Checkmarks.csv";
 *           Loop uses 2 = done, 0 = not done, -1 = unknown)
 */
export function csvToImportRows(text: string): { rows: ImportRow[]; format: "long" | "wide"; errors: number } {
  const table = parseCsv(text);
  if (table.length < 2) return { rows: [], format: "long", errors: 0 };
  const header = table[0].map((h) => h.trim().toLowerCase());
  const rows: ImportRow[] = [];
  let errors = 0;

  const habitCol = header.findIndex((h) => ["habit", "habit name", "name", "title"].includes(h));
  const dateCol = header.findIndex((h) => h === "date" || h === "day");

  if (habitCol >= 0 && dateCol >= 0) {
    const doneCol = header.findIndex((h) => ["completed", "done", "status", "check"].includes(h));
    const valueCol = header.findIndex((h) => ["value", "amount", "count", "minutes"].includes(h));
    for (const r of table.slice(1)) {
      const dateKey = normalizeDate(r[dateCol] ?? "");
      const habit = (r[habitCol] ?? "").trim();
      if (!dateKey || !habit) {
        errors++;
        continue;
      }
      const value = valueCol >= 0 ? parseInt(r[valueCol] ?? "", 10) : NaN;
      const completed = doneCol >= 0 ? TRUTHY.has((r[doneCol] ?? "").trim().toLowerCase()) : true;
      rows.push({ habit: habit.slice(0, 100), dateKey, completed, value: Number.isFinite(value) ? Math.max(0, value) : undefined });
    }
    return { rows, format: "long", errors };
  }

  if (dateCol === 0) {
    const habits = table[0].slice(1).map((h) => h.trim());
    for (const r of table.slice(1)) {
      const dateKey = normalizeDate(r[0] ?? "");
      if (!dateKey) {
        errors++;
        continue;
      }
      habits.forEach((habit, i) => {
        const cell = (r[i + 1] ?? "").trim().toLowerCase();
        if (!habit || cell === "" || cell === "-1") return;
        rows.push({ habit: habit.slice(0, 100), dateKey, completed: TRUTHY.has(cell) });
      });
    }
    return { rows, format: "wide", errors };
  }

  return { rows: [], format: "long", errors: table.length - 1 };
}
