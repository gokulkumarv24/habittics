"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Clock, Play, Plus, Timer, Wrench } from "lucide-react";
import { cn } from "@/lib/utils";
import { haptic } from "@/lib/haptics";
import { toHHmm } from "@/lib/plan-parse";
import { endOf, extendBlock, nowAndNext, startOf, type Move } from "@/lib/plan-day";
import type { PlanItem } from "@/hooks/use-day-plan";
import { useFocusStore } from "@/components/focus/focus-store";

/** Minutes since midnight, kept fresh. */
export function useNowMinutes() {
  const read = () => new Date().getHours() * 60 + new Date().getMinutes();
  const [now, setNow] = useState(read);
  useEffect(() => {
    const id = setInterval(() => setNow(read()), 15_000);
    return () => clearInterval(id);
  }, []);
  return now;
}

export const spell = (mins: number) => (mins < 60 ? `${mins} min` : `${Math.floor(mins / 60)}h${mins % 60 ? ` ${mins % 60}m` : ""}`);

/** What to do right now, what comes next, and a way back when the day slipped. */
export function NowCard({ items, now, onDone, onMove, onFix }: { items: PlanItem[]; now: number; onDone: (id: string) => void; onMove: (moves: Move[]) => void; onFix: () => void }) {
  const router = useRouter();
  const timer = useFocusStore();
  const busy = timer.status === "running" || timer.status === "paused";
  const { current, next, late } = nowAndNext(items, now);
  if (!current && !next && !late.length) return null;

  const focus = (b: PlanItem) => {
    if (!busy) {
      // Until the block ends; a block started early or late gets its full length
      const left = b === current ? endOf(b) - now : endOf(b) - startOf(b);
      timer.start({ minutes: Math.min(180, Math.max(5, left)), planItemId: b.id, taskId: b.taskId, label: b.title.slice(0, 100) });
      haptic("tap");
    }
    router.push("/focus");
  };
  const btn = "h-10 px-3 rounded-xl text-sm font-semibold flex items-center gap-1.5";
  const show = current ?? null;
  const length = show ? endOf(show) - startOf(show) : 0;

  return (
    <section aria-label="Right now" data-testid="now-card" className="rounded-2xl border bg-card shadow-card overflow-hidden">
      {show ? (
        <div className="p-4" style={{ borderLeft: `4px solid ${show.color}` }}>
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-xs font-semibold text-primary">Now</p>
            <p className="text-xs text-muted-foreground">{spell(endOf(show) - now)} left · until {toHHmm(endOf(show))}</p>
          </div>
          <p className="text-lg font-bold leading-snug break-words">{show.title}</p>
          <div className="mt-2 h-1.5 rounded-full bg-muted overflow-hidden"><div className="h-full bg-primary transition-all" style={{ width: `${Math.min(100, ((now - startOf(show)) / length) * 100)}%` }} /></div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={() => focus(show)} className={cn(btn, "bg-primary text-primary-foreground hover:bg-primary/90")}>{busy ? <><Timer className="w-4 h-4" /> Open timer</> : <><Play className="w-4 h-4" fill="currentColor" /> Start focus</>}</button>
            <button type="button" onClick={() => (haptic("success"), onDone(show.id))} className={cn(btn, "border hover:bg-muted")}><Check className="w-4 h-4" /> Done</button>
            <button type="button" onClick={() => (haptic("tap"), onMove(extendBlock(items, show.id, 15)))} className={cn(btn, "border hover:bg-muted")} title="Later blocks move only if they have to"><Plus className="w-4 h-4" /> 15 min</button>
          </div>
        </div>
      ) : (
        <div className="p-4 flex flex-wrap items-center gap-3">
          <div className="flex-1 min-w-[10rem]">
            <p className="text-xs font-semibold text-primary">{next ? "Free time" : "Nothing left on the timeline"}</p>
            <p className="font-bold">{next ? `${spell(startOf(next) - now)} until ${next.title}` : "Nice work today."}</p>
          </div>
          {next && <button type="button" onClick={() => focus(next)} className={cn(btn, "border hover:bg-muted")}>{busy ? <><Timer className="w-4 h-4" /> Open timer</> : <><Play className="w-4 h-4" /> Start early</>}</button>}
        </div>
      )}
      {show && next && <p className="px-4 py-2 border-t text-xs text-muted-foreground flex items-center gap-1.5"><Clock className="w-3.5 h-3.5" /> Next: <b className="text-foreground truncate">{next.title}</b> at {next.startTime}</p>}
      {late.length > 0 && (
        <div className="px-4 py-3 border-t bg-amber-500/10 flex items-center justify-between gap-3">
          <p className="text-sm">{late.length === 1 ? <><b>{late[0].title}</b> didn&apos;t happen yet.</> : <><b>{late.length} blocks</b> didn&apos;t happen yet.</>} That&apos;s fine.</p>
          <button type="button" onClick={onFix} className={cn(btn, "shrink-0 bg-amber-500 text-black hover:bg-amber-400")}><Wrench className="w-4 h-4" /> Fix my day</button>
        </div>
      )}
    </section>
  );
}
