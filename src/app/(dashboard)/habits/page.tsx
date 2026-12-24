"use client";

import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Plus, Droplet, Archive, ArchiveRestore, Coffee, Link2, Timer, ShieldCheck, Activity } from "lucide-react";
import { Link } from "next-view-transitions";
import { cn } from "@/lib/utils";
import { Plant, getGrowthLabel } from "@/components/garden/plant";
import { localDateKey } from "@/lib/dates";
import { toast } from "sonner";
import { useHabitActions, statusOf } from "@/hooks/use-habit-actions";
import { Skeleton } from "@/components/ui/skeleton";

export default function HabitsPage() {
  const [showArchived, setShowArchived] = useState(false);
  const { data: allHabits, isLoading } = trpc.habit.getAll.useQuery({
    dateKey: localDateKey(),
    includeArchived: showArchived,
  });
  const habits = allHabits?.filter((h) => h.isArchived === showArchived);
  const utils = trpc.useUtils();
  const { setStatus } = useHabitActions();

  const archive = trpc.habit.delete.useMutation();
  const restore = trpc.habit.restore.useMutation();

  const handleArchive = async (id: string, title: string) => {
    await archive.mutateAsync({ id });
    void utils.habit.invalidate();
    toast(`Archived “${title}”`, {
      action: {
        label: "Undo",
        onClick: async () => {
          await restore.mutateAsync({ id });
          void utils.habit.invalidate();
        },
      },
    });
  };

  const handleRestore = async (id: string, title: string) => {
    await restore.mutateAsync({ id });
    void utils.habit.invalidate();
    toast.success(`“${title}” is back in your garden`);
  };

  return (
    <div className="space-y-6 animate-stagger">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">{showArchived ? "Archived habits" : "Your Garden"}</h1>
          <p className="text-muted-foreground">
            {showArchived ? "Restore a habit to bring it back." : "Tend your habits and watch them grow."}
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => setShowArchived((v) => !v)}>
            {showArchived ? "Back to garden" : <><Archive className="w-4 h-4 mr-2" /> Archived</>}
          </Button>
          {!showArchived && (
            <Link href="/habits/new">
              <Button>
                <Plus className="w-4 h-4 mr-2" />
                Plant New
              </Button>
            </Link>
          )}
        </div>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
          {[1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="h-52 rounded-2xl" />
          ))}
        </div>
      ) : habits && habits.length > 0 ? (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
          {habits.map((habit, i) => {
            const status = statusOf(habit);
            const isCompleted = status === "done";
            const isSkipped = status === "skipped";
            const isQuit = habit.kind === "QUIT";
            const streak = habit.streak?.currentStreak ?? 0;
            // Flexible habits streak in weeks — the plant grows one stage per met week.
            const isWeekly = (habit.weeklyTarget ?? 0) > 0;
            const plantStreak = habit.streakDays;
            const weekDone = habit.weekDone ?? 0;
            const weekTarget = habit.weekTarget ?? 0;
            const weekMet = isWeekly && weekTarget > 0 && weekDone >= weekTarget;
            const isWilted = !isQuit && !isCompleted && !weekMet && streak === 0;
            const momentum = habit.momentum;

            return (
              <Card
                key={habit.id}
                className={cn(
                  "relative group overflow-hidden card-lift",
                  (isCompleted || weekMet) && "ring-1 ring-primary/20 bg-primary/[0.03]",
                  showArchived && "opacity-75"
                )}
              >
                <CardContent className="p-4 flex flex-col items-center text-center">
                  <Link href={`/habits/${habit.id}`} className="block w-20 h-24 mb-3 transition-transform duration-300 group-hover:scale-110">
                    <Plant
                      streak={plantStreak}
                      wilted={isWilted}
                      phaseOffset={(i % 5) * 0.6}
                      species={habit.plantSpecies}
                      transitionName={`plant-${habit.id}`}
                    />
                  </Link>

                  <Link href={`/habits/${habit.id}`} className="block w-full">
                    <h3
                      className={cn("text-sm font-semibold truncate", isCompleted && "text-muted-foreground")}
                      style={{ viewTransitionName: `habit-title-${habit.id}` }}
                    >
                      {habit.title}
                    </h3>
                  </Link>

                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    {isQuit
                      ? `${streak} days clean`
                      : weekMet
                      ? `${streak}w · week complete 🎉`
                      : streak > 0
                      ? isWeekly
                        ? `${streak}w · ${getGrowthLabel(plantStreak)}`
                        : `${streak}d · ${getGrowthLabel(streak)}`
                      : isWilted
                      ? "Needs water"
                      : "Ready to plant"}
                  </p>

                  {isWeekly && weekTarget > 0 && !showArchived && (
                    <div className="flex justify-center gap-1 mt-1.5" title={`${weekDone} of ${weekTarget} this week`}>
                      {Array.from({ length: weekTarget }).map((_, d) => (
                        <span
                          key={d}
                          className={cn("h-1.5 w-5 rounded-full transition-colors", d < weekDone ? "bg-primary" : "bg-muted")}
                        />
                      ))}
                    </div>
                  )}

                  <div className="flex flex-wrap justify-center gap-1 mt-1.5">
                    {habit.kind !== "BUILD" && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-muted text-muted-foreground inline-flex items-center gap-1">
                        {isQuit ? <ShieldCheck className="w-2.5 h-2.5" /> : <Timer className="w-2.5 h-2.5" />}
                        {isQuit ? "Quit" : `${habit.targetPerDay} min`}
                      </span>
                    )}
                    {habit.frequency !== "DAILY" && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
                        {habit.frequency === "WEEKDAYS" ? "Weekdays" : habit.frequency === "WEEKENDS" ? "Weekends" : "Custom"}
                      </span>
                    )}
                    {isWeekly && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-muted text-muted-foreground">
                        {habit.weeklyTarget}×/week
                      </span>
                    )}
                    {habit.kind === "BUILD" && !showArchived && momentum != null && momentum < 100 && (
                      <span
                        className="text-[10px] px-2 py-0.5 rounded-full inline-flex items-center gap-1"
                        title={`Completed ${momentum}% of what was due in the last 30 days`}
                        style={{
                          backgroundColor:
                            momentum >= 75 ? "#10b98120" : momentum >= 40 ? "#f59e0b20" : "#ef444420",
                          color: momentum >= 75 ? "#059669" : momentum >= 40 ? "#d97706" : "#dc2626",
                        }}
                      >
                        <Activity className="w-2.5 h-2.5" />
                        {momentum}%
                      </span>
                    )}
                    {habit.category && (
                      <span
                        className="text-[10px] px-2 py-0.5 rounded-full"
                        style={{ backgroundColor: habit.category.color + "20", color: habit.category.color }}
                      >
                        {habit.category.name}
                      </span>
                    )}
                    {habit.stackAfter && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-muted text-muted-foreground inline-flex items-center gap-1">
                        <Link2 className="w-2.5 h-2.5" /> after {habit.stackAfter.title}
                      </span>
                    )}
                  </div>

                  {showArchived ? (
                    <button
                      type="button"
                      onClick={() => handleRestore(habit.id, habit.title)}
                      className="mt-3 w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-muted hover:bg-primary/10 hover:text-primary"
                    >
                      <ArchiveRestore className="w-3.5 h-3.5" /> Restore
                    </button>
                  ) : isQuit ? (
                    <button
                      type="button"
                      onClick={() => setStatus(habit, status === "slipped" ? "none" : "slipped")}
                      className="mt-3 w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-muted hover:bg-rose-500/10 hover:text-rose-600 text-muted-foreground"
                    >
                      {status === "slipped" ? "Undo slip" : "I slipped"}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setStatus(habit, isCompleted || isSkipped ? "none" : "done")}
                      aria-label={isCompleted ? `Unwater "${habit.title}"` : `Water "${habit.title}"`}
                      className={cn(
                        "mt-3 w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium transition-all active:scale-95",
                        isCompleted
                          ? "bg-primary/15 text-primary"
                          : isSkipped
                          ? "bg-amber-500/15 text-amber-600"
                          : "bg-muted hover:bg-primary/10 hover:text-primary text-muted-foreground"
                      )}
                    >
                      {isSkipped ? <Coffee className="w-3.5 h-3.5" /> : (
                        <Droplet className={cn("w-3.5 h-3.5", isCompleted && "animate-pop")} fill={isCompleted ? "currentColor" : "none"} />
                      )}
                      {isCompleted ? "Watered" : isSkipped ? "Resting" : "Water"}
                    </button>
                  )}

                  {!showArchived && (
                    <button
                      type="button"
                      onClick={() => handleArchive(habit.id, habit.title)}
                      className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 focus:opacity-100 p-1.5 rounded-lg text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-all"
                      title="Archive habit"
                      aria-label={`Archive "${habit.title}"`}
                    >
                      <Archive className="w-3.5 h-3.5" />
                    </button>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-16">
            <div className="w-24 h-32 mb-4 opacity-50">
              <Plant streak={0} animated={false} />
            </div>
            <h3 className="text-lg font-semibold">{showArchived ? "Nothing archived" : "Your garden is empty"}</h3>
            {!showArchived && (
              <>
                <p className="text-muted-foreground mb-4">Plant your first seed and start growing.</p>
                <Link href="/habits/new">
                  <Button>
                    <Plus className="w-4 h-4 mr-2" />
                    Plant First Seed
                  </Button>
                </Link>
              </>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
