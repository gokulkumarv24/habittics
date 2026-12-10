"use client";

import { trpc } from "@/lib/trpc";
import { localDateKey } from "@/lib/dates";
import { cn } from "@/lib/utils";

type Weather = "sunny" | "partly" | "cloudy" | "rainy";

const COPY: Record<Weather, { title: string; line: string }> = {
  sunny: { title: "Sunny", line: "A brilliant week — your garden is basking." },
  partly: { title: "Partly sunny", line: "Mostly bright. A little more water and it's full sun." },
  cloudy: { title: "Overcast", line: "Clouds are gathering. One watered habit clears the sky." },
  rainy: { title: "Stormy", line: "A rough patch — that's okay. Start with one tiny habit today." },
};

export function weatherFor(rate: number, hasData: boolean): Weather {
  if (!hasData) return "partly";
  if (rate >= 80) return "sunny";
  if (rate >= 55) return "partly";
  if (rate >= 30) return "cloudy";
  return "rainy";
}

/** Animated sky that reflects the last 7 days of consistency. */
export function GardenWeather() {
  const { data: week } = trpc.analytics.getWeeklyStats.useQuery({ dateKey: localDateKey() });
  if (!week) return <div className="h-[88px] rounded-2xl shimmer" />;

  const elapsed = week.filter((d) => d.dateKey <= localDateKey() && d.total > 0);
  const total = elapsed.reduce((a, d) => a + d.total, 0);
  const done = elapsed.reduce((a, d) => a + d.completed, 0);
  const rate = total ? Math.round((done / total) * 100) : 0;
  const w = weatherFor(rate, total > 0);

  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-2xl border px-5 py-4 flex items-center gap-4 min-h-[88px] transition-colors duration-700",
        w === "sunny" && "bg-gradient-to-r from-sky-200/70 via-amber-100/60 to-emerald-100/60 dark:from-sky-950/60 dark:via-amber-950/30 dark:to-emerald-950/40 border-amber-200/50 dark:border-amber-900/30",
        w === "partly" && "bg-gradient-to-r from-sky-200/60 via-sky-100/50 to-emerald-50/60 dark:from-sky-950/60 dark:via-slate-900/50 dark:to-emerald-950/30 border-sky-200/50 dark:border-sky-900/30",
        w === "cloudy" && "bg-gradient-to-r from-slate-200/70 via-slate-100/60 to-stone-100/60 dark:from-slate-900/80 dark:via-slate-900/60 dark:to-stone-900/50 border-slate-200/60 dark:border-slate-800/50",
        w === "rainy" && "bg-gradient-to-r from-slate-300/70 via-slate-200/60 to-blue-100/60 dark:from-slate-900 dark:via-slate-900/80 dark:to-blue-950/50 border-slate-300/60 dark:border-slate-800/60"
      )}
      role="img"
      aria-label={`Garden weather: ${COPY[w].title}, ${rate}% of habits done this week`}
    >
      <div className="relative w-16 h-14 shrink-0">
        {(w === "sunny" || w === "partly") && (
          <div className={cn("absolute weather-sun", w === "partly" ? "left-1 top-0 w-9 h-9" : "left-2 top-1 w-11 h-11")} />
        )}
        {w !== "sunny" && (
          <div className={cn("absolute weather-cloud", w === "partly" ? "left-5 top-5" : "left-1 top-2", (w === "cloudy" || w === "rainy") && "weather-cloud-dark")} />
        )}
        {(w === "cloudy" || w === "rainy") && <div className="absolute weather-cloud weather-cloud-sm left-8 top-6" />}
        {w === "rainy" &&
          [0, 1, 2, 3, 4].map((i) => (
            <span key={i} className="weather-drop" style={{ left: 10 + i * 9, animationDelay: `${i * 0.18}s` }} />
          ))}
      </div>
      <div className="flex-1 min-w-0 relative z-10">
        <p className="text-sm font-semibold">
          {COPY[w].title} <span className="text-muted-foreground font-normal">· {rate}% this week</span>
        </p>
        <p className="text-xs text-muted-foreground mt-0.5">{COPY[w].line}</p>
      </div>
      <div className="hidden sm:flex items-end gap-1 h-10 relative z-10" aria-hidden="true">
        {week.map((d) => (
          <div key={d.dateKey} className="flex flex-col items-center gap-1">
            <div className="w-2.5 h-8 rounded-full bg-foreground/10 overflow-hidden flex items-end">
              <div
                className={cn("w-full rounded-full transition-all duration-700", d.isToday ? "bg-primary" : "bg-primary/60")}
                style={{ height: `${d.total ? Math.max(8, d.rate) : 0}%` }}
              />
            </div>
            <span className={cn("text-[9px] text-muted-foreground", d.isToday && "text-primary font-bold")}>{d.day[0]}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
