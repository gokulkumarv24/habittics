"use client";

import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import { islandHeight } from "@/lib/island";
import { clampDelta } from "../engine/loop";
import { geo, mat } from "../engine/assets";
import { model, type Shape, type V3 } from "../engine/merge";
import { solidMaterial } from "../engine/surface";
import { resolveCollisions, type SpatialGrid } from "../systems/colliders";
import { useGame } from "../store";

const ball = (c: string, s: number | V3, p: V3, tip?: string): Shape => ({ g: geo.sphere(), c, tip, s, p, smooth: true });
const spike = (c: string, s: V3, p: V3, r?: V3): Shape => ({ g: geo.cone(8), c, s, p, r, smooth: true });
const tone = (c: string, l: number) => `#${new THREE.Color(c).offsetHSL(0, 0, l).getHexString()}`;

/** Round friend with ears, belly and paws. Details appear as it grows. */
function characterShapes(color: string, stage: number): Shape[] {
  const dark = tone(color, -0.1), light = tone(color, 0.1);
  if (stage === 0) return [ball(dark, [0.45, 0.6, 0.45], [0, 0.6, 0], light), ...[0, 2.1, 4.2].map((a) => ball("#ffffff", 0.09, [Math.cos(a) * 0.4, 0.7, Math.sin(a) * 0.4]))];
  return [
    ball(dark, [0.63, 0.65, 0.6], [0, 0.65, 0], light),
    ball("#fff8ee", [0.4, 0.42, 0.3], [0, 0.52, 0.36]),
    ...[-0.36, 0.36].flatMap((x) => [ball(light, [0.17, 0.24, 0.12], [x, 1.22, 0]), ball("#fda4af", [0.09, 0.14, 0.05], [x, 1.22, 0.09])]),
    ...[-0.36, 0.36].map((x) => ball("#fb7185", [0.09, 0.055, 0.04], [x, 0.74, 0.5])),
    ball("#3f2d2a", [0.055, 0.04, 0.04], [0, 0.8, 0.6]),
    ...[-0.25, 0.25].map((x) => ball(dark, [0.18, 0.1, 0.25], [x, 0.08, 0.12])),
    ...(stage >= 2 ? [-0.6, 0.6].map((x) => ball(dark, [0.13, 0.22, 0.14], [x, 0.6, 0.12])) : []),
    ...(stage >= 3 ? [ball("#f43f5e", [0.5, 0.09, 0.48], [0, 0.98, 0.02]), ball("#f43f5e", [0.08, 0.2, 0.06], [0.2, 0.82, 0.5])] : []),
    ...(stage >= 4 ? [spike("#fbbf24", [0.3, 0.36, 0.3], [0, 1.45, 0])] : []),
  ];
}

