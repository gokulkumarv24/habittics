"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Canvas } from "@react-three/fiber";
import { PerformanceMonitor } from "@react-three/drei";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { localDateKey } from "@/lib/dates";
import { isScheduledOnKey, type Frequency } from "@/lib/streak";
import { getSpecies } from "@/lib/garden";
import { getArchetype } from "@/lib/characters";
import { habitPositions, islandHeight, islandRadiusFor, skyFor, unlockedDecorations, weekConsistency } from "@/lib/island";
import { getStage } from "@/components/garden/plant";
import { weatherFor } from "@/components/dashboard/garden-weather";
import { statusOf, useHabitActions, type HabitListItem, type LogStatus } from "@/hooks/use-habit-actions";
import { initialQuality, QUALITY, type Quality } from "./engine/quality";
import { Crystal, Plant3D } from "./entities/plants";
import { Wanderer } from "./entities/creature";
import { Dock, lanternSpots, Lanterns, Lighthouse, lighthouseSpot, Monuments, monumentSpots, Rainbow, Windmill, windmillSpot } from "./entities/landmarks";
import { emitSplash, useGame } from "./store";
import { CameraRig } from "./systems/camera-rig";
import type { Circle } from "./systems/colliders";
import { useKeyboardInput } from "./systems/input";
import { Player } from "./systems/player";
import { SplashPool } from "./systems/splash-pool";
import { Hud } from "./ui/hud";
import { Clouds, Fireflies, Ocean, Rain, SkyDome, Terrain } from "./world/environment";
import { Lighting } from "./world/lighting";
import { Vegetation } from "./world/vegetation";

const WEATHER = { sunny: "Sunny", partly: "Partly sunny", cloudy: "Overcast", rainy: "Stormy", fresh: "Fresh soil" } as const;

function useMedia(query: string) {
  const [match, setMatch] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setMatch(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, [query]);
  return match;
}

