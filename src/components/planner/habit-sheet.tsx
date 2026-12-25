"use client";

import { useState } from "react";
import { Coffee, Droplet, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { statusOf, type LogStatus } from "@/hooks/use-habit-actions";
import type { HabitBlock } from "@/hooks/use-day-plan";

/** Water, rest or move a habit from the timeline. */
export function HabitSheet({ block, isToday, onClose, onSet, onTime }: { block: HabitBlock | null; isToday: boolean; onClose: () => void; onSet: (s: LogStatus) => void; onTime: (time: string | null, everyDay: boolean) => void }) {
  const [time, setTime] = useState("");
  const [forId, setForId] = useState<string | null>(null);
  if (block && block.habit.id !== forId) {
    setForId(block.habit.id);
    setTime(block.startTime ?? "");
  }
  const status = block ? statusOf(block.habit) : "none";
  return (
    <Sheet open={!!block} onOpenChange={(o) => !o && (setForId(null), onClose())} title={block?.habit.title ?? "Habit"} description={block?.habit.cue ?? undefined}>
      {block && (
        <div className="space-y-4">
          {isToday && (
            <div className="flex gap-2">
              {status === "done" || status === "skipped" ? (
                <Button variant="outline" className="flex-1 rounded-xl" onClick={() => onSet("none")}><Undo2 className="w-4 h-4 mr-1.5" /> {status === "done" ? "Watered" : "Resting"} · undo</Button>
              ) : (
                <>
                  <Button className="flex-1 rounded-xl bg-sky-600 hover:bg-sky-700 text-white" onClick={() => onSet("done")}><Droplet className="w-4 h-4 mr-1.5" fill="currentColor" /> Water</Button>
                  <Button variant="outline" className="rounded-xl" onClick={() => onSet("skipped")}><Coffee className="w-4 h-4 mr-1.5" /> Rest today</Button>
                </>
              )}
            </div>
          )}
          <div className="space-y-2">
            <label className="text-xs text-muted-foreground block space-y-1">Time<input type="time" value={time} onChange={(e) => setTime(e.target.value)} className="w-full h-10 px-3 rounded-xl border bg-background text-sm text-foreground" /></label>
            <div className="flex gap-2">
              <Button variant="outline" className="flex-1 rounded-xl" disabled={!time} onClick={() => onTime(time, false)}>Just this day</Button>
              <Button variant="outline" className="flex-1 rounded-xl" disabled={!time} onClick={() => onTime(time, true)}>Every time</Button>
            </div>
            {block.movedToday && <button type="button" onClick={() => onTime(null, false)} className="text-xs text-primary hover:underline">Put it back to {block.habit.scheduledTime ?? "no fixed time"}</button>}
          </div>
        </div>
      )}
    </Sheet>
  );
}
