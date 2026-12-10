"use client";

import { useRef, useState } from "react";
import { Upload, FileSpreadsheet } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { localDateKey } from "@/lib/dates";
import { csvToImportRows, type ImportRow } from "@/lib/csv";
import { Button } from "@/components/ui/button";

const MAX_ROWS = 20000;

export function ImportData() {
  const inputRef = useRef<HTMLInputElement>(null);
  const utils = trpc.useUtils();
  const [preview, setPreview] = useState<{ name: string; rows: ImportRow[]; format: string; habits: string[]; errors: number } | null>(null);
  const importLogs = trpc.importer.logs.useMutation({
    onSuccess: (r) => {
      toast.success(`Imported ${r.imported.toLocaleString()} entries`, {
        description: `${r.habitsCreated} new habit${r.habitsCreated === 1 ? "" : "s"} created${r.skippedFuture ? ` · ${r.skippedFuture} future rows skipped` : ""}.`,
      });
      setPreview(null);
      void utils.invalidate();
    },
    onError: (e) => toast.error("Import failed", { description: e.message }),
  });

  const onFile = async (file: File) => {
    if (file.size > 5 * 1024 * 1024) return toast.error("File too large (max 5 MB)");
    const { rows, format, errors } = csvToImportRows(await file.text());
    if (rows.length === 0) {
      toast.error("No rows recognised", { description: "Expected columns habit,date,completed — or a Loop Habit Tracker Checkmarks.csv." });
      return;
    }
    setPreview({ name: file.name, rows: rows.slice(0, MAX_ROWS), format, habits: [...new Set(rows.map((r) => r.habit))], errors });
  };

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Bring your history from another app. Supports HabitFlow&apos;s CSV export, Loop Habit Tracker (<code className="text-xs">Checkmarks.csv</code>), or any CSV with <code className="text-xs">habit,date,completed</code> columns.
      </p>
      <input
        ref={inputRef}
        type="file"
        accept=".csv,text/csv"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void onFile(f);
          e.target.value = "";
        }}
      />
      {!preview ? (
        <Button variant="outline" onClick={() => inputRef.current?.click()}>
          <Upload className="w-4 h-4 mr-2" /> Import CSV
        </Button>
      ) : (
        <div className="rounded-xl border p-3 space-y-2 animate-scale-in">
          <p className="text-sm font-medium flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-primary" /> {preview.name}
          </p>
          <p className="text-xs text-muted-foreground">
            {preview.rows.length.toLocaleString()} entries · {preview.habits.length} habit{preview.habits.length === 1 ? "" : "s"} ({preview.format} format)
            {preview.errors ? ` · ${preview.errors} unreadable rows ignored` : ""}
          </p>
          <p className="text-xs text-muted-foreground truncate">{preview.habits.slice(0, 8).join(", ")}{preview.habits.length > 8 ? "…" : ""}</p>
          <p className="text-[11px] text-muted-foreground">Habits are matched by name; missing ones are created. Existing days are overwritten.</p>
          <div className="flex gap-2">
            <Button size="sm" disabled={importLogs.isPending} onClick={() => importLogs.mutate({ rows: preview.rows, todayKey: localDateKey() })}>
              {importLogs.isPending ? "Importing…" : "Import"}
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setPreview(null)}>Cancel</Button>
          </div>
        </div>
      )}
    </div>
  );
}