const legs = (c: string): Shape[] => [[-0.2, 0.35], [0.2, 0.35], [-0.2, -0.35], [0.2, -0.35]].map(([x, z]) => ({ g: geo.cylinder(6), c, s: [0.07, 0.45, 0.07] as V3, p: [x, 0.22, z] as V3 }));
/** Animals that visit for a day after a quest. */
const VISITOR_SHAPES: Record<string, () => Shape[]> = {
  turtle: () => [
    ball("#3f6212", [0.62, 0.42, 0.7], [0, 0.42, 0], "#84a83a"),
    ...[0, 1.26, 2.51, 3.77, 5.03].map((a) => ball("#a3b84a", [0.16, 0.05, 0.16], [Math.cos(a) * 0.32, 0.74, Math.sin(a) * 0.36])),
    ball("#a3e635", 0.26, [0, 0.42, 0.8], "#c6f36b"),
    ...[[-0.45, 0.4], [0.45, 0.4], [-0.45, -0.4], [0.45, -0.4]].map(([x, z]) => ball("#a3e635", [0.16, 0.14, 0.22], [x, 0.13, z])),
  ],
  penguin: () => [
    ball("#1e293b", [0.48, 0.72, 0.44], [0, 0.72, 0], "#334155"),
    ball("#ffffff", [0.36, 0.56, 0.3], [0, 0.64, 0.2]),
    spike("#f59e0b", [0.09, 0.22, 0.09], [0, 1, 0.52], [Math.PI / 2, 0, 0]),
    ...[-0.2, 0.2].map((x) => ball("#f59e0b", [0.14, 0.06, 0.22], [x, 0.05, 0.14])),
    ...[-0.48, 0.48].map((x) => ball("#1e293b", [0.08, 0.32, 0.18], [x, 0.72, 0.02])),
  ],
  fox: () => [
    ball("#d9590f", [0.36, 0.36, 0.62], [0, 0.62, 0], "#f58a3c"),
    ball("#ea7317", 0.32, [0, 1.05, 0.55], "#f7964c"),
    ball("#fff7ed", [0.18, 0.15, 0.22], [0, 0.96, 0.8]),
    ball("#111827", 0.05, [0, 1, 1.01]),
    ...[-0.2, 0.2].flatMap((x) => [spike("#ea7317", [0.12, 0.3, 0.08], [x, 1.42, 0.5]), spike("#3f2d2a", [0.06, 0.12, 0.05], [x, 1.53, 0.5])]),
    ball("#ea7317", [0.17, 0.17, 0.34], [0, 0.7, -0.76]),
    ball("#fff7ed", [0.12, 0.12, 0.17], [0, 0.72, -1.07]),
    ...legs("#7c2d12"),
  ],
  deer: () => [
    ball("#9a6638", [0.36, 0.36, 0.62], [0, 0.62, 0], "#c99260"),
    ball("#b07a4a", 0.32, [0, 1.05, 0.55], "#cf9c6c"),
    ball("#fff7ed", [0.18, 0.15, 0.22], [0, 0.96, 0.8]),
    ball("#111827", 0.05, [0, 1, 1.01]),
    ...[-0.24, 0.24].map((x) => ball("#b07a4a", [0.14, 0.07, 0.05], [x * 1.3, 1.25, 0.48])),
    ...[-0.12, 0.12].flatMap((x) => [spike("#e7d3b1", [0.04, 0.5, 0.04], [x, 1.6, 0.42], [-0.25, 0, x * -3]), spike("#e7d3b1", [0.03, 0.22, 0.03], [x * 2.4, 1.62, 0.42], [0, 0, x * -8])]),
    ...[[-0.18, 0.1], [0.2, -0.1], [-0.1, -0.3], [0.12, 0.25]].map(([x, z]) => ball("#fff1dc", [0.05, 0.03, 0.05], [x, 0.94, z])),
    ball("#fff7ed", 0.12, [0, 0.78, -0.6]),
    ...legs("#8a5a33"),
  ],
};
/** Eye position per body: half distance, height, depth. */
const EYES: Record<string, V3> = { turtle: [0.12, 0.5, 1.01], penguin: [0.15, 1.12, 0.38], fox: [0.15, 1.14, 0.82], deer: [0.15, 1.14, 0.82], character: [0.21, 0.92, 0.54] };
const eyeShapes = (x: number): Shape[] => [-x, x].flatMap((e) => [ball("#111827", [0.075, 0.095, 0.05], [e, 0, 0]), ball("#ffffff", 0.026, [e + 0.025, 0.035, 0.045])]);

/** Body plus eyes that blink on their own; `sleeping` keeps them shut. Faces +Z. */
export function CreatureBody({ color, stage, visitor, sleeping, seed = 0 }: { color: string; stage: number; visitor?: string; sleeping?: React.RefObject<boolean>; seed?: number }) {
  const eyes = useRef<THREE.Mesh>(null);
  const kind = visitor && VISITOR_SHAPES[visitor] ? visitor : "character";
  const [x, y, z] = EYES[kind];
  const body = kind === "character" ? model(`friend|${color}|${Math.min(stage, 4)}`, () => characterShapes(color, Math.min(stage, 4))) : model(`visitor|${kind}`, VISITOR_SHAPES[kind]);
  useFrame(({ clock }) => {
    if (!eyes.current) return;
    const shut = sleeping?.current || (clock.elapsedTime + seed * 1.7) % (3.1 + (seed % 4) * 0.6) < 0.13;
    eyes.current.scale.y = shut ? 0.12 : 1;
  });
  return (
    <>
      <mesh geometry={body} material={solidMaterial()} />
      {(kind !== "character" || stage > 0) && <mesh ref={eyes} geometry={model(`eyes|${x}`, () => eyeShapes(x))} material={solidMaterial()} position={[0, y, z]} />}
    </>
  );
}

/** Cheap fake shadow for things that move (real shadows are frozen). */
export function BlobShadow({ size = 0.5 }: { size?: number }) {
  return <mesh geometry={geo.disc()} material={mat("#000000", { basic: true, opacity: 0.22 })} scale={size} position-y={0.04} />;
}

const FOLLOW_SPEED = 3.9;
const WAKE_DISTANCE = 2.5;
export const REACTION_MS = 1500;

export interface CrewMember {
  id: string;
  color: string;
  stage: number;
  visitor?: string;
}

/**
 * A character with a small life of its own: strolls around in overview, walks
 * behind you when you walk, sleeps at night until you come close, and jumps for
 * joy when something is watered.
 */
