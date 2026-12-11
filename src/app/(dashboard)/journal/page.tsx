"use client";

import { useMemo } from "react";
import { format } from "date-fns";
import { AreaChart, Area, XAxis, YAxis, ResponsiveContainer, Tooltip } from "recharts";
import { BookHeart, TrendingUp, TrendingDown, Sparkles } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { addDaysToKey, dateKeyToUtcDate, localDateKey, utcDateToKey } from "@/lib/dates";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { MoodCheckIn, MOODS } from "@/components/dashboard/mood-checkin";
import { CardSkeleton } from "@/components/ui/skeleton";
import { PromptCard } from "@/components/creative/prompt-card";

export default function JournalPage() {
  const todayKey = localDateKey();
  const { data: entries, isLoading } = trpc.checkIn.list.useQuery({ endKey: todayKey, days: 60 });
  const { data: insights } = trpc.checkIn.insights.useQuery({ endKey: todayKey });

  const chart = useMemo(() => {
    const byKey = new Map((entries ?? []).map((e) => [utcDateToKey(new Date(e.date)), e.mood]));
    return Array.from({ length: 30 }, (_, i) => {
      const key = addDaysToKey(todayKey, -(29 - i));
      return { key, label: format(dateKeyToUtcDate(key), "MMM d"), mood: byKey.get(key) ?? null };
    });
  }, [entries, todayKey]);

  const journalEntries = (entries ?? []).filter((e) => e.note || e.tags.length);

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
          <BookHeart className="w-6 h-6 text-rose-500" /> Journal & mood
        </h1>
        <p className="text-muted-foreground">A daily check-in reveals which habits actually make you feel better.</p>
      </div>

      <PromptCard />

      <div className="grid lg:grid-cols-5 gap-6">
        <div className="lg:col-span-2">
          <MoodCheckIn compact />
        </div>
        <Card className="lg:col-span-3">
          <CardHeader className="pb-2 flex flex-row items-center justify-between">
            <CardTitle className="text-base">Mood · last 30 days</CardTitle>
            {insights?.averageMood != null && (
              <span className="text-xs text-muted-foreground">
                avg {insights.averageMood} {MOODS[Math.round(insights.averageMood) - 1]?.emoji}
              </span>
            )}
          </CardHeader>
          <CardContent className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chart} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                <defs>
                  <linearGradient id="moodFill" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="hsl(var(--primary))" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="hsl(var(--primary))" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="label" tick={{ fontSize: 10 }} interval={6} tickLine={false} axisLine={false} />
                <YAxis domain={[1, 5]} ticks={[1, 3, 5]} tick={{ fontSize: 10 }} tickLine={false} axisLine={false} />
                <Tooltip
                  formatter={(v: number) => [`${MOODS[v - 1]?.emoji} ${MOODS[v - 1]?.label}`, "Mood"]}
                  contentStyle={{ borderRadius: 12, fontSize: 12 }}
                />
                <Area type="monotone" dataKey="mood" stroke="hsl(var(--primary))" strokeWidth={2.5} fill="url(#moodFill)" connectNulls dot={{ r: 3 }} />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-amber-500" /> What lifts your mood
          </CardTitle>
        </CardHeader>
        <CardContent>
          {insights?.correlations.length ? (
            <div className="space-y-3">
              {insights.correlations.map((c) => (
                <div key={c.habitId} className="flex items-center gap-3">
                  <div className="w-2 h-8 rounded-full" style={{ backgroundColor: c.color }} />
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{c.title}</p>
                    <p className="text-xs text-muted-foreground">
                      Mood {c.moodWhenDone} on days you do it vs {c.moodWhenMissed} when you don&apos;t · {c.samples} days
                    </p>
                  </div>
                  <span
                    className={
                      c.diff >= 0
                        ? "flex items-center gap-1 text-sm font-semibold text-emerald-600 dark:text-emerald-400"
                        : "flex items-center gap-1 text-sm font-semibold text-rose-500"
                    }
                  >
                    {c.diff >= 0 ? <TrendingUp className="w-4 h-4" /> : <TrendingDown className="w-4 h-4" />}
                    {c.diff > 0 ? "+" : ""}
                    {c.diff}
                  </span>
                </div>
              ))}
              <p className="text-[11px] text-muted-foreground pt-1">Correlation, not causation — but a strong hint about what&apos;s worth protecting.</p>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              Check in for a couple of weeks and HabitFlow will show which habits line up with your best days.
              {insights ? ` (${insights.checkInCount} check-in${insights.checkInCount === 1 ? "" : "s"} so far)` : ""}
            </p>
          )}
        </CardContent>
      </Card>

      <div>
        <h2 className="text-lg font-semibold mb-3">Entries</h2>
        {isLoading ? (
          <CardSkeleton lines={3} />
        ) : journalEntries.length ? (
          <div className="space-y-3">
            {journalEntries.map((e, i) => {
              const m = MOODS[e.mood - 1];
              return (
                <Card key={e.id} className="animate-slide-up" style={{ animationDelay: `${Math.min(i, 10) * 40}ms` }}>
                  <CardContent className="p-4 flex gap-3">
                    <span className="text-2xl">{m?.emoji}</span>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-muted-foreground">{format(dateKeyToUtcDate(utcDateToKey(new Date(e.date))), "EEEE, MMM d")}</p>
                      {e.note && <p className="text-sm mt-1 whitespace-pre-wrap">{e.note}</p>}
                      {e.tags.length > 0 && <p className="text-[11px] text-primary mt-1">{e.tags.map((t) => `#${t}`).join(" ")}</p>}
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No journal entries yet. Add a line to today&apos;s check-in.</p>
        )}
      </div>
    </div>
  );
}
