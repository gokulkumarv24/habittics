"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { localDateKey } from "@/lib/dates";
import { getStage } from "@/lib/garden";
import { getArchetype } from "@/lib/characters";
import { pinesFor, weekConsistency } from "@/lib/island";
import { buildsOnIsland } from "@/lib/island-build";
import { getDecor, type PlacedItem } from "@/lib/island-decor";
import { visitorName } from "@/lib/island-quest";
import { celebrate } from "@/lib/celebrate";
import { weatherFor } from "@/components/dashboard/garden-weather";
import { remainingNow, useFocusStore } from "@/components/focus/focus-store";
import { statusOf, useHabitActions, type HabitListItem, type LogStatus } from "@/hooks/use-habit-actions";
import { IslandError, IslandLoading } from "./ui/loading";
import { IslandStage, plotPosition, WEATHER_LABEL, type IslandView } from "./island-stage";
import { emitSplash, speak, useGame } from "./store";
import { DecorateBar } from "./ui/decorate-bar";
import { Hud } from "./ui/hud";
import { SkyPanel } from "./ui/sky-panel";
import { TimeLapse } from "./ui/time-lapse";

const NO_HABITS: HabitListItem[] = [];
const NO_DECOR: PlacedItem[] = [];
const NO_PROGRESS = { level: 1, bestStreak: 0, goals: 0, focusMinutes: 0, quests: 0 };
const TZ = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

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

/** Placing decorations: a local draft that is saved as a whole. */
function useDecorating(saved: PlacedItem[], today: string) {
  const utils = trpc.useUtils();
  const [draft, setDraft] = useState<PlacedItem[] | null>(null);
  const [tool, setTool] = useState<string | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  const close = () => {
    setDraft(null);
    setTool(null);
    setSelected(null);
    useGame.setState({ mode: "overview" });
  };
  const save = trpc.island.saveLayout.useMutation({
    onSuccess: (_, v) => {
      utils.island.overview.setData({ dateKey: today, tz: TZ() }, (old) => old && { ...old, decor: v.items });
      toast.success("Island saved");
      close();
    },
    onError: (e) => toast.error("Couldn't save your island", { description: e.message }),
  });
  return {
    draft,
    tool,
    selected,
    saving: save.isPending,
    changed: !!draft && JSON.stringify(draft) !== JSON.stringify(saved),
    open: () => {
      setDraft(saved);
      useGame.setState({ mode: "decorate", selectedId: null });
    },
    close,
    save: () => draft && save.mutate({ dateKey: today, items: draft }),
    pickTool: (id: string) => {
      setSelected(null);
      setTool((t) => (t === id ? null : id));
    },
    rotate: () => setDraft((d) => d && d.map((p, i) => (i === selected ? { ...p, rot: (p.rot + Math.PI / 4) % (Math.PI * 2) } : p))),
    remove: () => {
      setDraft((d) => d && d.filter((_, i) => i !== selected));
      setSelected(null);
    },
    edit: draft && {
      selected,
      onItem: (i: number) => {
        setTool(null);
        setSelected((s) => (s === i ? null : i));
      },
      onGround: (at: { x: number; z: number }, fits: (d: NonNullable<ReturnType<typeof getDecor>>, ignore: number | null) => boolean) => {
        const id = selected !== null ? draft[selected]?.item : tool;
        const d = id ? getDecor(id) : undefined;
        if (!d) return;
        if (!fits(d, selected)) return void toast("It doesn't fit there", { id: "no-fit", description: "Try a free spot away from plants and the water." });
        if (selected !== null) return setDraft(draft.map((p, i) => (i === selected ? { ...p, ...at } : p)));
        if (draft.length >= 80) return void toast("Your island is full", { id: "no-fit" });
        setDraft([...draft, { item: d.id, ...at, rot: 0, at: today }]);
        // Limited things are done once the last one stands
        if (d.max && draft.filter((p) => p.item === d.id).length + 1 >= d.max) setTool(null);
      },
    },
  };
}

