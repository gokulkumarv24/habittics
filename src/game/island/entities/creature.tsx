"use client";

import { useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { islandHeight } from "@/lib/island";
import { geo, mat } from "../engine/assets";

/** Body shared by wandering characters and the player. Faces +Z. */
export function CreatureBody({ color, stage }: { color: string; stage: number }) {
  if (stage === 0) return <mesh geometry={geo.sphere()} material={mat(color)} scale={[0.45, 0.6, 0.45]} position-y={0.6} />;
  return (
    <>
      <mesh geometry={geo.sphere()} material={mat(color, { roughness: 0.6, flat: false })} scale={0.65} position-y={0.65} />
      <mesh geometry={geo.sphere()} material={mat("#ffffff", { flat: false })} scale={0.34} position={[0, 0.55, 0.42]} />
      {[-0.22, 0.22].map((x) => <mesh key={x} geometry={geo.sphere()} material={mat("#111827", { flat: false })} scale={0.08} position={[x, 0.88, 0.56]} />)}
      {[-0.25, 0.25].map((x) => <mesh key={x} geometry={geo.sphere()} material={mat(color, { flat: false })} scale={[0.18, 0.1, 0.24]} position={[x, 0.08, 0.1]} />)}
      {stage >= 4 && <mesh geometry={geo.cone(5)} material={mat("#fbbf24", { emissive: "#f59e0b", emissiveIntensity: 0.4, metalness: 0.6, roughness: 0.3 })} scale={[0.3, 0.35, 0.3]} position-y={1.42} />}
    </>
  );
}

/** Cheap fake shadow for things that move (real shadows are frozen). */
export function BlobShadow({ size = 0.5 }: { size?: number }) {
  return <mesh geometry={geo.disc()} material={mat("#000000", { basic: true, opacity: 0.22 })} scale={size} position-y={0.04} />;
}

/** Your other active characters wander around the island. */
export function Wanderer({ color, stage, index, radius, reducedMotion }: { color: string; stage: number; index: number; radius: number; reducedMotion: boolean }) {
  const root = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const r = radius * (0.4 + index * 0.14);
  useFrame(({ clock }) => {
    if (!root.current) return;
    const at = (t: number) => [Math.cos(t) * r, Math.sin(t * 1.1) * r * 0.8] as const;
    const t = reducedMotion ? index * 2 : clock.elapsedTime * (0.12 + index * 0.03) + index * 2.1;
    const [x, z] = at(t);
    const [nx, nz] = at(t + 0.05);
    root.current.position.set(x, Math.max(0.05, islandHeight(x, z, radius)), z);
    root.current.rotation.y = Math.atan2(nx - x, nz - z);
    if (body.current) body.current.position.y = stage === 0 || reducedMotion ? 0 : Math.abs(Math.sin(clock.elapsedTime * 6 + index)) * 0.25;
  });
  return (
    <group ref={root}>
      <BlobShadow size={0.35} />
      <group ref={body} scale={0.32 + stage * 0.07}>
        <CreatureBody color={color} stage={stage} />
      </group>
    </group>
  );
}
