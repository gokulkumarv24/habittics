"use client";

import { memo, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { geo, mat } from "../engine/assets";
import { ground } from "./landmarks";

/** Tiers of a pine: height of the cone's centre, radius, cone height. */
const TIERS = [[0.62, 0.42, 0.6], [0.98, 0.33, 0.52], [1.3, 0.22, 0.46]] as const;
const WHITE = "#ffffff";

/**
 * One pine at a given growth (0 = just planted, 1 = full grown). Used for the
 * tree that grows while a focus session is running.
 */
export function PineTree({ growth, color = "#2f8f4e" }: { growth: number; color?: string }) {
  const g = THREE.MathUtils.clamp(growth, 0, 1);
  return (
    <group scale={0.22 + g * 0.78}>
      <mesh geometry={geo.cylinder(8)} material={mat("#6b4f2a")} scale={[0.42, 0.1, 0.42]} position-y={0.02} />
      <mesh geometry={geo.taper(6)} material={mat("#7a5230")} scale={[0.08, 0.7, 0.08]} position-y={0.35} castShadow />
      {TIERS.map(([y, r, h], i) => {
        // Tiers open one after another as the session goes on
        const open = THREE.MathUtils.smoothstep(g, i * 0.3, i * 0.3 + 0.35);
        return open > 0.01 ? <mesh key={i} geometry={geo.cone(8)} material={mat(color)} scale={[r * open, h * open, r * open]} position-y={y} castShadow /> : null;
      })}
    </group>
  );
}

/** The focus grove: every pine is 25 focused minutes. Two draw calls in total. */
export const Grove = memo(function Grove({ spots, radius, color }: { spots: [number, number][]; radius: number; color: string }) {
  const trunks = useRef<THREE.InstancedMesh>(null);
  const cones = useRef<THREE.InstancedMesh>(null);
  const tint = useMemo(() => new THREE.Color(color), [color]);
  useLayoutEffect(() => {
    if (!trunks.current || !cones.current) return;
    const o = new THREE.Object3D();
    const c = new THREE.Color();
    spots.forEach(([x, z], i) => {
      const y = ground(x, z, radius);
      const s = 0.85 + ((i * 37) % 10) * 0.035; // small natural variation
      o.rotation.set(0, i * 1.7, 0);
      o.position.set(x, y + 0.35 * s, z);
      o.scale.set(0.08 * s, 0.7 * s, 0.08 * s);
      o.updateMatrix();
      trunks.current!.setMatrixAt(i, o.matrix);
      TIERS.forEach(([ty, r, h], t) => {
        o.position.set(x, y + ty * s, z);
        o.scale.set(r * s, h * s, r * s);
        o.updateMatrix();
        cones.current!.setMatrixAt(i * 3 + t, o.matrix);
        cones.current!.setColorAt(i * 3 + t, c.copy(tint).offsetHSL(0, 0, (t - 1) * 0.03 + ((i % 5) - 2) * 0.012));
      });
    });
    trunks.current.instanceMatrix.needsUpdate = true;
    cones.current.instanceMatrix.needsUpdate = true;
    if (cones.current.instanceColor) cones.current.instanceColor.needsUpdate = true;
  }, [spots, radius, tint]);
  if (!spots.length) return null;
  return (
    <>
      <instancedMesh key={`t${spots.length}`} ref={trunks} args={[geo.taper(6), mat("#7a5230"), spots.length]} castShadow frustumCulled={false} />
      <instancedMesh key={`c${spots.length}`} ref={cones} args={[geo.cone(8), mat(WHITE), spots.length * 3]} castShadow frustumCulled={false} />
    </>
  );
});
