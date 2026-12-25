"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { clampDelta } from "../engine/loop";
import { geo, mat } from "../engine/assets";
import { fernMaterial, foliageMaterial, leafMaterial } from "../engine/surface";
import { crownModel, dropModel, plantModel } from "./plant-models";

const DROUGHT = new THREE.Color("#b5a27a");
const dropMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, emissive: "#0ea5e9", emissiveIntensity: 0.45, roughness: 0.25 });

export function useHoverCursor() {
  const [hover, setHover] = useState(false);
  useEffect(() => {
    document.body.style.cursor = hover ? "pointer" : "auto";
    return () => {
      document.body.style.cursor = "auto";
    };
  }, [hover]);
  return [hover, setHover] as const;
}

/** Eases toward a target scale (crystals). */
function useGrowth(target: number, reducedMotion: boolean) {
  const ref = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    const g = ref.current;
    if (!g || Math.abs(g.scale.x - target) < 0.001) return;
    g.scale.setScalar(reducedMotion ? target : g.scale.x + (target - g.scale.x) * Math.min(1, clampDelta(dt) * 3));
  });
  return ref;
}

/**
 * Springy growth: height shoots up first, width follows, so a plant stretches
 * and then opens. `model` changing (a new stage) replays it from a bud, and
 * being watered gives it a happy bounce.
 */
function useSpringGrowth(model: THREE.BufferGeometry, watered: boolean, delay: number, reducedMotion: boolean) {
  const ref = useRef<THREE.Group>(null);
  const s = useRef({ y: 0.02, vy: 0, w: 0.02, vw: 0, wait: delay });
  const seen = useRef({ model, watered });
  useEffect(() => {
    if (seen.current.model !== model) Object.assign(s.current, { y: Math.min(s.current.y, 0.6), w: Math.min(s.current.w, 0.35) });
    else if (watered && !seen.current.watered) Object.assign(s.current, { vy: 4.2, vw: -3.4 });
    seen.current = { model, watered };
  }, [model, watered]);
  useFrame((_, raw) => {
    const g = ref.current, q = s.current;
    if (!g) return;
    if (reducedMotion) return void g.scale.setScalar(1);
    const dt = clampDelta(raw);
    if ((q.wait -= dt) > 0) return void g.scale.setScalar(0.02);
    if (Math.abs(1 - q.y) + Math.abs(1 - q.w) + Math.abs(q.vy) + Math.abs(q.vw) < 0.002) return;
    q.vy += ((1 - q.y) * 95 - q.vy * 9) * dt;
    q.y += q.vy * dt;
    q.vw += ((q.y - q.w) * 70 - q.vw * 9) * dt; // width chases height
    q.w += q.vw * dt;
    g.scale.set(q.w, q.y, q.w);
  });
  return ref;
}

export interface PlantProps {
  id: string;
  position: [number, number, number];
  stage: number;
  leaf: string;
  bloom: string;
  species: string;
  wilted: boolean;
  thirsty: boolean;
  resting: boolean;
  watered: boolean;
  /** Snow lying on it, 0-1 */
  snow: number;
  highlighted: boolean;
  phase: number;
  reducedMotion: boolean;
  onSelect: (id: string) => void;
}

/** A habit as a living plant. Memoised: only plants whose data changed re-render. */
export const Plant3D = memo(function Plant3D(p: PlantProps) {
  const [hover, setHover] = useHoverCursor();
  const drop = useRef<THREE.Group>(null);
  const leaf = useMemo(() => (p.wilted ? `#${new THREE.Color(p.leaf).lerp(DROUGHT, 0.65).getHexString()}` : p.leaf), [p.leaf, p.wilted]);
  const shape = plantModel(p.species, p.stage, leaf, p.bloom, p.snow);
  const crown = crownModel(p.species, p.stage, leaf, p.bloom, p.snow);
  const growth = useSpringGrowth(shape, p.watered, 0.25 + (p.phase % 1.3), p.reducedMotion);
  const top = Math.max(shape.boundingBox!.max.y, crown?.boundingBox!.max.y ?? 0);

  useFrame(({ clock }) => {
    if (!drop.current) return;
    const t = p.reducedMotion ? 0 : clock.elapsedTime;
    drop.current.position.y = top + 0.42 + Math.sin(t * 2.5 + p.phase) * 0.1;
    drop.current.rotation.y = t * 1.2;
  });

  const click = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    p.onSelect(p.id);
  };

  return (
    <group position={p.position}>
      <group ref={growth} rotation-y={p.species === "sunflower" ? 0 : p.phase} onClick={click} onPointerOver={(e) => (e.stopPropagation(), setHover(true))} onPointerOut={() => setHover(false)}>
        <mesh geometry={shape} material={foliageMaterial()} castShadow />
        {crown && <mesh geometry={crown} material={p.species === "fern" ? fernMaterial() : leafMaterial()} castShadow />}
      </group>
      {(p.highlighted || hover) && <mesh geometry={geo.ring()} material={mat(p.highlighted ? "#fde047" : "#ffffff", { basic: true, opacity: 0.85 })} position-y={0.14} scale={1.05} />}
      {p.thirsty && (
        <group ref={drop} onClick={click}>
          <mesh geometry={dropModel()} material={dropMaterial} />
        </group>
      )}
      {p.resting && <mesh geometry={geo.sphere()} material={mat("#fbbf24", { emissive: "#f59e0b", emissiveIntensity: 0.4, flat: false })} scale={0.1} position-y={top + 0.35} />}
    </group>
  );
});

/** Quit habits: crystals that grow with clean days and go dull after a slip. */
export const Crystal = memo(function Crystal(p: { id: string; position: [number, number, number]; days: number; slipped: boolean; highlighted: boolean; phase: number; reducedMotion: boolean; onSelect: (id: string) => void }) {
  const [hover, setHover] = useHoverCursor();
  const growth = useGrowth(0.55 + (Math.min(p.days, 60) / 60) * 1.05, p.reducedMotion);
  const gem = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (!gem.current || p.reducedMotion) return;
    gem.current.rotation.y = clock.elapsedTime * 0.4 + p.phase;
    gem.current.position.y = 0.75 + Math.sin(clock.elapsedTime * 1.5 + p.phase) * 0.06;
  });
  return (
    <group position={p.position}>
      <group ref={growth} onClick={(e) => (e.stopPropagation(), p.onSelect(p.id))} onPointerOver={(e) => (e.stopPropagation(), setHover(true))} onPointerOut={() => setHover(false)}>
        <mesh geometry={geo.cylinder(6)} material={mat("#64748b")} scale={[0.4, 0.16, 0.4]} position-y={0.08} receiveShadow />
        <mesh
          ref={gem}
          geometry={geo.octa()}
          material={p.slipped ? mat("#64748b") : mat("#2dd4bf", { emissive: "#14b8a6", emissiveIntensity: 0.9, metalness: 0.2, roughness: 0.2 })}
          scale={0.38}
          position-y={0.75}
          castShadow
        />
        {(p.highlighted || hover) && <mesh geometry={geo.ring()} material={mat(p.highlighted ? "#fde047" : "#ffffff", { basic: true, opacity: 0.85 })} position-y={0.2} scale={0.9} />}
      </group>
    </group>
  );
});
