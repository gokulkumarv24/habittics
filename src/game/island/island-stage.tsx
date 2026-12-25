"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Canvas } from "@react-three/fiber";
import { PerformanceMonitor } from "@react-three/drei";
import { cn } from "@/lib/utils";
import { localDateKey } from "@/lib/dates";
import { getSpecies } from "@/lib/garden";
import { grovePositions, habitPositions, islandHeight, islandRadiusFor, skyFor, unlockedDecorations } from "@/lib/island";
import { SEASON_LOOK, SEASONS, seasonOf, type Season } from "@/lib/season";
import { initialQuality, QUALITY, type Quality } from "./engine/quality";
import { Crystal, Plant3D } from "./entities/plants";
import { Wanderer } from "./entities/creature";
import { Dock, ground, lanternSpots, Lanterns, Lighthouse, lighthouseSpot, Monuments, monumentSpots, Rainbow, Windmill, windmillSpot } from "./entities/landmarks";
import { Grove, PineTree } from "./entities/pines";
import { useGame } from "./store";
import { CameraRig } from "./systems/camera-rig";
import type { Circle } from "./systems/colliders";
import { useKeyboardInput } from "./systems/input";
import { Player } from "./systems/player";
import { useSoundscape } from "./systems/soundscape";
import { SplashPool } from "./systems/splash-pool";
import { Clouds, Fireflies, Ocean, Rain, SkyDome, Terrain } from "./world/environment";
import { Lighting } from "./world/lighting";
import { SeasonParticles } from "./world/season-particles";
import { Vegetation } from "./world/vegetation";

export const WEATHER_LABEL = { sunny: "Sunny", partly: "Partly sunny", cloudy: "Overcast", rainy: "Stormy", fresh: "Fresh soil" } as const;
export type Weather = keyof typeof WEATHER_LABEL;

/** Everything the 3D world needs to know. No queries, no actions. */
export interface IslandView {
  level: number;
  weather: Weather;
  plots: { id: string; crystal: boolean; species: string; stage: number; days: number; due: boolean; status: "done" | "skipped" | "slipped" | "none" }[];
  goals: { id: string; color: string }[];
  /** Lead character first: that's who you walk as */
  cast: { id: string; color: string; stage: number }[];
  pines: number;
  /** Growth (0-1) of the tree for a focus session running right now */
  growing: number | null;
}

/** What the HUD gets back from the stage. */
export interface StageControls {
  touch: boolean;
  fullscreen: boolean;
  onFullscreen: (() => void) | null;
  sound: boolean;
  onSound: () => void;
  season: SeasonChoice;
  onSeason: (s: SeasonChoice) => void;
  activeId: string | null;
}
export type SeasonChoice = Season | "auto";
const SEASON_KEY = "habitflow:island-season";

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

const mix = (color: string, tint: string, amount: number) => `#${new THREE.Color(color).lerp(new THREE.Color(tint), amount).getHexString()}`;

