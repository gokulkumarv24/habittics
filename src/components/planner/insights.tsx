"use client";

import { CalendarCheck, Scale } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";
import type { RealityItem } from "@/lib/plan-day";
import { spell } from "./now-card";

/** Days planned this week. Two days off are always free. */
export function RhythmCard({ today }: { today: string }) {
  const { data } = trpc.dayPlan.rhythm.useQuery({ dateKey: today });
  if (!data) return null;
  const left = Math.max(0, data.target - data.done);
  return (
    <Card data-testid="rhythm">
      <CardContent className="p-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-semibold flex items-center gap-1.5"><CalendarCheck className="w-4 h-4 text-primary" /> Planning rhythm</p>
          {data.weeks > 0 && <span className="text-xs font-semibold text-primary">{data.weeks} {data.weeks === 1 ? "week" : "weeks"} in a row</span>}
        </div>
        <div className="mt-3 grid grid-cols-7 gap-1.5" aria-label={`${data.done} of ${data.target} days planned`}>
          {data.days.map((d) => (
            <div key={d.key} className="text-center">
              <div className={cn("h-7 rounded-lg border", d.planned ? "bg-primary border-primary" : d.key === today ? "border-primary border-dashed" : "bg-muted/40")} />
              <span className="text-[10px] text-muted-foreground">{["S", "M", "T", "W", "T", "F", "S"][new Date(`${d.key}T00:00:00Z`).getUTCDay()]}</span>
            </div>
          ))}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">{left === 0 ? "This week counts. The other days are yours." : `${data.done} of ${data.target} days planned. Two days a week are free.`}</p>
      </CardContent>
    </Card>
  );
}

/** Planned length against focused time. */
export function RealityCard({ ratio, items }: { ratio: number | null; items: RealityItem[] }) {
  const shown = items.slice(0, 4);
  const max = Math.max(1, ...shown.flatMap((i) => [i.planned, i.focused]));
  return (
    <Card data-testid="reality">
      <CardContent className="p-4 space-y-3">
        <p className="text-sm font-semibold flex items-center gap-1.5"><Scale className="w-4 h-4 text-sky-500" /> Plan and reality</p>
        {!shown.length ? (
          <p className="text-xs text-muted-foreground">Start focus from a block and finish it. After three rounds of the same thing, you&apos;ll see how long it really takes.</p>
        ) : (
          <>
            {ratio !== null && <p className="text-xs text-muted-foreground">{ratio > 115 ? `Things take about ${ratio - 100}% longer than you plan.` : ratio < 85 ? `You need about ${100 - ratio}% less time than you plan.` : "Your estimates are close to reality."}</p>}
            {shown.map((i) => (
              <div key={i.title} className="text-xs space-y-1">
                <p className="font-medium truncate">{i.title}</p>
                {([["planned", i.planned, "bg-muted-foreground/40"], ["focused", i.focused, "bg-sky-500"]] as const).map(([label, value, tone]) => (
                  <div key={label} className="flex items-center gap-2">
                    <div className="flex-1"><div className={cn("h-1.5 rounded-full", tone)} style={{ width: `${(value / max) * 100}%` }} /></div>
                    <span className="w-24 text-right text-muted-foreground">{spell(value)} {label}</span>
                  </div>
                ))}
                {i.suggest && <p className="text-primary">Plan {i.suggest} min next time</p>}
              </div>
            ))}
          </>
        )}
      </CardContent>
    </Card>
  );
}