export function Companion({ who, index, radius, grid, night, speech, reducedMotion }: { who: CrewMember; index: number; radius: number; grid: SpatialGrid; night: boolean; speech: string | null; reducedMotion: boolean }) {
  const explore = useGame((s) => s.mode === "explore");
  const root = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const dozing = useRef(false);
  const stroll = useMemo(() => {
    const r = radius * (0.4 + index * 0.14);
    return (t: number) => [Math.cos(t) * r, Math.sin(t * 1.1) * r * 0.8] as const;
  }, [radius, index]);
  const s = useRef<{ x: number; z: number; yaw: number; t: number; hop: number; woken: boolean } | null>(null);

  useFrame(({ clock, camera }, rawDt) => {
    if (!root.current || !body.current) return;
    const dt = clampDelta(rawDt);
    const { live } = useGame.getState();
    if (!s.current) {
      const t = index * 2.1 + (reducedMotion ? 0 : clock.elapsedTime * 0.1);
      const [x, z] = stroll(t);
      s.current = { x, z, yaw: 0, t, hop: 0, woken: false };
    }
    const me = s.current;
    const toPlayer = Math.hypot(live.player.x - me.x, live.player.z - me.z);
    if (!explore) me.woken = false;
    else if (toPlayer < WAKE_DISTANCE) me.woken = true;
    const sleeping = night && !me.woken;
    const following = explore && !sleeping;

    let moving = false;
    let face = me.yaw;
    if (following) {
      // Line up behind the player, one after another
      const back = 1.1 + index * 0.85;
      const gx = live.player.x - Math.sin(live.player.yaw) * back, gz = live.player.z - Math.cos(live.player.yaw) * back;
      const d = Math.hypot(gx - me.x, gz - me.z);
      if (d > 0.35 && toPlayer > 0.9) {
        const step = Math.min(d, FOLLOW_SPEED * dt * Math.min(1.6, 0.4 + d * 0.5));
        const [cx, cz] = resolveCollisions(me.x + ((gx - me.x) / d) * step, me.z + ((gz - me.z) / d) * step, 0.22, grid);
        if (islandHeight(cx, cz, radius) > 0.05) {
          face = Math.atan2(gx - me.x, gz - me.z);
          me.x = cx;
          me.z = cz;
          moving = true;
        }
      }
      // Arrived: look up at you
      if (!moving) face = Math.atan2(live.player.x - me.x, live.player.z - me.z);
    } else if (!sleeping && !reducedMotion) {
      // Every so often it stops and looks at whoever is watching
      const resting = (clock.elapsedTime + index * 5.3) % 15 > 11.5;
      if (resting) face = Math.atan2(camera.position.x - me.x, camera.position.z - me.z);
      else me.t += dt * (0.12 + index * 0.03);
      const [gx, gz] = stroll(me.t);
      const d = Math.hypot(gx - me.x, gz - me.z);
      const step = Math.min(d, 2.4 * dt);
      if (!resting && d > 0.001) {
        face = Math.atan2(gx - me.x, gz - me.z);
        me.x += ((gx - me.x) / d) * step;
        me.z += ((gz - me.z) / d) * step;
        moving = true;
      }
    }

    root.current.position.set(me.x, Math.max(0.05, islandHeight(me.x, me.z, radius)), me.z);
    me.yaw += Math.atan2(Math.sin(face - me.yaw), Math.cos(face - me.yaw)) * (1 - Math.exp(-dt * 8));
    root.current.rotation.y = me.yaw;
    dozing.current = sleeping;
    const joy = reducedMotion ? 0 : Math.max(0, 1 - (performance.now() - live.cheeredAt) / REACTION_MS);
    if (moving) me.hop += dt * 7;
    const egg = who.stage === 0 && !who.visitor;
    const bounce = Math.abs(Math.sin(me.hop + index));
    const lift = sleeping ? 0 : joy > 0 ? Math.abs(Math.sin(joy * Math.PI * 3)) : moving && !egg && !reducedMotion ? bounce * 0.3 : 0;
    body.current.position.y = lift * 0.55;
    body.current.rotation.y = sleeping ? 0 : joy * Math.PI * 2;
    // Waddle from foot to foot
    body.current.rotation.z = moving && !reducedMotion ? Math.sin(me.hop + index) * (egg ? 0.16 : 0.1) : 0;
    const breath = reducedMotion ? 0 : Math.sin(clock.elapsedTime * (sleeping ? 1.6 : 2.4) + index) * (sleeping ? 0.03 : 0.015);
    // Squash on the ground, stretch in the air
    const squash = sleeping ? -0.28 : (moving || joy > 0) && !reducedMotion ? (lift - 0.15) * 0.3 : 0;
    const size = who.visitor ? 0.5 : 0.32 + who.stage * 0.07;
    body.current.scale.set(size * (1 - squash * 0.5), size * (1 + squash + breath), size * (1 - squash * 0.5));
  });

  return (
    <group ref={root}>
      <BlobShadow size={0.35} />
      <group ref={body}>
        <CreatureBody color={who.color} stage={who.stage} visitor={who.visitor} sleeping={dozing} seed={index + 1} />
      </group>
      {speech && (
        <Html position={[0, 1.35, 0]} center zIndexRange={[0, 0]} style={{ pointerEvents: "none" }}>
          <p data-testid="speech" className="w-max max-w-[11rem] rounded-2xl rounded-bl-sm bg-background/95 text-foreground border shadow-float px-3 py-1.5 text-xs font-medium text-center">{speech}</p>
        </Html>
      )}
    </group>
  );
}
