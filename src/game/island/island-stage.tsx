"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { Canvas, useThree, type ThreeEvent } from "@react-three/fiber";
import { cn } from "@/lib/utils";
import { localDateKey } from "@/lib/dates";
import { getSpecies } from "@/lib/garden";
import { grovePositions, habitPositions, islandHeight, islandRadiusFor, skyFor, unlockedDecorations } from "@/lib/island";
import { canPlace, getDecor, type DecorItem, type PlacedItem } from "@/lib/island-decor";
import { moodFor, overcast } from "@/lib/island-mood";
import { SEASON_LOOK, SEASONS, seasonOf, type Season } from "@/lib/season";
import { Governor, Ticker } from "./engine/governor";
import { detectCeiling, detectQuality, QUALITY_KEY, settingsFor, recall, remember, TIERS, type Quality, type QualityChoice } from "./engine/quality";
import { Crystal, Plant3D } from "./entities/plants";
import { Companion, type CrewMember } from "./entities/creature";
import { DECOR_PARTS, PartBatch, PoppingBatch, RARE_FLOWERS, type Placement } from "./entities/parts";
import { SharedBuilds, type IslandBuild } from "./entities/shared-builds";
import { geo, mat } from "./engine/assets";
import { Dock, ground, lanternSpots, Lanterns, Lighthouse, lighthouseSpot, Monuments, monumentSpots, Rainbow, Windmill, windmillSpot } from "./entities/landmarks";
import { Grove, PineTree } from "./entities/pines";
import { setLamps, ventsOf } from "./entities/lamps";
import { uCloudShade, uGiLight, uGround, uKey, uSunColor, uSunDir } from "./engine/surface";
import { bakeGi, type Bouncer } from "./world/gi";
import { CAMP, palmSpots, Scenery } from "./world/scenery";
import { ISLAND_FRAME } from "./ui/loading";
import { useGame } from "./store";
import { CameraRig } from "./systems/camera-rig";
import { resolveCollisions, SpatialGrid, type Circle } from "./systems/colliders";
import { Film } from "./systems/film";
import { WarmUp } from "./systems/warm-up";
import { Mirror, NO_MIRROR } from "./systems/mirror";
import { installSoftShadows } from "./engine/soft-shadows";
import { useKeyboardInput } from "./systems/input";
import { Player } from "./systems/player";
import { useSoundscape } from "./systems/soundscape";
import { SplashPool } from "./systems/splash-pool";
import { Butterflies, Fireflies, Footprints, JumpingFish } from "./world/life";
import { Lighting } from "./world/lighting";
import { Sea } from "./world/sea";
import { LampHalos, SunShafts } from "./world/shafts";
import { SeasonParticles } from "./world/season-particles";
import { COVER, VolumeClouds } from "./world/clouds";
import { Heavens, NAMES, type SkyBody } from "./world/heavens";
import { direction, lightHours, phaseAngle, placeFromClock, sunTimes, throughLens, whereIs, type BodyId, type Vec } from "@/lib/ephemeris";
import { Studio } from "./world/studio";
import { Mist, Vapour } from "./world/vapour";
import { Terrain } from "./world/terrain";
import { Vegetation } from "./world/vegetation";

export const WEATHER_LABEL = { sunny: "Sunny", partly: "Partly sunny", cloudy: "Overcast", rainy: "Stormy", fresh: "Fresh soil" } as const;
export type Weather = keyof typeof WEATHER_LABEL;

/** Everything the 3D world needs to know. No queries, no actions. */
export interface IslandView {
  level: number;
  weather: Weather;
  plots: { id: string; crystal: boolean; species: string; stage: number; days: number; due: boolean; status: "done" | "skipped" | "slipped" | "none"; hidden?: boolean }[];
  goals: { id: string; color: string }[];
  /** Lead character first: that's who you walk as */
  cast: { id: string; color: string; stage: number }[];
  pines: number;
  /** Growth (0-1) of the tree for a focus session running right now */
  growing: number | null;
  decor: PlacedItem[];
  /** Rare flowers earned from quests */
  flowers: number;
  /** Animal visiting today */
  visitor: string | null;
  builds: IslandBuild[];
  /** Day shown, when it isn't today (time-lapse) */
  dayKey?: string;
}

