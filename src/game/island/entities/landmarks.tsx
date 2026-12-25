"use client";

import { memo, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { islandHeight, ringPositions } from "@/lib/island";
import { clampDelta } from "../engine/loop";
import { geo, mat } from "../engine/assets";
import { PartBatch, type Part, type Placement } from "./parts";

type V3 = [number, number, number];

export const ground = (x: number, z: number, radius: number) => Math.max(0.05, islandHeight(x, z, radius));

/* World positions, exported so collision and rendering always agree. */
export const monumentSpots = (n: number, radius: number) => ringPositions(n, radius * 0.84, 0.4);
export const lanternSpots = (radius: number) => ringPositions(8, radius * 0.76, 0.2);
export const windmillSpot = (radius: number): [number, number] => [-radius * 0.45, -radius * 0.6];
export const lighthouseSpot = (radius: number): [number, number] => [-radius * 0.78, radius * 0.4];

const box = (c: string, s: V3, p: V3): Part => ({ g: geo.box(), c, s, p });

/** Completed goals: permanent monuments on the shore. */
export const Monuments = memo(function Monuments({ goals, radius }: { goals: { id: string; color: string }[]; radius: number }) {
  const placements = useMemo(
    () =>
      monumentSpots(goals.length, radius).map(([x, z], i): Placement => ({
        x, y: ground(x, z, radius), z, rot: 0,
        parts: [
          box("#cbd5e1", [0.6, 0.2, 0.6], [0, 0.1, 0]),
          { g: geo.taper(4), c: "#e2e8f0", s: [0.18, 1.3, 0.18], p: [0, 0.85, 0] },
          { g: geo.cone(4), c: "#fbbf24", s: [0.15, 0.25, 0.15], p: [0, 1.62, 0], o: { emissive: "#f59e0b", emissiveIntensity: 0.6, metalness: 0.6, roughness: 0.3 } },
          box(goals[i].color, [0.36, 0.08, 0.62], [0, 0.24, 0]),
        ],
      })),
    [goals, radius]
  );
  return <PartBatch placements={placements} />;
});

export function Lanterns({ radius, lit }: { radius: number; lit: boolean }) {
  const placements = useMemo(
    () =>
      lanternSpots(radius).map(([x, z], i): Placement => ({
        x, y: ground(x, z, radius), z, rot: i,
        parts: [
          { g: geo.cylinder(5), c: "#4b4038", s: [0.035, 0.8, 0.035], p: [0, 0.4, 0] },
          { g: geo.box(), c: "#fef3c7", s: [0.16, 0.18, 0.16], p: [0, 0.87, 0], o: { emissive: "#fbbf24", emissiveIntensity: lit ? 3 : 0.3 } },
          { g: geo.cone(4), c: "#4b4038", s: [0.16, 0.1, 0.16], p: [0, 1.01, 0] },
        ],
      })),
    [radius, lit]
  );
  return <PartBatch placements={placements} />;
}

const PLANKS: Part[] = [
  ...Array.from({ length: 8 }, (_, i) => box(i % 2 ? "#a16207" : "#b7791f", [0.38, 0.06, 1], [i * 0.42, 0, 0])),
  ...[0.4, 1.6, 2.8].flatMap((x) => [-0.5, 0.5].map((z): Part => ({ g: geo.cylinder(8), c: "#713f12", s: [0.05, 0.9, 0.05], p: [x, -0.15, z] }))),
];
export function Dock({ radius }: { radius: number }) {
  const placements = useMemo(() => [{ parts: PLANKS, x: radius * 0.86, y: 0.16, z: radius * 0.28, rot: -0.32 }], [radius]);
  return <PartBatch placements={placements} />;
}

export function Windmill({ radius, reducedMotion }: { radius: number; reducedMotion: boolean }) {
  const blades = useRef<THREE.Group>(null);
  const [x, z] = windmillSpot(radius);
  useFrame((_, dt) => {
    if (blades.current && !reducedMotion) blades.current.rotation.z += clampDelta(dt) * 1.2;
  });
  return (
    <group position={[x, ground(x, z, radius), z]} scale={1.3} rotation-y={0.5}>
      <mesh geometry={geo.taper(6)} material={mat("#f5f5f4")} scale={[0.45, 1.8, 0.45]} position-y={0.9} castShadow />
      <mesh geometry={geo.cone(6)} material={mat("#b91c1c")} scale={[0.42, 0.5, 0.42]} position-y={2.02} castShadow />
      <group ref={blades} position={[0, 1.6, 0.42]}>
        {[0, 1].map((i) => <mesh key={i} geometry={geo.box()} material={mat("#e7e5e4")} scale={[0.16, 1.9, 0.03]} rotation-z={(i * Math.PI) / 2} />)}
      </group>
    </group>
  );
}

export function Lighthouse({ radius, night, reducedMotion }: { radius: number; night: boolean; reducedMotion: boolean }) {
  const beam = useRef<THREE.Group>(null);
  const [x, z] = lighthouseSpot(radius);
  useFrame((_, dt) => {
    if (beam.current && !reducedMotion) beam.current.rotation.y += clampDelta(dt) * 0.8;
  });
  return (
    <group position={[x, ground(x, z, radius), z]}>
      {[0, 1, 2, 3].map((i) => <mesh key={i} geometry={geo.taper(10)} material={mat(i % 2 ? "#dc2626" : "#fafafa", { flat: false })} scale={[0.4 - i * 0.05, 0.6, 0.4 - i * 0.05]} position-y={0.3 + i * 0.6} castShadow />)}
      <mesh geometry={geo.cylinder(10)} material={mat("#fef9c3", { emissive: "#facc15", emissiveIntensity: night ? 3 : 0.5 })} scale={[0.2, 0.3, 0.2]} position-y={2.55} />
      <mesh geometry={geo.cone(10)} material={mat("#1f2937")} scale={[0.3, 0.35, 0.3]} position-y={2.87} castShadow />
      {night && (
        <group ref={beam} position-y={2.55}>
          <mesh position-x={2.2} rotation-z={Math.PI / 2}>
            <coneGeometry args={[0.6, 4.4, 16, 1, true]} />
            <meshBasicMaterial color="#fef08a" transparent opacity={0.1} depthWrite={false} side={THREE.DoubleSide} />
          </mesh>
        </group>
      )}
    </group>
  );
}

export function Rainbow({ radius }: { radius: number }) {
  return (
    <group position-z={-radius * 1.3}>
      {["#ef4444", "#f97316", "#facc15", "#22c55e", "#3b82f6", "#8b5cf6"].map((c, i) => (
        <mesh key={c}>
          <torusGeometry args={[radius * 0.9 - i * 0.28, 0.13, 6, 48, Math.PI]} />
          <meshBasicMaterial color={c} transparent opacity={0.5} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}
