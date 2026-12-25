"use client";

import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { Html } from "@react-three/drei";
import { islandHeight } from "@/lib/island";
import { clampDelta } from "../engine/loop";
import { geo, mat } from "../engine/assets";
import { resolveCollisions, type SpatialGrid } from "../systems/colliders";
import { useGame } from "../store";

/** Body shared by wandering characters and the player. Faces +Z. */
export function CreatureBody({ color, stage, asleep = false }: { color: string; stage: number; asleep?: boolean }) {
  if (stage === 0) return <mesh geometry={geo.sphere()} material={mat(color)} scale={[0.45, 0.6, 0.45]} position-y={0.6} />;
  return (
    <>
      <mesh geometry={geo.sphere()} material={mat(color, { roughness: 0.6, flat: false })} scale={0.65} position-y={0.65} />
      <mesh geometry={geo.sphere()} material={mat("#ffffff", { flat: false })} scale={0.34} position={[0, 0.55, 0.42]} />
      {[-0.22, 0.22].map((x) => <mesh key={x} geometry={geo.sphere()} material={mat("#111827", { flat: false })} scale={asleep ? [0.1, 0.02, 0.05] : 0.08} position={[x, 0.88, 0.56]} />)}
      {[-0.25, 0.25].map((x) => <mesh key={x} geometry={geo.sphere()} material={mat(color, { flat: false })} scale={[0.18, 0.1, 0.24]} position={[x, 0.08, 0.1]} />)}
      {stage >= 4 && <mesh geometry={geo.cone(5)} material={mat("#fbbf24", { emissive: "#f59e0b", emissiveIntensity: 0.4, metalness: 0.6, roughness: 0.3 })} scale={[0.3, 0.35, 0.3]} position-y={1.42} />}
    </>
  );
}

const Blob = ({ c, s, p }: { c: string; s: number | [number, number, number]; p: [number, number, number] }) => <mesh geometry={geo.sphere()} material={mat(c, { flat: false })} scale={s} position={p} />;
const Spike = ({ c, s, p, r }: { c: string; s: [number, number, number]; p: [number, number, number]; r?: [number, number, number] }) => <mesh geometry={geo.cone(6)} material={mat(c)} scale={s} position={p} rotation={r} />;
const Eyes = ({ y, z, x = 0.15 }: { y: number; z: number; x?: number }) => [-x, x].map((e) => <Blob key={e} c="#111827" s={0.06} p={[e, y, z]} />);

