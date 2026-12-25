"use client";

import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useGame } from "../store";
import { glass } from "./controls";

const clock = (h: number) => {
  const m = Math.round(h * 60) % 1440;
  return new Date(2000, 0, 1, Math.floor(m / 60), m % 60).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
};

/** Looking up: move through the day and the year and watch the solar system turn. */
export function SkyPanel() {
  const time = useGame((s) => s.time);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, []);
  useEffect(() => () => useGame.setState({ time: null }), []);
  const hours = time?.hours ?? now.getHours() + now.getMinutes() / 60, days = time?.days ?? 0;
  const day = new Date(now);
  day.setDate(day.getDate() + days);
  const set = (t: Partial<{ hours: number; days: number }>) => useGame.setState({ time: { hours, days, ...t } });
  const slider = "w-full h-8 accent-[hsl(var(--primary))]";
  return (
    <div className="pointer-events-none absolute inset-0 p-3 sm:p-4 flex flex-col justify-end items-center pb-[calc(var(--dock)+env(safe-area-inset-bottom))] lg:pb-4">
      <section aria-label="Sky and planets" className={cn("pointer-events-auto w-full max-w-lg rounded-2xl p-4", glass)}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-sm font-bold" data-testid="sky-time">{day.toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" })}, {clock(hours)}</h1>
            <p className="text-xs text-muted-foreground">Real positions, facing south. Sizes are enlarged.</p>
          </div>
          <div className="flex gap-1.5 shrink-0">
            {time && <button type="button" onClick={() => useGame.setState({ time: null })} className="h-10 px-3 rounded-xl border text-xs font-semibold hover:bg-muted">Now</button>}
            <button type="button" onClick={() => useGame.setState({ mode: "overview", time: null })} aria-label="Back to the island" className="w-10 h-10 rounded-xl border flex items-center justify-center hover:bg-muted"><X className="w-4 h-4" /></button>
          </div>
        </div>
        <label className="mt-2 block text-xs font-medium">Hour
          <input type="range" min={0} max={23.75} step={0.25} value={hours} onChange={(e) => set({ hours: Number(e.target.value) })} className={slider} aria-valuetext={clock(hours)} />
        </label>
        <label className="block text-xs font-medium">Day {days !== 0 && <span className="text-muted-foreground">({days > 0 ? `${days} days ahead` : `${-days} days ago`})</span>}
          <input type="range" min={-365} max={365} step={1} value={days} onChange={(e) => set({ days: Number(e.target.value) })} className={slider} />
        </label>
      </section>
    </div>
  );
}
