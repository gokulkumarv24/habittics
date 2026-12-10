"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import { format } from "date-fns";
import { ChevronLeft, ChevronRight, NotebookPen, Trophy, Sprout, Timer, Target, Smile, CalendarPlus } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { addDaysToKey, dateKeyToUtcDate, localDateKey, weekStartKeyOf, DATE_KEY_REGEX } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { celebrate } from "@/lib/celebrate";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { MOODS } from "@/components/dashboard/mood-checkin";

const fmt = (key: string, f: string) => format(dateKeyToUtcDate(key), f);

function ReviewInner() {
  const params = useSearchParams();
  const router = useRouter();
  const utils = trpc.useUtils();
  const { data: settings } = trpc.user.getSettings.useQuery();
  const today = localDateKey();
  const currentWeek = weekStartKeyOf(today, settings?.weekStartDay ?? 1);
  const qWeek = params.get("week");
  const weekStartKey = qWeek && DATE_KEY_REGEX.test(qWeek) ? qWeek : currentWeek;

  const { data, isLoading } = trpc.review.getWeek.useQuery({ weekStartKey }, { enabled: !!settings });
  const [form, setForm] = useState({ rating: 0, wins: "", challenges: "", nextFocus: "" });

  useEffect(() => {
    setForm({
      rating: data?.review?.rating ?? 0,
      wins: data?.review?.wins ?? "",
      challenges: data?.review?.challenges ?? "",
      nextFocus: data?.review?.nextFocus ?? "",
    });
  }, [data?.review, weekStartKey]);

  const save = trpc.review.save.useMutation({
    onSuccess: () => {
      const first = !data?.review;
      void utils.review.invalidate();
      void utils.garden.invalidate();
      if (first) void celebrate("big");
      toast.success(first ? "Week reviewed! +25 XP 🌿" : "Review updated");
    },
    onError: (e) => toast.error("Couldn't save", { description: e.message }),
  });

  const nav = (delta: number) => router.push(`/review?week=${addDaysToKey(weekStartKey, delta * 7)}`);
  const isFuture = weekStartKey > currentWeek;

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <NotebookPen className="w-6 h-6 text-violet-500" /> Weekly review
          </h1>
          <p className="text-muted-foreground">
            {fmt(weekStartKey, "MMM d")} – {fmt(addDaysToKey(weekStartKey, 6), "MMM d, yyyy")}
          </p>
        </div>
        <div className="flex gap-1">
          <Button variant="outline" size="icon" className="rounded-xl" onClick={() => nav(-1)} aria-label="Previous week">
            <ChevronLeft className="w-4 h-4" />
          </Button>
          <Button variant="outline" size="icon" className="rounded-xl" onClick={() => nav(1)} disabled={weekStartKey >= currentWeek} aria-label="Next week">
            <ChevronRight className="w-4 h-4" />
          </Button>
        </div>
      </div>

      {isLoading || !data ? (
        <div className="space-y-4">
          <Skeleton className="h-28 rounded-2xl" />
          <Skeleton className="h-60 rounded-2xl" />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {[
              { icon: Sprout, label: "Completion", value: `${data.completionRate}%`, sub: `${data.completed}/${data.scheduled}` },
              { icon: Timer, label: "Focus", value: `${Math.round((data.focusMinutes / 60) * 10) / 10}h`, sub: `${data.focusMinutes} min` },
              { icon: Smile, label: "Avg mood", value: data.averageMood ? MOODS[Math.round(data.averageMood) - 1].emoji : "—", sub: data.averageMood ? `${data.averageMood}/5` : "no check-ins" },
              { icon: Target, label: "Shipped", value: String(data.tasksCompleted), sub: `tasks · ${data.goalsCompleted} goal${data.goalsCompleted === 1 ? "" : "s"}` },
            ].map((s, i) => (
              <Card key={s.label} className="animate-scale-in" style={{ animationDelay: `${i * 60}ms` }}>
                <CardContent className="p-4">
                  <s.icon className="w-4 h-4 text-primary mb-2" />
                  <p className="text-2xl font-bold">{s.value}</p>
                  <p className="text-[11px] text-muted-foreground">{s.label} · {s.sub}</p>
                </CardContent>
              </Card>
            ))}
          </div>

          {data.perHabit.length > 0 && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Habit by habit</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {data.perHabit.map((h) => (
                  <div key={h.id} className="flex items-center gap-3 text-sm">
                    <span className="w-32 sm:w-44 truncate">{h.title}</span>
                    <div className="flex-1 h-2 rounded-full bg-muted overflow-hidden">
                      <div className="h-full rounded-full transition-all duration-700" style={{ width: `${h.rate}%`, backgroundColor: h.color }} />
                    </div>
                    <span className="w-12 text-right font-mono text-xs text-muted-foreground">{h.completed}/{h.scheduled}</span>
                  </div>
                ))}
                <div className="grid sm:grid-cols-2 gap-3 pt-3">
                  {data.best && (
                    <div className="rounded-xl bg-emerald-500/10 p-3 text-sm">
                      <p className="text-xs text-emerald-700 dark:text-emerald-400 font-semibold flex items-center gap-1"><Trophy className="w-3 h-3" /> Star of the week</p>
                      <p className="font-medium mt-0.5">{data.best.title} · {data.best.rate}%</p>
                    </div>
                  )}
                  {data.needsLove && data.needsLove.rate < 100 && (
                    <div className="rounded-xl bg-amber-500/10 p-3 text-sm">
                      <p className="text-xs text-amber-700 dark:text-amber-400 font-semibold">Needs some love</p>
                      <p className="font-medium mt-0.5">{data.needsLove.title} · {data.needsLove.rate}%</p>
                    </div>
                  )}
                </div>
                {data.quitHabits.length > 0 && (
                  <p className="text-xs text-muted-foreground pt-1">
                    Quit habits: {data.quitHabits.map((q) => `${q.title} (${q.slips === 0 ? "clean all week 🎉" : `${q.slips} slip${q.slips === 1 ? "" : "s"}`})`).join(" · ")}
                  </p>
                )}
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Reflect</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <p className="text-sm font-medium mb-2">How did this week feel?</p>
                <div className="flex gap-2">
                  {MOODS.map((m) => (
                    <button
                      key={m.value}
                      type="button"
                      onClick={() => setForm((f) => ({ ...f, rating: m.value }))}
                      className={cn("text-2xl w-12 h-12 rounded-xl transition-all", form.rating === m.value ? "bg-primary/10 scale-110" : "opacity-60 hover:opacity-100 hover:bg-muted")}
                      aria-label={m.label}
                    >
                      {m.emoji}
                    </button>
                  ))}
                </div>
              </div>
              {([
                ["wins", "🏆 What went well?", "Small wins count."],
                ["challenges", "🌧️ What got in the way?", "Be kind — just notice it."],
                ["nextFocus", "🌱 One focus for next week", "e.g. Read before bed, not after"],
              ] as const).map(([key, label, ph]) => (
                <div key={key}>
                  <label className="text-sm font-medium" htmlFor={key}>{label}</label>
                  <textarea
                    id={key}
                    value={form[key]}
                    onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
                    placeholder={ph}
                    rows={2}
                    maxLength={2000}
                    className="mt-1.5 w-full rounded-xl border bg-background px-3 py-2 text-sm resize-y focus:outline-none focus:ring-2 focus:ring-primary/30"
                  />
                </div>
              ))}
              <Button
                className="rounded-xl btn-glow"
                disabled={save.isPending || isFuture}
                onClick={() =>
                  save.mutate({
                    weekStartKey,
                    rating: form.rating || null,
                    wins: form.wins || null,
                    challenges: form.challenges || null,
                    nextFocus: form.nextFocus || null,
                  })
                }
              >
                {save.isPending ? "Saving…" : data.review ? "Update review" : "Complete review"}
              </Button>
            </CardContent>
          </Card>

          <Card className="bg-gradient-to-r from-primary/5 to-transparent">
            <CardContent className="p-5">
              <p className="font-semibold flex items-center gap-2"><CalendarPlus className="w-4 h-4 text-primary" /> Plan next week</p>
              <p className="text-sm text-muted-foreground mt-1">Turn your focus into something concrete.</p>
              <div className="flex flex-wrap gap-2 mt-3">
                <Link href="/goals/new?type=WEEKLY"><Button variant="outline" size="sm" className="rounded-xl">Set a weekly goal</Button></Link>
                <Link href="/planner"><Button variant="outline" size="sm" className="rounded-xl">Open planner</Button></Link>
                <Link href="/habits/new"><Button variant="outline" size="sm" className="rounded-xl">Plant a new habit</Button></Link>
              </div>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}

export default function ReviewPage() {
  return (
    <Suspense>
      <ReviewInner />
    </Suspense>
  );
}