/** Decorating: taps on the ground and on placed things, reported in island fractions. */
export interface StageEdit {
  selected: number | null;
  onGround: (at: { x: number; z: number }, fits: (d: DecorItem, ignore: number | null) => boolean) => void;
  onItem: (index: number) => void;
}

/** Walks beside you while you have no other characters. */
const PIP: CrewMember = { id: "pip", color: "#facc15", stage: 1 };
const nothing = () => {};
installSoftShadows();

/** What the HUD gets back from the stage. */
export interface StageControls {
  touch: boolean;
  fullscreen: boolean;
  onFullscreen: () => void;
  sound: boolean;
  onSound: () => void;
  season: SeasonChoice;
  onSeason: (s: SeasonChoice) => void;
  quality: QualityChoice;
  /** The tier in use right now */
  tier: Quality;
  onQuality: (q: QualityChoice) => void;
  activeId: string | null;
  getCanvas: () => HTMLCanvasElement | null;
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

const IDS = Object.keys(NAMES) as BodyId[];
/** The real sky for a moment: positions, phases, and the light that belongs to it. */
function useSky(hours: number, days: number, squeeze: number) {
  return useMemo(() => {
    const midnight = new Date();
    midnight.setHours(0, 0, 0, 0);
    midnight.setDate(midnight.getDate() + days);
    const start = midnight.getTime(), time = start + hours * 3_600_000, place = placeFromClock(midnight.getTimezoneOffset());
    const seen = IDS.map((id) => ({ id, ...whereIs(id, time, place) })), sunReal = seen[IDS.indexOf("sun")], moonReal = seen[IDS.indexOf("moon")];
    const sun = throughLens(sunReal.alt, sunReal.az, squeeze), moon = throughLens(moonReal.alt, moonReal.az, squeeze);
    const bodies: SkyBody[] = seen.map((b) => {
      const p = throughLens(b.alt, b.az, squeeze), a = (phaseAngle(b.id, time) * Math.PI) / 180;
      const dx = sun.azimuth - p.azimuth, dy = sun.elevation - p.elevation, l = Math.hypot(dx, dy) || 1;
      return { id: b.id, ...p, light: [(dx / l) * Math.sin(a), (dy / l) * Math.sin(a), Math.cos(a)] };
    });
    const sunUp = sunReal.alt > -4;
    const lamp = sunUp ? { at: sun, alt: sunReal.alt } : { at: moonReal.alt > 3 ? moon : { azimuth: 25, elevation: 14 }, alt: Math.max(30, moonReal.alt) };
    const side = (((lamp.at.azimuth * 0.54) / squeeze) * Math.PI) / 180;
    return {
      bodies,
      lightHours: lightHours(hours, sunTimes(start, place)),
      dark: THREE.MathUtils.clamp((-sunReal.alt - 3) / 10, 0, 1),
      light: [Math.sin(side) * 24, 9 + (Math.max(0, lamp.alt) / 90) * 26, -Math.cos(side) * 11] as Vec,
      glitter: direction(lamp.at.azimuth, Math.max(2, lamp.at.elevation)),
      dayKey: localDateKey(new Date(time)),
    };
  }, [hours, days, squeeze]);
}

/** No glitter on the water when clouds hide the Sun */
const OVERHEAD: Vec = [0, 1, 0];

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
export function IslandStage({ view, edit, locked = false, onInteract, children }: { view: IslandView; edit?: StageEdit; locked?: boolean; onInteract: (id: string) => void; children: (c: StageControls) => React.ReactNode }) {
  const wrapper = useRef<HTMLDivElement>(null);
  const touch = useMedia("(pointer: coarse)");
  const tall = useMedia("(orientation: portrait)");
  const reducedMotion = useMedia("(prefers-reduced-motion: reduce)");
  const visible = useDocumentFlag("visibilitychange", () => document.visibilityState === "visible");
  const fullscreen = useDocumentFlag("fullscreenchange", () => !!document.fullscreenElement);
  // iPhones have no fullscreen for web pages, so the island can also simply cover the page
  const [cover, setCover] = useState(false);
  useEffect(() => {
    document.documentElement.classList.add("island-page"); // the bar over the 3D picture must not blur it
    return () => document.documentElement.classList.remove("island-page");
  }, []);
  useEffect(() => {
    if (!cover) return;
    document.documentElement.classList.add("island-full"); // hides the header and navigation bar
    window.scrollTo(0, 0);
    return () => document.documentElement.classList.remove("island-full");
  }, [cover]);
  const [quality, setQuality] = useState<QualityChoice>(() => TIERS.find((t) => t === localStorage.getItem(QUALITY_KEY)) ?? "auto");
  const [learned] = useState(recall);
  const [device] = useState(() => learned?.tier ?? detectQuality());
  const [autoTier, setAutoTier] = useState<Quality>(device);
  const tier = quality === "auto" ? autoTier : quality;
  const q = settingsFor(tier, touch);
  const [ceiling] = useState(() => detectCeiling(touch));
  const [smoothEdges] = useState(tier !== "low"); // fixed once the canvas exists

  const ready = useGame((s) => s.ready);
  const mode = useGame((s) => s.mode);
  const selectedId = useGame((s) => s.selectedId);
  const nearbyId = useGame((s) => s.nearbyId);
  const select = useGame((s) => s.select);
  const activeId = mode === "explore" ? nearbyId : selectedId;
  useKeyboardInput(mode === "explore");
  // Always arrive in overview, whatever state the last visit ended in
  useEffect(() => () => useGame.setState({ mode: "overview", selectedId: null, nearbyId: null, speech: null }), []);

  const { level, weather, plots, goals, cast, pines, growing, decor, flowers, visitor, builds } = view;
  const clockHours = useHours();
  const picked_ = useGame((s) => s.time);
  const sky3 = useSky(picked_?.hours ?? clockHours, picked_?.days ?? 0, tall ? 0.2 : 0.36); // a phone sees less to the sides
  // The light follows the real Sun: `hours` is the clock, stretched to today's sunrise and sunset
  const hours = sky3.lightHours;
  const sky = useMemo(() => skyFor(hours), [hours]);
  const night = sky.phase === "night";
  // Shadows and highlights come from where the Sun (or the Moon) really is
  const moon: Vec = sky3.light;
  const radius = islandRadiusFor(level);
  const has = useMemo(() => new Set(unlockedDecorations(level)), [level]);

  const [choice, setChoice] = useState<SeasonChoice>(() => {
    const saved = localStorage.getItem(SEASON_KEY);
    return SEASONS.find((s) => s === saved) ?? "auto";
  });
  const season = choice === "auto" ? seasonOf(view.dayKey ?? sky3.dayKey) : choice;
  const look = SEASON_LOOK[season];
  const stormy = weather === "rainy";
  const mood = useMemo(() => (stormy ? overcast(moodFor(hours, season)) : moodFor(hours, season)), [hours, season, stormy]);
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
  // Decorations keep their place, stepping aside if a new plant grew there
  const placed = useMemo(() => {
    const plants = new SpatialGrid(2);
    interactables.forEach((c) => plants.insert(c));
    return decor.map((p) => {
      const d = getDecor(p.item)!;
      let x = p.x * radius, z = p.z * radius;
      if (!d.flat) [x, z] = resolveCollisions(x, z, d.r * 0.9, plants);
      return { x, z, rot: p.rot, r: d.r, flat: !!d.flat, item: p.item };
    });
  }, [decor, radius, interactables]);
  // Pines need 0.75 of room around things, decorations only 0.3
  const avoid = useMemo(() => [...fixed, ...placed.map((p) => ({ x: p.x, z: p.z, r: p.r - 0.45 }))], [fixed, placed]);
  // One spare spot for the tree that is growing now
  const grove = useMemo(() => grovePositions(pines + 1, radius, avoid), [pines, radius, avoid]);
  const planted = useMemo(() => grove.slice(0, pines), [grove, pines]);
  const nursery = grove[pines];
  const palms = useMemo(() => palmSpots(radius, [...avoid, ...grove.map(([x, z]) => ({ x, z, r: 0.4 }))]), [radius, avoid, grove]);
  // A camp keeps you company until the first few plants stand
  const camp = plots.length < 3 && !edit;
  const fire = useMemo(() => (camp ? [{ item: "campfire", x: CAMP.fire[0], z: CAMP.fire[1], rot: 0 }] : []), [camp]);
  const fireParts: Placement[] = useMemo(() => fire.map((f) => ({ parts: DECOR_PARTS.campfire, x: f.x, y: ground(f.x, f.z, radius), z: f.z, rot: 0 })), [fire, radius]);
  const obstacles: Circle[] = useMemo(
    () => [...fixed, ...palms.map((p, i) => ({ id: `palm${i}`, x: p.x, z: p.z, r: 0.2 })), ...(camp ? [{ id: "tent", x: CAMP.tent[0], z: CAMP.tent[1], r: 0.95 }, { id: "fire", x: CAMP.fire[0], z: CAMP.fire[1], r: 0.4 }] : []), ...grove.map(([x, z], i) => ({ id: `pine${i}`, x, z, r: 0.22 })), ...placed.filter((p) => !p.flat).map((p, i) => ({ id: `decor${i}`, x: p.x, z: p.z, r: p.r * 0.85 }))],
    [fixed, grove, placed, palms, camp]
  );
  const obstacleGrid = useMemo(() => {
    const g = new SpatialGrid(2);
    obstacles.forEach((o) => g.insert(o));
    return g;
  }, [obstacles]);
  const props: Placement[] = useMemo(() => placed.map((p) => ({ parts: DECOR_PARTS[p.item], x: p.x, y: ground(p.x, p.z, radius), z: p.z, rot: p.rot })), [placed, radius]);
  const rare: Placement[] = useMemo(
    () => grovePositions(Math.min(flowers, 40), radius, avoid, 3.7).map(([x, z], i) => ({ parts: RARE_FLOWERS[i % RARE_FLOWERS.length], x, y: ground(x, z, radius), z, rot: i })),
    [flowers, radius, avoid]
  );
  // Grass stays out from under plants and decorations
  const growingAt = plots.map((p, i) => (p.hidden ? "" : i)).join();
  const paths = useMemo(() => spots.filter((_, i) => growingAt.split(",")[i] !== ""), [spots, growingAt]);
  const bare = useMemo(() => [...spots, ...placed.map((p): [number, number] => [p.x, p.z])], [spots, placed]);

  const crew: CrewMember[] = useMemo(() => {
    if (locked) return [];
    const others: CrewMember[] = mode === "explore" ? cast.slice(1) : cast;
    return [...(others.length ? others : [PIP]), ...(visitor ? [{ id: `visitor-${visitor}`, color: "", stage: 3, visitor }] : [])];
  }, [cast, mode, visitor, locked]);
  const speech = useGame((s) => s.speech);
  const tapGround = (e: ThreeEvent<MouseEvent>) => {
    if (!edit || e.delta > 8) return; // a drag turns the camera
    const { x, z } = e.point;
    edit.onGround({ x: x / radius, z: z / radius }, (d, ignore) => canPlace(d, x, z, islandHeight(x, z, radius), fixed, placed.filter((_, i) => i !== ignore)));
  };
  // Lamps glow from dusk to dawn, a little at golden hour
  const glow = night ? 1 : THREE.MathUtils.clamp((2.6 - mood.sunPower) / 1.2, 0, 0.85);
  useEffect(() => {
    setLamps({ radius, props: [...fire, ...placed], lanterns: has.has("lanterns"), lighthouse: has.has("lighthouse"), power: glow * 1.5 });
    uCloudShade.value = night ? 0 : weather === "sunny" ? 0.26 : stormy ? 0.12 : 0.34;
  }, [radius, placed, fire, has, glow, night, weather, stormy]);
  useEffect(() => {
    // High has real reflections of the softbox; the others get this cheap stand-in
    uKey.value.set(mood.sun).multiplyScalar(q.studio ? 0 : mood.sunPower * 0.15);
  }, [mood, q.studio]);
  const palmLeaf = mix("#4f9a3c", look.leafTint, season === "autumn" ? 0.2 : 0);
  const pineColor = mix("#2f8f4e", look.leafTint, season === "winter" ? 0.4 : 0);
  // Anything that changes a shadow-casting shape
  const shadowKey = `${radius}|${goals.length}|${pines}|${camp}|${Math.floor((growing ?? 0) * 8)}|${[...has].join()}|${plots.map((p) => `${p.id}${p.stage}${p.species}${p.hidden ? 0 : 1}`).join()}|${placed.map((p) => `${p.item}${p.x.toFixed(2)},${p.z.toFixed(2)},${p.rot}`).join()}|${flowers}|${builds.map((b) => b.kind + b.fraction).join()}`;
  // Global illumination: who stands where, how tall, and in which colour
  useEffect(() => {
    const items: Bouncer[] = plots.flatMap((p, i) => {
      if (p.hidden) return [];
      const [x, z] = spots[i], sp = getSpecies(p.species);
      if (p.crystal) return [{ x, z, r: 0.45, h: 1, color: "#2dd4bf" }];
      return [{ x, z, r: 0.3 + p.stage * 0.09, h: 0.3 + p.stage * 0.42, color: p.stage >= 5 && sp.id !== "sprout" ? sp.bloom : mix(sp.leaf, look.leafTint, look.leafMix) }];
    });
    for (const [x, z] of planted) items.push({ x, z, r: 0.45, h: 1.5, color: look.snow ? "#b9c9cc" : pineColor });
    for (const p of placed) if (!p.flat) items.push({ x: p.x, z: p.z, r: p.r * 0.85, h: PROP_LOOK[p.item]?.[0] ?? 0.6, color: PROP_LOOK[p.item]?.[1] ?? "#b6c0cc" });
    if (has.has("windmill")) { const [x, z] = windmillSpot(radius); items.push({ x, z, r: 0.6, h: 2.6, color: "#f0ece4" }); }
    if (has.has("lighthouse")) { const [x, z] = lighthouseSpot(radius); items.push({ x, z, r: 0.45, h: 2.8, color: "#f3c9c9" }); }
    for (const [x, z] of monumentSpots(goals.length, radius)) items.push({ x, z, r: 0.35, h: 1.6, color: "#d5dbe4" });
    bakeGi(items, radius);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shadowKey, look]);
  useEffect(() => {
    uGround.value.set(look.lush);
    uSunDir.value.set(...sky3.glitter).normalize();
    uSunColor.value.set(mood.sun).multiplyScalar(mood.sunPower * (night ? 0.08 : 0.2));
    uGiLight.value.set(mood.sun).multiplyScalar(mood.sunPower * 0.2).add(new THREE.Color(mood.fill).multiplyScalar(mood.fillPower * 0.08));
  }, [look, moon, mood, night]);
  const cold = season === "winter" || hours < 8 || night;
  const lily = plots.map((p, i) => (p.species === "lotus" && p.stage >= 2 && !p.hidden && !p.crystal ? i : "")).join();
  const vents = useMemo(() => ventsOf({ radius, props: [...fire, ...placed], cold, warmWater: lily.split(",").filter(Boolean).map((i) => ({ x: spots[+i][0], z: spots[+i][1] })) }), [radius, placed, fire, cold, lily, spots]);
  const vapourLight = useMemo(() => new THREE.Color(mood.sun).multiplyScalar(mood.sunPower * 0.16).add(new THREE.Color(mood.fill).multiplyScalar(mood.fillPower * 0.3)), [mood]);
  const mist = (hours < 8.5 || night ? 0.5 : stormy ? 0.4 : season === "winter" ? 0.3 : season === "autumn" ? 0.22 : 0.1) * (q.mist ? 1 : 0);
  // Sunbeams show when the sun is low and the air is damp
  const lowSun = Math.max(1 - Math.abs(hours - 7.4) / 1.8, 1 - Math.abs(hours - 17.2) / 1.9, 0);
  const beams = q.shafts && !night && !stormy ? 0.05 + lowSun * 0.3 : 0;
  // Double tap (or double click) on the ground flies there
  const lastTap = useRef({ t: 0, x: 0, z: 0 });
  const tapLand = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 8 || mode !== "overview") return;
    const { x, z } = e.point, was = lastTap.current, now = performance.now();
    if (now - was.t < 350 && Math.hypot(x - was.x, z - was.z) < 3) useGame.getState().live.view = { kind: "fly", x, z };
    lastTap.current = { t: now, x, z };
  };
  const picked = edit && edit.selected !== null ? placed[edit.selected] : undefined;

  const activeIndex = plots.findIndex((p) => p.id === activeId);
  const me = cast[0] ?? { color: "#16a34a", stage: 1 };

  return (
    <div ref={wrapper} data-no-pull className={cn("overflow-hidden bg-sky-200 dark:bg-slate-900 touch-none select-none", fullscreen ? "relative w-full h-screen" : cover ? cn(ISLAND_FRAME, "h-[100dvh]") : ISLAND_FRAME)} style={{ "--dock": fullscreen || cover ? "0.75rem" : "6rem" } as React.CSSProperties}>
      <Canvas
        shadows={q.cinematic ? "basic" : "percentage"}
        dpr={q.dpr}
        frameloop={visible ? "always" : "never"}
        camera={{ position: [0, 14, 21], fov: 45, near: 0.1, far: 300 }}
        gl={{ antialias: smoothEdges && !q.film, powerPreference: "high-performance" }}
        onCreated={({ gl, camera }) => void (camera.layers.enable(NO_MIRROR), ((gl.toneMapping = THREE.ACESFilmicToneMapping), (gl.toneMappingExposure = 0.95)))}
        onPointerMissed={() => select(null)}
        aria-hidden="true"
      >
        <Ticker still={reducedMotion} />
        <Governor tier={tier} auto={quality === "auto"} ceiling={learned?.ceiling === "medium" ? "medium" : ceiling} onTier={(t) => (remember(tier, t), setAutoTier(t))} />
        <fog attach="fog" args={[mood.horizon, 90, 240]} />
        <Heavens mood={mood} bodies={sky3.bodies} named={mode === "sky"} night={sky3.dark} stars={q.stars} still={reducedMotion} cloudy={stormy} cover={COVER[weather]} />
        <Lighting mood={mood} sun={moon} studio={q.studio} shadowMapSize={q.shadowMap} signature={`${shadowKey}|${season}`} />
        <group onClick={edit ? tapGround : locked ? undefined : tapLand}>
          <Terrain radius={radius} look={look} spots={paths} />
        </group>
        <Sea radius={radius} mood={mood} sun={stormy ? OVERHEAD : sky3.glitter} />
        <Vegetation radius={radius} avoid={bare} paths={paths} season={season} look={look} grassCount={season === "winter" ? Math.round(q.grass * 0.3) : q.grass} flowerCount={Math.round(q.flowers * look.flowers)} detail={q.detail} />
        {q.cloudSteps ? <VolumeClouds night={sky3.dark} weather={weather} mood={mood} sun={moon} steps={q.cloudSteps} reducedMotion={reducedMotion} /> : null}
        {q.studio && <Studio mood={mood} strength={night ? 0.4 : season === "winter" ? 0.3 : 0.42} />}
        {beams > 0.02 && <SunShafts mood={mood} sun={moon} amount={beams} radius={radius} count={touch ? Math.ceil(q.shafts / 2) : q.shafts} />}
        {glow > 0 && <Halos />}
        {q.cinematic && <Mirror />}
        {!reducedMotion && <Air vents={vents} light={vapourLight} detail={q.detail} />}
        {mist > 0 && <Mist radius={radius} amount={mist} light={vapourLight} count={touch ? Math.ceil(q.mist / 2) : q.mist} />}
        <Weathering radius={radius} season={season} heavy={stormy && season === "winter"} raining={raining} night={night} detail={q.detail} reducedMotion={reducedMotion} />
        {night && season !== "winter" && <Fireflies radius={radius} reducedMotion={reducedMotion} />}
        {!night && !stormy && !reducedMotion && season !== "winter" && <Butterflies spots={paths} radius={radius} count={season === "autumn" ? 3 : 6} />}
        {!reducedMotion && <JumpingFish radius={radius} />}
        {mode === "explore" && <Footprints radius={radius} snow={season === "winter"} />}

        {plots.map((p, i) => {
          if (p.hidden) return null;
          const common = { id: p.id, position: positions[i], highlighted: p.id === activeId, phase: i * 0.9, reducedMotion, onSelect: edit || locked ? nothing : select };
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
              watered={p.status === "done"}
              snow={look.snow}
            />
          );
        })}

        <Grove spots={planted} radius={radius} color={pineColor} snow={look.snow} />
        {growing !== null && nursery && (
          <group position={[nursery[0], ground(nursery[0], nursery[1], radius), nursery[1]]}>
            <PineTree growth={growing} color={pineColor} />
          </group>
        )}
        <PoppingBatch placements={props} onPick={edit?.onItem} />
        <Scenery radius={radius} palms={palms} camp={camp} grass={look.lush} leaf={palmLeaf} snow={look.snow} />
        {camp && <PartBatch placements={fireParts} />}
        <PartBatch placements={rare} />
        <SharedBuilds builds={builds} radius={radius} reducedMotion={reducedMotion} />
        {picked && <mesh geometry={geo.ring()} material={mat("#fde047", { basic: true, opacity: 0.95 })} position={[picked.x, ground(picked.x, picked.z, radius) + 0.14, picked.z]} scale={picked.r * 1.7 + 0.2} />}
        <Monuments goals={goals} radius={radius} />
        {has.has("lanterns") && <Lanterns radius={radius} lit={night || sky.phase === "dusk"} />}
        {has.has("dock") && <Dock radius={radius} />}
        {has.has("windmill") && <Windmill radius={radius} reducedMotion={reducedMotion} />}
        {has.has("lighthouse") && <Lighthouse radius={radius} night={night} reducedMotion={reducedMotion} />}
        {has.has("rainbow") && !night && !stormy && <Rainbow radius={radius} />}

        {crew.map((c, i) => <Companion key={c.id} who={c} index={i} radius={radius} grid={obstacleGrid} night={night} speech={speech && speech.n % crew.length === i ? speech.text : null} reducedMotion={reducedMotion} />)}
        {mode === "explore" && <Player color={me.color} stage={me.stage} radius={radius} grid={obstacleGrid} interactables={interactables} reducedMotion={reducedMotion} onInteract={onInteract} />}
        <SplashPool reducedMotion={reducedMotion} />
        {q.film && <Film key={tier} mood={mood} season={season} night={night || sky.phase === "dusk"} soft={mode === "overview"} depth={q.film.focus === "lens"} samples={q.film.samples} scale={q.film.scale} onUnsupported={() => { remember("high", "low"); setQuality("auto"); setAutoTier("low"); }} />}
        <WarmUp film={!!q.film} />
        <CameraRig radius={radius} focus={mode === "overview" && activeIndex >= 0 ? positions[activeIndex] : null} reducedMotion={reducedMotion} />
      </Canvas>
      <div aria-hidden={ready} className={cn("absolute inset-0 grid place-items-center bg-sky-200 dark:bg-slate-900 pointer-events-none transition-opacity duration-700", ready && "opacity-0")}>
        {!ready && <p role="status" className="text-sm font-medium text-sky-900 dark:text-sky-100 motion-safe:animate-pulse">Getting your island ready…</p>}
      </div>

      {children({
        touch,
        fullscreen: fullscreen || cover,
        onFullscreen: document.fullscreenEnabled ? () => void (document.fullscreenElement ? document.exitFullscreen() : wrapper.current?.requestFullscreen()) : () => setCover((c) => !c),
        sound,
        onSound: toggleSound,
        season: choice,
        onSeason: (s) => {
          localStorage.setItem(SEASON_KEY, s);
          setChoice(s);
        },
        quality,
        tier,
        onQuality: (v) => {
          if (v === "auto") localStorage.removeItem(QUALITY_KEY);
          else localStorage.setItem(QUALITY_KEY, v);
          setAutoTier(device);
          setQuality(v);
        },
        activeId,
        getCanvas: () => wrapper.current?.querySelector("canvas") ?? null,
      })}
    </div>
  );
}

