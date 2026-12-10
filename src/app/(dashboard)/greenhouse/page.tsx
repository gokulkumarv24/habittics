"use client";

import Link from "next/link";
import { Flower2, Lock, Sparkles, Droplet, BookHeart, Timer, NotebookPen, Award, CheckSquare } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { localDateKey } from "@/lib/dates";
import { SPECIES, XP_RULES, getSpecies } from "@/lib/garden";
import { cn } from "@/lib/utils";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Plant, getGrowthLabel } from "@/components/garden/plant";
import { Skeleton } from "@/components/ui/skeleton";

export default function GreenhousePage() {
  const { data: garden, isLoading } = trpc.garden.stats.useQuery();
  const { data: habits } = trpc.habit.getAll.useQuery({ dateKey: localDateKey() });

  if (isLoading || !garden) {
    return (
      <div className="max-w-5xl mx-auto space-y-6">
        <Skeleton className="h-40 rounded-2xl" />
        <Skeleton className="h-64 rounded-2xl" />
      </div>
    );
  }

  const b = garden.breakdown;
  const sources = [
    { icon: Droplet, label: "Habits watered", value: b.completions, xp: b.completions * XP_RULES.completion },
    { icon: CheckSquare, label: "Tasks completed", value: b.tasksDone, xp: b.tasksDone * XP_RULES.task },
    { icon: Award, label: "Streak milestones", value: b.milestones, xp: b.milestones * XP_RULES.milestone },
    { icon: Timer, label: "Focus minutes", value: b.focusMinutes, xp: Math.floor(b.focusMinutes / XP_RULES.focusMinutesPerXp) },
    { icon: BookHeart, label: "Mood check-ins", value: b.checkIns, xp: b.checkIns * XP_RULES.checkIn },
    { icon: NotebookPen, label: "Weekly reviews", value: b.reviews, xp: b.reviews * XP_RULES.review },
  ];

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Level hero */}
      <div className="relative overflow-hidden rounded-3xl border bg-gradient-to-br from-emerald-500/15 via-lime-400/10 to-amber-300/10 p-6">
        <div className="absolute -right-6 -bottom-6 w-44 h-52 opacity-30 pointer-events-none">
          <Plant streak={60} species={garden.nextUnlock?.id ?? "cherry"} />
        </div>
        <p className="text-xs font-semibold uppercase tracking-widest text-primary flex items-center gap-1.5">
          <Flower2 className="w-3.5 h-3.5" /> Greenhouse
        </p>
        <h1 className="text-3xl lg:text-4xl font-bold tracking-tight mt-1 font-display">
          Garden level <span className="text-gradient">{garden.level}</span>
        </h1>
        <p className="text-sm text-muted-foreground mt-1">{garden.xp.toLocaleString()} XP total</p>
        <div className="mt-4 max-w-md">
          <div className="flex justify-between text-xs text-muted-foreground mb-1.5">
            <span>{garden.intoLevel} / {garden.levelSize} XP</span>
            <span>Level {garden.level + 1}</span>
          </div>
          <div className="h-3 rounded-full bg-background/60 overflow-hidden border">
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-500 via-lime-400 to-amber-300 transition-all duration-1000"
              style={{ width: `${garden.pct}%` }}
            />
          </div>
          {garden.nextUnlock && (
            <p className="text-xs text-muted-foreground mt-2 flex items-center gap-1">
              <Sparkles className="w-3 h-3 text-amber-500" /> {garden.nextUnlock.name} unlocks at level {garden.nextUnlock.unlockLevel}
            </p>
          )}
        </div>
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-1">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Where your XP comes from</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {sources.map((s) => (
              <div key={s.label} className="flex items-center gap-3 text-sm">
                <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center">
                  <s.icon className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="truncate">{s.label}</p>
                  <p className="text-[11px] text-muted-foreground">{s.value.toLocaleString()}</p>
                </div>
                <span className="font-mono text-xs font-semibold">+{s.xp.toLocaleString()}</span>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Species collection</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {SPECIES.map((s, i) => {
                const unlocked = garden.unlockedSpecies.includes(s.id);
                return (
                  <div
                    key={s.id}
                    className={cn(
                      "relative rounded-2xl border p-3 flex flex-col items-center text-center animate-scale-in",
                      unlocked ? "bg-card hover:shadow-card transition-shadow" : "bg-muted/30"
                    )}
                    style={{ animationDelay: `${i * 50}ms` }}
                  >
                    <div className={cn("w-16 h-20", !unlocked && "grayscale opacity-40 blur-[1px]")}>
                      <Plant streak={60} species={s.id} animated={unlocked} phaseOffset={i * 0.4} />
                    </div>
                    <p className="text-sm font-semibold mt-1">{s.name}</p>
                    <p className="text-[11px] text-muted-foreground leading-snug">
                      {unlocked ? s.blurb : `Unlocks at level ${s.unlockLevel}`}
                    </p>
                    {!unlocked && <Lock className="absolute top-2 right-2 w-3.5 h-3.5 text-muted-foreground" />}
                  </div>
                );
              })}
            </div>
            <p className="text-xs text-muted-foreground mt-3">Change a habit&apos;s species from its Edit page.</p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Your shelf</CardTitle>
        </CardHeader>
        <CardContent>
          {habits?.length ? (
            <div className="flex gap-4 overflow-x-auto pb-2 snap-x">
              {habits.map((h, i) => {
                const streak = h.streak?.currentStreak ?? 0;
                return (
                  <Link key={h.id} href={`/habits/${h.id}`} className="snap-start shrink-0 w-28 flex flex-col items-center text-center group">
                    <div className="w-20 h-24 rounded-2xl bg-gradient-to-b from-transparent to-amber-900/10 dark:to-amber-200/5 flex items-end justify-center group-hover:-translate-y-1 transition-transform">
                      <div className="w-16 h-20">
                        <Plant streak={streak} species={h.plantSpecies} phaseOffset={i * 0.5} />
                      </div>
                    </div>
                    <div className="h-2 w-24 rounded-full bg-amber-900/20 dark:bg-amber-200/10 -mt-1" />
                    <p className="text-xs font-medium mt-2 truncate w-full">{h.title}</p>
                    <p className="text-[10px] text-muted-foreground">
                      {getSpecies(h.plantSpecies).name} · {h.kind === "QUIT" ? `${streak}d clean` : getGrowthLabel(streak)}
                    </p>
                  </Link>
                );
              })}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">Plant a habit to start your shelf.</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