function useDocumentFlag(event: "visibilitychange" | "fullscreenchange", read: () => boolean) {
  const [flag, setFlag] = useState(read);
  useEffect(() => {
    const on = () => setFlag(read());
    document.addEventListener(event, on);
    return () => document.removeEventListener(event, on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event]);
  return flag;
}

/** Local time as fractional hours, refreshed every five minutes. */
function useHours() {
  const read = () => new Date().getHours() + new Date().getMinutes() / 60;
  const [h, setH] = useState(read);
  useEffect(() => {
    const id = setInterval(() => setH(read()), 5 * 60_000);
    return () => clearInterval(id);
  }, []);
  return h;
}

const NO_HABITS: HabitListItem[] = [];

export default function IslandGame() {
  const today = localDateKey();
  const { data: habitData } = trpc.habit.getAll.useQuery({ dateKey: today });
  const { data: week } = trpc.analytics.getWeeklyStats.useQuery({ dateKey: today });
  const { data: garden } = trpc.garden.stats.useQuery();
  const { data: doneGoals } = trpc.goal.getAll.useQuery({ status: "COMPLETED" });
  const { data: characters } = trpc.character.overview.useQuery();
  const { setStatus } = useHabitActions();

  const wrapper = useRef<HTMLDivElement>(null);
  const touch = useMedia("(pointer: coarse)");
  const reducedMotion = useMedia("(prefers-reduced-motion: reduce)");
  const visible = useDocumentFlag("visibilitychange", () => document.visibilityState === "visible");
  const fullscreen = useDocumentFlag("fullscreenchange", () => !!document.fullscreenElement);
  const [quality, setQuality] = useState<Quality>(initialQuality);
  const q = QUALITY[quality];

  const mode = useGame((s) => s.mode);
  const selectedId = useGame((s) => s.selectedId);
  const nearbyId = useGame((s) => s.nearbyId);
  const select = useGame((s) => s.select);
  useKeyboardInput(mode === "explore");
  // Always arrive in overview, whatever state the last visit ended in
  useEffect(() => () => useGame.setState({ mode: "overview", selectedId: null, nearbyId: null }), []);

  const hours = useHours();
  const sky = useMemo(() => skyFor(hours), [hours]);
  const night = sky.phase === "night";
  const level = garden?.level ?? 1;
  const radius = islandRadiusFor(level);
  const has = useMemo(() => new Set(unlockedDecorations(level)), [level]);

  const weather = useMemo(() => {
    const rate = weekConsistency(week ?? [], today);
    return weatherFor(rate ?? 0, rate !== null);
  }, [week, today]);

  const habits = habitData ?? NO_HABITS;
  const spots = useMemo(() => habitPositions(habits.length, radius), [habits.length, radius]);
  const positions = useMemo(() => spots.map(([x, z]) => [x, Math.max(0.08, islandHeight(x, z, radius)), z] as [number, number, number]), [spots, radius]);
  const dueToday = (h: HabitListItem) => h.kind !== "QUIT" && isScheduledOnKey(h.frequency as Frequency, h.customDays, today);
  const due = habits.filter((h) => dueToday(h) && statusOf(h) !== "skipped");
  const thirsty = due.filter((h) => statusOf(h) === "none");

  const goals = useMemo(() => (doneGoals ?? []).slice(0, 16).map((g) => ({ id: g.id, color: g.color })), [doneGoals]);
  const cast = useMemo(() => [...(characters?.active ?? [])].sort((a, b) => b.xp - a.xp), [characters]);
  const lead = cast[0];

  const plots: Circle[] = useMemo(() => habits.map((h, i) => ({ id: h.id, x: spots[i][0], z: spots[i][1], r: 0.5 })), [habits, spots]);
  const obstacles: Circle[] = useMemo(() => {
    const ring = (pts: [number, number][], r: number, id: string) => pts.map(([x, z], i) => ({ id: `${id}${i}`, x, z, r }));
    return [
      ...plots,
      ...ring(monumentSpots(goals.length, radius), 0.45, "goal"),
      ...(has.has("lanterns") ? ring(lanternSpots(radius), 0.12, "lantern") : []),
      ...(has.has("windmill") ? ring([windmillSpot(radius)], 0.7, "windmill") : []),
      ...(has.has("lighthouse") ? ring([lighthouseSpot(radius)], 0.5, "lighthouse") : []),
    ];
  }, [plots, goals.length, radius, has]);

  const act = useCallback(
    async (h: HabitListItem, s: LogStatus) => {
      const i = habits.findIndex((x) => x.id === h.id);
      if (s === "done" && positions[i]) emitSplash(...positions[i]);
      await setStatus(h, s);
    },
    [habits, positions, setStatus]
  );
  const interact = (id: string) => {
    const h = habits.find((x) => x.id === id);
    if (h && h.kind !== "QUIT" && statusOf(h) === "none") void act(h, "done");
  };
  const waterAll = async () => {
    for (const h of thirsty) await act(h, "done");
  };

  const activeId = mode === "explore" ? nearbyId : selectedId;
  const activeIndex = habits.findIndex((h) => h.id === activeId);
  // Anything that changes a shadow-casting shape
  const shadowKey = `${radius}|${goals.length}|${[...has].join()}|${habits.map((h) => `${h.id}${getStage(h.streak?.currentStreak ?? 0)}${h.plantSpecies}`).join()}`;

  return (
    <div
      ref={wrapper}
      className={cn("relative w-full overflow-hidden border bg-sky-200 dark:bg-slate-900", fullscreen ? "h-screen" : "rounded-3xl h-[calc(100dvh-13rem)] lg:h-[calc(100dvh-8rem)] min-h-[440px]")}
    >
      <Canvas
        shadows
        dpr={q.dpr}
        frameloop={visible ? "always" : "never"}
        camera={{ position: [0, 14, 21], fov: 45, near: 0.1, far: 300 }}
        gl={{ antialias: q.antialias, powerPreference: "high-performance" }}
        onPointerMissed={() => select(null)}
        aria-hidden="true"
      >
        <PerformanceMonitor onDecline={() => setQuality("low")} />
        <fog attach="fog" args={[sky.fog, 35, 110]} />
        <SkyDome phase={sky.phase} sun={sky.sun} />
        <Lighting sky={sky} shadowMapSize={q.shadowMap} signature={shadowKey} />
        <Terrain radius={radius} />
        <Ocean night={night} />
        <Vegetation radius={radius} avoid={spots} grassCount={q.grass} flowerCount={q.flowers} reducedMotion={reducedMotion} />
        <Clouds weather={weather} reducedMotion={reducedMotion} />
        <Rain active={weather === "rainy"} reducedMotion={reducedMotion} />
        <Fireflies radius={radius} active={night} reducedMotion={reducedMotion} />

        {habits.map((h, i) => {
          const status = statusOf(h);
          const streak = h.streak?.currentStreak ?? 0;
          const common = { id: h.id, position: positions[i], highlighted: h.id === activeId, phase: i * 0.9, reducedMotion, onSelect: select };
          if (h.kind === "QUIT") return <Crystal key={h.id} {...common} days={streak} slipped={status === "slipped"} />;
          const sp = getSpecies(h.plantSpecies);
          return (
            <Plant3D
              key={h.id}
              {...common}
              stage={getStage(streak)}
              species={sp.id}
              leaf={sp.leaf}
              bloom={sp.bloom}
              wilted={streak === 0 && status !== "done"}
              thirsty={dueToday(h) && status === "none"}
              resting={status === "skipped"}
            />
          );
        })}

        <Monuments goals={goals} radius={radius} />
        {has.has("lanterns") && <Lanterns radius={radius} lit={night || sky.phase === "dusk"} />}
        {has.has("dock") && <Dock radius={radius} />}
        {has.has("windmill") && <Windmill radius={radius} reducedMotion={reducedMotion} />}
        {has.has("lighthouse") && <Lighthouse radius={radius} night={night} reducedMotion={reducedMotion} />}
        {has.has("rainbow") && !night && weather !== "rainy" && <Rainbow radius={radius} />}

        {cast.map((c, i) =>
          i === 0 && mode === "explore" ? null : <Wanderer key={c.id} index={i} color={getArchetype(c.archetype)?.color ?? "#16a34a"} stage={c.stage.index} radius={radius} reducedMotion={reducedMotion} />
        )}
        {mode === "explore" && (
          <Player color={getArchetype(lead?.archetype)?.color ?? "#16a34a"} stage={lead?.stage.index ?? 1} radius={radius} obstacles={obstacles} interactables={plots} reducedMotion={reducedMotion} onInteract={interact} />
        )}
        <SplashPool reducedMotion={reducedMotion} />
        <CameraRig radius={radius} focus={mode === "overview" && activeIndex >= 0 ? positions[activeIndex] : null} reducedMotion={reducedMotion} />
      </Canvas>

      <Hud
        level={level}
        watered={due.length - thirsty.length}
        total={due.length}
        thirsty={thirsty.length}
        habitCount={habits.length}
        weather={WEATHER[weather]}
        habit={habits[activeIndex] ?? null}
        dueToday={activeIndex >= 0 && dueToday(habits[activeIndex])}
        touch={touch}
        fullscreen={fullscreen}
        onFullscreen={document.fullscreenEnabled ? () => void (document.fullscreenElement ? document.exitFullscreen() : wrapper.current?.requestFullscreen()) : null}
        onWaterAll={waterAll}
        onSet={act}
      />
    </div>
  );
}