/** Height and main colour of each decoration, for bounced light */
const PROP_LOOK: Record<string, [number, string]> = {
  house: [1.6, "#d98a4a"], fence: [0.5, "#f1ece2"], bench: [0.6, "#9a6a3a"], mailbox: [0.8, "#dc2626"], arch: [1.4, "#f0a9c8"], fountain: [0.9, "#9cc7dd"], statue: [1.6, "#e2e8f0"], flowerbed: [0.3, "#f09abf"], campfire: [0.4, "#f59e4a"], pond: [0.12, "#58b7df"],
};

/** Flakes are sized in pixels, so they need the canvas height. */
function Weathering(p: Omit<React.ComponentProps<typeof SeasonParticles>, "px">) {
  const height = useThree((s) => s.size.height * s.viewport.dpr);
  return <SeasonParticles {...p} px={height * 1.2} />;
}

function Halos() {
  const height = useThree((s) => s.size.height * s.viewport.dpr);
  return <LampHalos px={height * 1.2} />;
}

function Air(p: Omit<React.ComponentProps<typeof Vapour>, "px">) {
  const height = useThree((s) => s.size.height * s.viewport.dpr);
  return <Vapour {...p} px={height * 1.2} />;
}

/** Where a plot stands, for effects triggered outside the canvas. */
export function plotPosition(index: number, count: number, level: number): [number, number, number] {
  const radius = islandRadiusFor(level);
  const [x, z] = habitPositions(count, radius)[index];
  return [x, Math.max(0.08, islandHeight(x, z, radius)), z];
}
