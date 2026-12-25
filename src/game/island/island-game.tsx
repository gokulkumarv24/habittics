"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { trpc } from "@/lib/trpc";
import { localDateKey } from "@/lib/dates";
import { getStage } from "@/lib/garden";
import { getArchetype } from "@/lib/characters";
import { pinesFor, weekConsistency } from "@/lib/island";
import { weatherFor } from "@/components/dashboard/garden-weather";
import { remainingNow, useFocusStore } from "@/components/focus/focus-store";
import { statusOf, useHabitActions, type HabitListItem, type LogStatus } from "@/hooks/use-habit-actions";
import { IslandLoading } from "./ui/loading";
import { IslandStage, plotPosition, WEATHER_LABEL, type IslandView } from "./island-stage";
import { emitSplash } from "./store";
import { Hud } from "./ui/hud";

const NO_HABITS: HabitListItem[] = [];

/** Progress of a running focus session in 2% steps, or null. */
function useFocusGrowth(): number | null {
  const [growth, setGrowth] = useState<number | null>(null);
  useEffect(() => {
    const read = () => {
      const s = useFocusStore.getState();
      const on = s.mode === "focus" && (s.status === "running" || s.status === "paused");
      setGrowth(on ? Math.round((1 - remainingNow(s) / s.durationSec) * 50) / 50 : null);
    };
    read();
    const id = setInterval(read, 2000);
    return () => clearInterval(id);
  }, []);
  return growth;
}

/** Your own island: real habits in, real habit logs out. */
export default function IslandGame() {
  const today = localDateKey();
  const { data: habitData } = trpc.habit.getAll.useQuery({ dateKey: today });
  const { data: week } = trpc.analytics.getWeeklyStats.useQuery({ dateKey: today });
  const { data: garden } = trpc.garden.stats.useQuery();
  const { data: doneGoals } = trpc.goal.getAll.useQuery({ status: "COMPLETED" });
  const { data: characters } = trpc.character.overview.useQuery();
  const { setStatus } = useHabitActions();
  const growing = useFocusGrowth();

  const habits = habitData ?? NO_HABITS;
  const level = garden?.level ?? 1;
  const due = habits.filter((h) => h.dueToday && statusOf(h) !== "skipped");
  const thirsty = due.filter((h) => statusOf(h) === "none");
  const goals = useMemo(() => (doneGoals ?? []).slice(0, 16).map((g) => ({ id: g.id, color: g.color })), [doneGoals]);
  const cast = useMemo(
    () => [...(characters?.active ?? [])].sort((a, b) => b.xp - a.xp).map((c) => ({ id: c.id, color: getArchetype(c.archetype)?.color ?? "#16a34a", stage: c.stage.index })),
    [characters]
  );
  const rate = weekConsistency(week ?? [], today);
  const view: IslandView = {
    level,
    weather: weatherFor(rate ?? 0, rate !== null),
    plots: habits.map((h) => ({ id: h.id, crystal: h.kind === "QUIT", species: h.plantSpecies, stage: getStage(h.streakDays), days: h.streakDays, due: h.dueToday, status: statusOf(h) })),
    goals,
    cast,
    pines: pinesFor(garden?.breakdown.focusMinutes ?? 0),
    growing,
  };

  const act = useCallback(
    async (h: HabitListItem, s: LogStatus) => {
      const i = habits.findIndex((x) => x.id === h.id);
      if (s === "done" && i >= 0) emitSplash(...plotPosition(i, habits.length, level));
      await setStatus(h, s);
    },
    [habits, level, setStatus]
  );

  // Draw once, at the right size: level and pines decide the whole layout
  if (!habitData || !garden || !week || !doneGoals || !characters) return <IslandLoading />;

  return (
    <IslandStage
      view={view}
      onInteract={(id) => {
        const h = habits.find((x) => x.id === id);
        if (h && h.kind !== "QUIT" && statusOf(h) === "none") void act(h, "done");
      }}
    >
      {(controls) => (
        <Hud
          {...controls}
          level={level}
          watered={due.length - thirsty.length}
          total={due.length}
          thirsty={thirsty.length}
          habitCount={habits.length}
          onVacation={!!habits[0]?.onVacation}
          pines={view.pines}
          growing={growing !== null}
          weather={WEATHER_LABEL[view.weather]}
          habit={habits.find((h) => h.id === controls.activeId) ?? null}
          onWaterAll={async () => {
            for (const h of thirsty) await act(h, "done");
          }}
          onSet={act}
        />
      )}
    </IslandStage>
  );
}