/** Animals that visit for a day after a quest. */
export function VisitorBody({ id }: { id: string }) {
  if (id === "turtle")
    return (
      <>
        <Blob c="#4d7c0f" s={[0.62, 0.42, 0.7]} p={[0, 0.42, 0]} />
        <Blob c="#a3e635" s={0.26} p={[0, 0.42, 0.8]} />
        <Eyes y={0.5} z={1.01} x={0.12} />
        {[[-0.45, 0.4], [0.45, 0.4], [-0.45, -0.4], [0.45, -0.4]].map(([x, z]) => <Blob key={`${x}${z}`} c="#a3e635" s={[0.16, 0.14, 0.22]} p={[x, 0.13, z]} />)}
      </>
    );
  if (id === "penguin")
    return (
      <>
        <Blob c="#1e293b" s={[0.48, 0.72, 0.44]} p={[0, 0.72, 0]} />
        <Blob c="#ffffff" s={[0.36, 0.56, 0.3]} p={[0, 0.64, 0.2]} />
        <Eyes y={1.12} z={0.38} />
        <Spike c="#f59e0b" s={[0.09, 0.22, 0.09]} p={[0, 1, 0.5]} r={[Math.PI / 2, 0, 0]} />
        {[-0.2, 0.2].map((x) => <Blob key={x} c="#f59e0b" s={[0.14, 0.06, 0.22]} p={[x, 0.05, 0.14]} />)}
      </>
    );
  const deer = id === "deer";
  const fur = deer ? "#b07a4a" : "#ea7317";
  return (
    <>
      <Blob c={fur} s={[0.36, 0.36, 0.62]} p={[0, 0.62, 0]} />
      <Blob c={fur} s={0.32} p={[0, 1.05, 0.55]} />
      <Blob c="#fff7ed" s={[0.18, 0.15, 0.22]} p={[0, 0.96, 0.8]} />
      <Blob c="#111827" s={0.05} p={[0, 1, 1.01]} />
      <Eyes y={1.14} z={0.82} />
      {[-0.2, 0.2].map((x) => <Spike key={x} c={fur} s={[0.1, 0.28, 0.08]} p={[x, 1.42, 0.5]} />)}
      {deer && [-0.12, 0.12].map((x) => <Spike key={x} c="#e7d3b1" s={[0.04, 0.5, 0.04]} p={[x, 1.6, 0.42]} r={[-0.25, 0, x * -3]} />)}
      {deer ? <Blob c="#fff7ed" s={0.12} p={[0, 0.78, -0.6]} /> : <Blob c="#fff7ed" s={[0.17, 0.17, 0.36]} p={[0, 0.72, -0.82]} />}
      {[[-0.2, 0.35], [0.2, 0.35], [-0.2, -0.35], [0.2, -0.35]].map(([x, z]) => <mesh key={`${x}${z}`} geometry={geo.cylinder(6)} material={mat(deer ? "#8a5a33" : "#7c2d12")} scale={[0.07, 0.45, 0.07]} position={[x, 0.22, z]} />)}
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
  const awake = useRef<THREE.Group>(null);
  const asleep = useRef<THREE.Group>(null);
  const stroll = useMemo(() => {
    const r = radius * (0.4 + index * 0.14);
    return (t: number) => [Math.cos(t) * r, Math.sin(t * 1.1) * r * 0.8] as const;
  }, [radius, index]);
  const s = useRef<{ x: number; z: number; yaw: number; t: number; hop: number; woken: boolean } | null>(null);

  useFrame(({ clock }, rawDt) => {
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
    if (following) {
      // Line up behind the player, one after another
      const back = 1.1 + index * 0.85;
      const gx = live.player.x - Math.sin(live.player.yaw) * back, gz = live.player.z - Math.cos(live.player.yaw) * back;
      const d = Math.hypot(gx - me.x, gz - me.z);
      if (d > 0.35 && toPlayer > 0.9) {
        const step = Math.min(d, FOLLOW_SPEED * dt * Math.min(1.6, 0.4 + d * 0.5));
        const [cx, cz] = resolveCollisions(me.x + ((gx - me.x) / d) * step, me.z + ((gz - me.z) / d) * step, 0.22, grid);
        if (islandHeight(cx, cz, radius) > 0.05) {
          me.yaw = Math.atan2(gx - me.x, gz - me.z);
          me.x = cx;
          me.z = cz;
          moving = true;
        }
      }
    } else if (!sleeping && !reducedMotion) {
      me.t += dt * (0.12 + index * 0.03);
      const [gx, gz] = stroll(me.t);
      const d = Math.hypot(gx - me.x, gz - me.z);
      const step = Math.min(d, 2.4 * dt);
      if (d > 0.001) {
        me.yaw = Math.atan2(gx - me.x, gz - me.z);
        me.x += ((gx - me.x) / d) * step;
        me.z += ((gz - me.z) / d) * step;
      }
      moving = true;
    }

    root.current.position.set(me.x, Math.max(0.05, islandHeight(me.x, me.z, radius)), me.z);
    root.current.rotation.y = me.yaw;
    const joy = reducedMotion ? 0 : Math.max(0, 1 - (performance.now() - live.cheeredAt) / REACTION_MS);
    if (moving) me.hop += dt * 7;
    const egg = who.stage === 0 && !who.visitor;
    body.current.position.y = sleeping ? 0 : joy > 0 ? Math.abs(Math.sin(joy * Math.PI * 3)) * 0.55 : moving && !egg && !reducedMotion ? Math.abs(Math.sin(me.hop + index)) * 0.16 : 0;
    body.current.rotation.y = sleeping ? 0 : joy * Math.PI * 2;
    const breath = sleeping && !reducedMotion ? Math.sin(clock.elapsedTime * 1.6 + index) * 0.03 : 0;
    const size = who.visitor ? 0.5 : 0.32 + who.stage * 0.07;
    body.current.scale.set(size * (sleeping ? 1.12 : 1), size * (sleeping ? 0.72 + breath : 1), size * (sleeping ? 1.12 : 1));
    if (awake.current && asleep.current) {
      awake.current.visible = !sleeping;
      asleep.current.visible = sleeping;
    }
  });

  return (
    <group ref={root}>
      <BlobShadow size={0.35} />
      <group ref={body}>
        <group ref={awake}>{who.visitor ? <VisitorBody id={who.visitor} /> : <CreatureBody color={who.color} stage={who.stage} />}</group>
        <group ref={asleep} visible={false}>{who.visitor ? <VisitorBody id={who.visitor} /> : <CreatureBody color={who.color} stage={who.stage} asleep />}</group>
      </group>
      {speech && (
        <Html position={[0, 1.35, 0]} center zIndexRange={[0, 0]} style={{ pointerEvents: "none" }}>
          <p data-testid="speech" className="w-max max-w-[11rem] rounded-2xl rounded-bl-sm bg-background/95 text-foreground border shadow-float px-3 py-1.5 text-xs font-medium text-center">{speech}</p>
        </Html>
      )}
    </group>
  );
}
