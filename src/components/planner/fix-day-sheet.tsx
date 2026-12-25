"use client";

import { useMemo, useState } from "react";
import { ArrowRight, Sunrise } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { repairDay, type Move } from "@/lib/plan-day";
import type { PlanItem } from "@/hooks/use-day-plan";

/** Shows the repaired day before anything changes; nothing moves without a yes. */
export function FixDaySheet({ open, onClose, items, now, busy, top, onApply }: { open: boolean; onClose: () => void; items: PlanItem[]; now: number; busy: { startTime: string; endTime: string }[]; top: Set<string>; onApply: (moves: Move[], tomorrow: string[]) => void }) {
  const [tomorrow, setTomorrow] = useState<Record<string, boolean>>({});
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const fix = useMemo(() => repairDay(items, now, { busy, top }), [open, items]);
  const byId = new Map(items.map((i) => [i.id, i]));
  const late = [...fix.moves.map((m) => m.id), ...fix.overflow];
  const goes = (id: string) => tomorrow[id] ?? fix.overflow.includes(id);
  const moves = fix.moves.filter((m) => !goes(m.id));
  const leaving = late.filter(goes);
  const close = () => (setTomorrow({}), onClose());

  return (
    <Sheet open={open} onOpenChange={(o) => !o && close()} title="Fix my day" description="Blocks still ahead stay where they are.">
      <ul className="space-y-2">
        {late.map((id) => {
          const item = byId.get(id), m = fix.moves.find((x) => x.id === id);
          if (!item) return null;
          const off = goes(id);
          return (
            <li key={id} className="flex items-center gap-3 rounded-xl border p-3">
              <span className="w-1.5 self-stretch rounded-full" style={{ backgroundColor: item.color }} />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold truncate">{item.title}</p>
                <p className="text-xs text-muted-foreground flex flex-wrap items-center gap-1">
                  {item.startTime} <ArrowRight className="w-3 h-3" />
                  {off ? <span>tomorrow{m ? "" : ", no room left today"}</span> : m ? <b className="text-primary">{m.startTime}–{m.endTime}{m.shortened && " (shorter)"}</b> : <span>stays as it is</span>}
                </p>
              </div>
              <button type="button" aria-pressed={off} onClick={() => setTomorrow({ ...tomorrow, [id]: !off })} className={cn("h-9 px-2.5 rounded-lg border text-xs font-medium flex items-center gap-1", off ? "bg-muted" : "hover:bg-muted")}>
                <Sunrise className="w-3.5 h-3.5" /> Tomorrow
              </button>
            </li>
          );
        })}
      </ul>
      <Button className="w-full mt-4 rounded-xl h-11" disabled={!moves.length && !leaving.length} onClick={() => (onApply(moves, leaving), close())}>
        {moves.length ? `Move ${moves.length} into today` : "Clear today"}{leaving.length ? `${moves.length ? ", " : " and move "}${leaving.length} to tomorrow` : ""}
      </Button>
    </Sheet>
  );
}
