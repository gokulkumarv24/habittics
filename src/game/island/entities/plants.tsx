"use client";

import { memo, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { clampDelta } from "../engine/loop";
import { geo, mat } from "../engine/assets";

const DROUGHT = new THREE.Color("#b5a27a");
const TRUNK = [0.12, 0.35, 0.6, 0.9, 1.2, 1.45];
const WATER = { emissive: "#0ea5e9", emissiveIntensity: 0.5, flat: false } as const;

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

/** Eases toward a target scale, so a plant visibly grows when its streak rises. */
function useGrowth(target: number, reducedMotion: boolean) {
  const ref = useRef<THREE.Group>(null);
  useFrame((_, dt) => {
    const g = ref.current;
    if (!g || Math.abs(g.scale.x - target) < 0.001) return;
    g.scale.setScalar(reducedMotion ? target : g.scale.x + (target - g.scale.x) * Math.min(1, clampDelta(dt) * 3));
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
  highlighted: boolean;
  phase: number;
  reducedMotion: boolean;
  onSelect: (id: string) => void;
}

/** A habit as a living plant. Memoised: only plants whose data changed re-render. */
export const Plant3D = memo(function Plant3D(p: PlantProps) {
  const [hover, setHover] = useHoverCursor();
  const growth = useGrowth(0.55 + p.stage * 0.13, p.reducedMotion);
  const sway = useRef<THREE.Group>(null);
  const drop = useRef<THREE.Group>(null);
  const h = TRUNK[p.stage];
  const leaf = useMemo(
    () => mat(p.wilted ? `#${new THREE.Color(p.leaf).lerp(DROUGHT, 0.65).getHexString()}` : p.leaf, { roughness: 0.8 }),
    [p.leaf, p.wilted]
  );
  const bark = mat("#8b5a2b");
  const bloom = mat(p.bloom, { emissive: p.bloom, emissiveIntensity: 0.35 });

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (sway.current) {
      const s = p.reducedMotion ? 0 : Math.sin(t * 1.2 + p.phase);
      sway.current.rotation.z = s * (p.wilted ? 0.02 : 0.05) + (p.wilted ? 0.18 : 0);
    }
    if (drop.current) drop.current.position.y = h + 1.35 + (p.reducedMotion ? 0 : Math.sin(t * 2.5 + p.phase) * 0.12);
  });

  const click = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    p.onSelect(p.id);
  };
  const c = 0.28 + p.stage * 0.09;

  return (
    <group position={p.position}>
      <group ref={growth} onClick={click} onPointerOver={(e) => (e.stopPropagation(), setHover(true))} onPointerOut={() => setHover(false)}>
        <mesh geometry={geo.cylinder(8)} material={mat("#6b4f2a")} scale={[0.5, 0.12, 0.5]} position-y={0.02} receiveShadow />
        <group ref={sway}>
          {p.stage === 0 ? (
            <mesh geometry={geo.cone(5)} material={leaf} scale={[0.08, 0.25, 0.08]} position-y={0.18} castShadow />
          ) : p.species === "cactus" ? (
            <>
              <mesh geometry={geo.capsule()} material={leaf} scale={[0.17 + p.stage * 0.02, 0.16 + p.stage * 0.1, 0.17 + p.stage * 0.02]} position-y={0.3 + p.stage * 0.13} castShadow />
              {p.stage >= 3 && <mesh geometry={geo.capsule()} material={leaf} scale={[0.08, 0.13, 0.08]} position={[0.3, 0.7, 0]} rotation-z={-0.3} castShadow />}
              {p.stage >= 4 && <mesh geometry={geo.capsule()} material={leaf} scale={[0.07, 0.12, 0.07]} position={[-0.3, 0.85, 0]} rotation-z={0.3} castShadow />}
              {p.stage >= 5 && <mesh geometry={geo.dodeca()} material={bloom} scale={0.13} position-y={1.95} />}
            </>
          ) : (
            <>
              <mesh geometry={geo.taper(6)} material={bark} scale={[0.06 + p.stage * 0.02, h, 0.06 + p.stage * 0.02]} position-y={h / 2} castShadow />
              <mesh geometry={geo.ico()} material={leaf} scale={c} position-y={h + 0.22 + p.stage * 0.05} castShadow />
              {p.stage >= 3 && (
                <>
                  <mesh geometry={geo.ico()} material={leaf} scale={c * 0.62} position={[0.32, h * 0.88, 0.1]} castShadow />
                  <mesh geometry={geo.ico()} material={leaf} scale={c * 0.56} position={[-0.3, h * 0.82, -0.12]} castShadow />
                </>
              )}
              {p.stage >= 5 &&
                [0, 1, 2, 3, 4, 5].map((i) => {
                  const a = (i / 6) * Math.PI * 2;
                  return <mesh key={i} geometry={geo.dodeca()} material={bloom} scale={0.09} position={[Math.cos(a) * 0.6, h + 0.35 + (i % 2) * 0.25, Math.sin(a) * 0.6]} />;
                })}
            </>
          )}
        </group>
        {(p.highlighted || hover) && <mesh geometry={geo.ring()} material={mat(p.highlighted ? "#fde047" : "#ffffff", { basic: true, opacity: 0.85 })} position-y={0.12} />}
      </group>

      {p.thirsty && (
        <group ref={drop} onClick={click}>
          <mesh geometry={geo.sphere()} material={mat("#38bdf8", WATER)} scale={0.13} />
          <mesh geometry={geo.cone(12)} material={mat("#38bdf8", WATER)} scale={[0.095, 0.18, 0.095]} position-y={0.14} />
        </group>
      )}
      {p.resting && <mesh geometry={geo.sphere()} material={mat("#fbbf24", { emissive: "#f59e0b", emissiveIntensity: 0.4, flat: false })} scale={0.1} position-y={h + 1.3} />}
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
          material={p.slipped ? mat("#64748b") : mat("#2dd4bf", { emissive: "#14b8a6", emissiveIntensity: 0.55, metalness: 0.2, roughness: 0.25 })}
          scale={0.38}
          position-y={0.75}
          castShadow
        />
        {(p.highlighted || hover) && <mesh geometry={geo.ring()} material={mat(p.highlighted ? "#fde047" : "#ffffff", { basic: true, opacity: 0.85 })} position-y={0.2} scale={0.9} />}
      </group>
    </group>
  );
});