/** Your own island: real habits in, real habit logs out. */
export default function IslandGame() {
  const today = localDateKey();
  const habitsQ = trpc.habit.getAll.useQuery({ dateKey: today });
  const weekQ = trpc.analytics.getWeeklyStats.useQuery({ dateKey: today });
  const gardenQ = trpc.garden.stats.useQuery();
  const goalsQ = trpc.goal.getAll.useQuery({ status: "COMPLETED" });
  const charactersQ = trpc.character.overview.useQuery();
  const habitData = habitsQ.data, week = weekQ.data, garden = gardenQ.data, doneGoals = goalsQ.data, characters = charactersQ.data;
  // Anything the island can't be drawn without that failed to load
  const stuck = [habitsQ, weekQ, gardenQ, goalsQ, charactersQ].filter((q) => q.isError && !q.data);
  const { data: island, isError: islandFailed, isFetchedAfterMount: islandFresh } = trpc.island.overview.useQuery({ dateKey: today, tz: TZ() });
  const [lapse, setLapse] = useState<number | null>(null);
  const history = trpc.island.history.useQuery({ dateKey: today, tz: TZ() }, { enabled: false });
  const deco = useDecorating(island?.decor ?? NO_DECOR, today);
  const { setStatus, refresh } = useHabitActions();
  const skyView = useGame((s) => s.mode === "sky");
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
    decor: deco.draft ?? island?.decor ?? NO_DECOR,
    flowers: island?.flowers ?? 0,
    visitor: island?.quest?.completed && island.quest.reward !== "flower" ? island.quest.reward : null,
    builds: useMemo(
      () => buildsOnIsland((island?.builds ?? []).flatMap((b) => [{ kind: b.kind, fraction: b.pieces / b.target }, ...b.finished.map((kind) => ({ kind, fraction: 1 }))])),
      [island?.builds]
    ),
  };

  // A finished quest is celebrated once, when it happens in front of you
  const quest = island?.quest;
  const wasOpen = useRef(false);
  useEffect(() => {
    if (!quest) return;
    if (quest.completed && wasOpen.current) {
      void celebrate("small");
      speak("quest");
      toast.success("Quest finished!", { description: quest.reward === "flower" ? "A rare flower now grows on your island." : `Today ${visitorName(quest.reward)} is visiting.` });
    }
    wasOpen.current = !quest.completed;
  }, [quest]);

  // Creatures greet you, and now and then say something
  const ready = !!habitData && !!garden && !!week && !!doneGoals && !!characters && (!!island || islandFailed);
  const calm = lapse === null && !deco.draft && !skyView;
  useEffect(() => {
    if (!ready || !calm) return;
    const moment = () => (new Date().getHours() < 6 || new Date().getHours() >= 21 ? "night" : "idle") as "night" | "idle";
    const hello = setTimeout(() => speak(moment() === "night" ? "night" : "hello"), 1800);
    const chat = setInterval(() => document.visibilityState === "visible" && speak(moment()), 40_000);
    return () => {
      clearTimeout(hello);
      clearInterval(chat);
    };
  }, [ready, calm]);

  const act = useCallback(
    async (h: HabitListItem, s: LogStatus, batch = false) => {
      const i = habits.findIndex((x) => x.id === h.id);
      if (s === "done" && i >= 0) emitSplash(...plotPosition(i, habits.length, level));
      if (s === "done") speak(thirsty.length === 1 && thirsty[0].id === h.id ? "allDone" : "watered");
      await setStatus(h, s, batch ? { refresh: false } : {});
    },
    [habits, level, setStatus, thirsty]
  );

  // Draw once, at the right size: level and pines decide the whole layout
  if (!ready) return stuck.length ? <IslandError onRetry={() => stuck.forEach((q) => void q.refetch())} /> : <IslandLoading />;

  const frames = history.data ?? [];
  const playLapse = async () => {
    const r = await history.refetch();
    if (!r.data) return void toast.error("Couldn't load your island's history");
    if (r.data.length < 3) return void toast("Your island is brand new", { description: "Come back in a few days to watch it grow." });
    useGame.setState({ mode: "overview", selectedId: null, speech: null });
    setLapse(0);
  };
  // The last frame is the live island, so the film always ends on what you have today
  const frame = lapse !== null && lapse < frames.length - 1 ? frames[lapse] : null;
  const shown: IslandView = frame
    ? {
        level: frame.level,
        weather: "sunny",
        dayKey: frame.key,
        plots: frame.plots.map((p, i) => (p ? { ...p, due: false, status: "none" as const } : { id: `later-${i}`, crystal: false, species: "sprout", stage: 0, days: 0, due: false, status: "none" as const, hidden: true })),
        goals: frame.goals,
        cast: [],
        pines: frame.pines,
        growing: null,
        decor: view.decor.filter((d) => d.at <= frame.key),
        flowers: frame.flowers,
        visitor: null,
        builds: [],
      }
    : view;

  return (
    <IslandStage
      view={shown}
      edit={deco.edit ?? undefined}
      locked={lapse !== null}
      onInteract={(id) => {
        const h = habits.find((x) => x.id === id);
        if (h && h.kind !== "QUIT" && statusOf(h) === "none") void act(h, "done");
      }}
    >
      {(controls) => lapse !== null ? (
        <TimeLapse keys={frames.map((f) => f.key)} index={lapse} onIndex={setLapse} getCanvas={controls.getCanvas} onClose={() => setLapse(null)} />
      ) : skyView ? (
        <SkyPanel />
      ) : deco.draft ? (
        <DecorateBar
          draft={deco.draft}
          tool={deco.tool}
          selected={deco.selected}
          metrics={island?.metrics ?? NO_PROGRESS}
          saving={deco.saving}
          changed={deco.changed}
          onTool={deco.pickTool}
          onRotate={deco.rotate}
          onRemove={deco.remove}
          onCancel={deco.close}
          onSave={deco.save}
        />
      ) : (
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
            // Save one after another, then reload everything once
            for (const h of thirsty) await act(h, "done", true);
            refresh();
          }}
          onSet={(h, s) => act(h, s)}
          quest={island?.quest ?? null}
          builds={island?.builds ?? []}
          onDecorate={island && islandFresh ? deco.open : null} // not from the copy kept on this device: saving that would undo newer changes
          onTimeLapse={playLapse}
          lapseLoading={history.isFetching}
        />
      )}
    </IslandStage>
  );
}