/** Draws any island (yours or a partner's) and runs walking, camera, sound and seasons. */
export function IslandStage({ view, onInteract, children }: { view: IslandView; onInteract: (id: string) => void; children: (c: StageControls) => React.ReactNode }) {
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
  const activeId = mode === "explore" ? nearbyId : selectedId;
  useKeyboardInput(mode === "explore");
  // Always arrive in overview, whatever state the last visit ended in
  useEffect(() => () => useGame.setState({ mode: "overview", selectedId: null, nearbyId: null }), []);

  const { level, weather, plots, goals, cast, pines, growing } = view;
  const hours = useHours();
  const sky = useMemo(() => skyFor(hours), [hours]);
  const night = sky.phase === "night";
  const radius = islandRadiusFor(level);
  const has = useMemo(() => new Set(unlockedDecorations(level)), [level]);

  const [choice, setChoice] = useState<SeasonChoice>(() => {
    const saved = localStorage.getItem(SEASON_KEY);
    return SEASONS.find((s) => s === saved) ?? "auto";
  });
  const season = choice === "auto" ? seasonOf(localDateKey()) : choice;
  const look = SEASON_LOOK[season];
  const stormy = weather === "rainy";
  const raining = stormy && season !== "winter"; // in winter a storm is heavy snow
  const [sound, toggleSound] = useSoundscape({ rain: raining, night, winter: season === "winter" });

  const spots = useMemo(() => habitPositions(plots.length, radius), [plots.length, radius]);
  const positions = useMemo(() => spots.map(([x, z]) => [x, Math.max(0.08, islandHeight(x, z, radius)), z] as [number, number, number]), [spots, radius]);
  const ids = plots.map((p) => p.id).join();
  const interactables: Circle[] = useMemo(() => ids.split(",").filter(Boolean).map((id, i) => ({ id, x: spots[i][0], z: spots[i][1], r: 0.5 })), [ids, spots]);

  const fixed: Circle[] = useMemo(() => {
    const ring = (pts: [number, number][], r: number, id: string) => pts.map(([x, z], i) => ({ id: `${id}${i}`, x, z, r }));
    return [
      ...interactables,
      ...ring(monumentSpots(goals.length, radius), 0.45, "goal"),
      ...(has.has("lanterns") ? ring(lanternSpots(radius), 0.12, "lantern") : []),
      ...(has.has("windmill") ? ring([windmillSpot(radius)], 0.7, "windmill") : []),
      ...(has.has("lighthouse") ? ring([lighthouseSpot(radius)], 0.5, "lighthouse") : []),
    ];
  }, [interactables, goals.length, radius, has]);
  // One spare spot for the tree that is growing now
  const grove = useMemo(() => grovePositions(pines + 1, radius, fixed), [pines, radius, fixed]);
  const planted = useMemo(() => grove.slice(0, pines), [grove, pines]);
  const nursery = grove[pines];
  const obstacles: Circle[] = useMemo(() => [...fixed, ...grove.map(([x, z], i) => ({ id: `pine${i}`, x, z, r: 0.22 }))], [fixed, grove]);
  const pineColor = mix("#2f8f4e", look.leafTint, season === "winter" ? 0.45 : 0);

  const activeIndex = plots.findIndex((p) => p.id === activeId);
  // Anything that changes a shadow-casting shape
  const shadowKey = `${radius}|${goals.length}|${pines}|${Math.floor((growing ?? 0) * 8)}|${[...has].join()}|${plots.map((p) => `${p.id}${p.stage}${p.species}`).join()}`;
  const me = cast[0] ?? { color: "#16a34a", stage: 1 };

  return (
    <div ref={wrapper} className={cn("relative w-full overflow-hidden border bg-sky-200 dark:bg-slate-900", fullscreen ? "h-screen" : "rounded-3xl h-[calc(100dvh-13rem)] lg:h-[calc(100dvh-8rem)] min-h-[440px]")}>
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
        <Terrain radius={radius} look={look} />
        <Ocean night={night} />
        <Vegetation radius={radius} avoid={spots} grassCount={season === "winter" ? Math.round(q.grass * 0.35) : q.grass} flowerCount={Math.round(q.flowers * look.flowers)} blade={look.blade} reducedMotion={reducedMotion} />
        <Clouds weather={weather} reducedMotion={reducedMotion} />
        <Rain active={raining} reducedMotion={reducedMotion} />
        <SeasonParticles key={season} season={season} heavy={stormy && season === "winter"} reducedMotion={reducedMotion} />
        <Fireflies radius={radius} active={night && season !== "winter"} reducedMotion={reducedMotion} />

        {plots.map((p, i) => {
          const common = { id: p.id, position: positions[i], highlighted: p.id === activeId, phase: i * 0.9, reducedMotion, onSelect: select };
          if (p.crystal) return <Crystal key={p.id} {...common} days={p.days} slipped={p.status === "slipped"} />;
          const sp = getSpecies(p.species);
          return (
            <Plant3D
              key={p.id}
              {...common}
              stage={p.stage}
              species={sp.id}
              leaf={sp.id === "cactus" ? sp.leaf : mix(sp.leaf, look.leafTint, look.leafMix)}
              bloom={sp.bloom}
              wilted={p.stage === 0 && p.status !== "done"}
              thirsty={p.due && p.status === "none"}
              resting={p.status === "skipped"}
            />
          );
        })}

        <Grove spots={planted} radius={radius} color={pineColor} />
        {growing !== null && nursery && (
          <group position={[nursery[0], ground(nursery[0], nursery[1], radius), nursery[1]]}>
            <PineTree growth={growing} color={pineColor} />
          </group>
        )}
        <Monuments goals={goals} radius={radius} />
        {has.has("lanterns") && <Lanterns radius={radius} lit={night || sky.phase === "dusk"} />}
        {has.has("dock") && <Dock radius={radius} />}
        {has.has("windmill") && <Windmill radius={radius} reducedMotion={reducedMotion} />}
        {has.has("lighthouse") && <Lighthouse radius={radius} night={night} reducedMotion={reducedMotion} />}
        {has.has("rainbow") && !night && !stormy && <Rainbow radius={radius} />}

        {cast.map((c, i) => (i === 0 && mode === "explore" ? null : <Wanderer key={c.id} index={i} color={c.color} stage={c.stage} radius={radius} reducedMotion={reducedMotion} />))}
        {mode === "explore" && <Player color={me.color} stage={me.stage} radius={radius} obstacles={obstacles} interactables={interactables} reducedMotion={reducedMotion} onInteract={onInteract} />}
        <SplashPool reducedMotion={reducedMotion} />
        <CameraRig radius={radius} focus={mode === "overview" && activeIndex >= 0 ? positions[activeIndex] : null} reducedMotion={reducedMotion} />
      </Canvas>

      {children({
        touch,
        fullscreen,
        onFullscreen: document.fullscreenEnabled ? () => void (document.fullscreenElement ? document.exitFullscreen() : wrapper.current?.requestFullscreen()) : null,
        sound,
        onSound: toggleSound,
        season: choice,
        onSeason: (s) => {
          localStorage.setItem(SEASON_KEY, s);
          setChoice(s);
        },
        activeId,
      })}
    </div>
  );
}

/** Where a plot stands, for effects triggered outside the canvas. */
export function plotPosition(index: number, count: number, level: number): [number, number, number] {
  const radius = islandRadiusFor(level);
  const [x, z] = habitPositions(count, radius)[index];
  return [x, Math.max(0.08, islandHeight(x, z, radius)), z];
}
