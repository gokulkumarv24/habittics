"use client";

import { useParams } from "next/navigation";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { ArrowLeft, Sprout, Calendar, Target, Pencil, Link2, Timer, ShieldCheck, Play, MapPin } from "lucide-react";
import { Link } from "next-view-transitions";
import { cn } from "@/lib/utils";
import { addDaysToKey, localDateKey, utcDateToKey } from "@/lib/dates";
import { isOnVacationKey, isScheduledOnKey, type Frequency } from "@/lib/streak";
import { Plant, getGrowthLabel } from "@/components/garden/plant";
import { ShareStreakButton } from "@/components/garden/share-card";
import { getSpecies } from "@/lib/garden";
import { Skeleton } from "@/components/ui/skeleton";

type DayState = "off" | "done" | "skipped" | "slipped" | "missed" | "clean" | "future" | "vacation";

export default function HabitDetailPage() {
  const params = useParams();
  const { data: habit, isLoading } = trpc.habit.getById.useQuery({ id: params.id as string });

  if (isLoading) {
    return (
      <div className="max-w-3xl mx-auto space-y-6">
        <Skeleton className="h-10 w-64" />
        <div className="grid grid-cols-3 gap-4">
          {[0, 1, 2].map((i) => <Skeleton key={i} className="h-28 rounded-xl" />)}
        </div>
        <Skeleton className="h-64 rounded-xl" />
      </div>
    );
  }

  if (!habit) {
    return <div className="text-center py-12 text-muted-foreground">Habit not found</div>;
  }

  const isQuit = habit.kind === "QUIT";
  const isTimer = habit.kind === "TIMER";
  const isWeekly = !!habit.weeklyTarget; // flexible: no single day is "missed"
  const todayKey = localDateKey();
  const startKey = utcDateToKey(new Date(habit.startDate));
  const logsByKey = new Map(habit.logs.map((l) => [utcDateToKey(new Date(l.date)), l]));

  const last30Days = Array.from({ length: 30 }, (_, i) => {
    const dateStr = addDaysToKey(todayKey, -(29 - i));
    const log = logsByKey.get(dateStr);
    const scheduled = isScheduledOnKey(habit.frequency as Frequency, habit.customDays as number[], dateStr);
    let state: DayState;
    if (dateStr < startKey) state = "off";
    else if (isQuit) state = log?.slipped ? "slipped" : "clean";
    else if (log?.completed) state = "done";
    else if (log?.skipped) state = "skipped";
    else if (isOnVacationKey(dateStr, habit.vacation)) state = "vacation";
    else if (isWeekly || !scheduled) state = "off";
    else state = dateStr === todayKey ? "future" : "missed";
    return { dateStr, state, value: log?.value ?? 0 };
  });

  const counted = last30Days.filter((d) => ["done", "missed"].includes(d.state));
  const completedDays = counted.filter((d) => d.state === "done").length;
  const completionRate = isWeekly ? habit.momentum ?? 0 : counted.length > 0 ? Math.round((completedDays / counted.length) * 100) : 0;
  const slips30 = last30Days.filter((d) => d.state === "slipped").length;
  const minutes30 = last30Days.reduce((a, d) => a + (isTimer ? d.value : 0), 0);
  const streak = habit.streak?.currentStreak ?? 0;
  const species = getSpecies(habit.plantSpecies);

  const stateCls: Record<DayState, string> = {
    off: "bg-muted/30 text-muted-foreground/40",
    done: "bg-emerald-500 text-white",
    clean: "bg-emerald-500/80 text-white",
    skipped: "bg-amber-400/80 text-white",
    vacation: "bg-sky-400/70 text-white",
    slipped: "bg-rose-500 text-white",
    missed: "bg-muted text-muted-foreground",
    future: "border border-dashed border-primary/40 text-muted-foreground",
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6 animate-fade-in">
      <div className="flex items-start gap-3">
        <Link href="/habits">
          <Button variant="ghost" size="icon" aria-label="Back to habits">
            <ArrowLeft className="w-5 h-5" />
          </Button>
        </Link>
        <div className="w-16 h-20 -mt-2 shrink-0">
          <Plant streak={habit.streakDays} species={habit.plantSpecies} transitionName={`plant-${habit.id}`} />
        </div>
        <div className="flex-1 min-w-0">
          <h1 className="text-2xl font-bold tracking-tight truncate" style={{ viewTransitionName: `habit-title-${habit.id}` }}>
            {habit.title}
          </h1>
          {habit.description && <p className="text-muted-foreground text-sm">{habit.description}</p>}
          {habit.cue && (
            <p className="text-sm text-primary mt-1 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5" /> {habit.kind === "QUIT" ? "When the urge hits: " : "Plan: "}
              {habit.cue}
            </p>
          )}
          <div className="flex flex-wrap gap-1.5 mt-2">
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
              {species.name} · {getGrowthLabel(habit.streakDays)}
            </span>
            {habit.kind !== "BUILD" && (
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-muted text-muted-foreground inline-flex items-center gap-1">
                {isQuit ? <ShieldCheck className="w-3 h-3" /> : <Timer className="w-3 h-3" />}
                {isQuit ? "Quit habit" : `${habit.targetPerDay} min/day`}
              </span>
            )}
            {habit.stackAfter && (
              <Link href={`/habits/${habit.stackAfter.id}`} className="text-[11px] px-2 py-0.5 rounded-full bg-muted text-muted-foreground inline-flex items-center gap-1 hover:text-primary">
                <Link2 className="w-3 h-3" /> after {habit.stackAfter.title}
              </Link>
            )}
            {habit.stackedNext.map((n) => (
              <Link key={n.id} href={`/habits/${n.id}`} className="text-[11px] px-2 py-0.5 rounded-full bg-primary/10 text-primary inline-flex items-center gap-1">
                <Link2 className="w-3 h-3" /> then {n.title}
              </Link>
            ))}
          </div>
        </div>
        <div className="flex flex-col sm:flex-row gap-2 shrink-0">
          <ShareStreakButton
            title={habit.title}
            streak={streak}
            weekly={isWeekly}
            longest={habit.streak?.longestStreak ?? 0}
            species={habit.plantSpecies}
            kind={habit.kind}
            rate={isQuit ? undefined : completionRate}
          />
          <Link href={`/habits/${habit.id}/edit`}>
            <Button variant="outline" size="sm" className="rounded-xl w-full">
              <Pencil className="w-4 h-4 mr-1.5" /> Edit
            </Button>
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-4">
        <Card className={cn("card-lift", habit.streakDays >= 30 && "evergreen-shimmer")}>
          <CardContent className="p-4 text-center">
            <Sprout className="w-6 h-6 text-emerald-500 mx-auto mb-1" />
            <p className="text-2xl font-bold font-mono">{streak}</p>
            <p className="text-xs text-muted-foreground">{isQuit ? "Days clean" : isWeekly ? "Weeks in a row" : "Current streak"}</p>
          </CardContent>
        </Card>
        <Card className="card-lift">
          <CardContent className="p-4 text-center">
            <Target className="w-6 h-6 text-primary mx-auto mb-1" />
            <p className="text-2xl font-bold font-mono">{habit.streak?.longestStreak ?? 0}</p>
            <p className="text-xs text-muted-foreground">{isQuit ? "Longest clean run" : isWeekly ? "Most weeks in a row" : "Longest streak"}</p>
          </CardContent>
        </Card>
        <Card className="card-lift">
          <CardContent className="p-4 text-center">
            {isTimer ? <Timer className="w-6 h-6 text-sky-500 mx-auto mb-1" /> : <Calendar className="w-6 h-6 text-emerald-500 mx-auto mb-1" />}
            <p className="text-2xl font-bold font-mono">
              {isQuit ? slips30 : isTimer ? Math.round(minutes30 / 6) / 10 : `${completionRate}%`}
            </p>
            <p className="text-xs text-muted-foreground">
              {isQuit ? "Slips (30 days)" : isTimer ? "Hours (30 days)" : "30-day rate"}
            </p>
          </CardContent>
        </Card>
      </div>

      {isTimer && (
        <Link href={`/focus?habit=${habit.id}`} className="block">
          <Card className="card-lift bg-gradient-to-r from-sky-500/10 to-emerald-500/10 border-sky-500/20">
            <CardContent className="p-4 flex items-center gap-3">
              <div className="w-10 h-10 rounded-full bg-sky-500 text-white flex items-center justify-center">
                <Play className="w-4 h-4" fill="currentColor" />
              </div>
              <div>
                <p className="font-semibold text-sm">Start a focus session</p>
                <p className="text-xs text-muted-foreground">Minutes are added to today automatically.</p>
              </div>
            </CardContent>
          </Card>
        </Link>
      )}

      {!isQuit && (
        <Card>
          <CardHeader>
            <CardTitle className="text-lg">30-day completion</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="mb-3">
              <Progress value={completionRate} />
            </div>
            <p className="text-sm text-muted-foreground">
              {isWeekly
                ? `Done ${completedDays} times, against a target of ${habit.weeklyTarget}× per week`
                : <>{completedDays} of {counted.length} scheduled days completed · rest days don&apos;t count against you</>}
            </p>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Last 30 days</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-10 gap-2">
            {last30Days.map((day, i) => (
              <div
                key={day.dateStr}
                title={`${day.dateStr} — ${day.state}${isTimer && day.value ? ` (${day.value} min)` : ""}`}
                className={cn("aspect-square rounded-md flex items-center justify-center text-xs animate-scale-in", stateCls[day.state])}
                style={{ animationDelay: `${i * 12}ms` }}
              >
                {Number(day.dateStr.slice(8))}
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-3 mt-4 text-[11px] text-muted-foreground">
            {(isQuit
              ? [["clean", "Clean"], ["slipped", "Slipped"]]
              : [["done", "Done"], ["skipped", "Rest day"], ...(isWeekly ? [] : [["missed", "Missed"]]), ...(last30Days.some((d) => d.state === "vacation") ? [["vacation", "Vacation"]] : []), ["off", isWeekly ? "Free day" : "Not scheduled"]]
            ).map(([s, label]) => (
              <span key={s} className="flex items-center gap-1.5">
                <span className={cn("w-3 h-3 rounded-sm", stateCls[s as DayState])} /> {label}
              </span>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
