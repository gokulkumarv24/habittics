"use client";

import { memo, useLayoutEffect, useRef } from "react";
import * as THREE from "three";
import { geo, mat } from "../engine/assets";
import { foliageMaterial, needleMaterial } from "../engine/surface";
import { ground } from "./landmarks";
import { pineModel, pineNeedles } from "./plant-models";

/** Tiers of a pine: height of the cone's centre, radius, cone height. */
const TIERS = [[0.62, 0.42, 0.6], [0.98, 0.33, 0.52], [1.3, 0.22, 0.46]] as const;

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
export const Grove = memo(function Grove({ spots, radius, color, snow }: { spots: [number, number][]; radius: number; color: string; snow: number }) {
  if (!spots.length) return null;
  return (
    <>
      <Pines spots={spots} radius={radius} shape={pineModel(color, snow)} material={foliageMaterial()} />
      <Pines spots={spots} radius={radius} shape={pineNeedles(color, snow)} material={needleMaterial()} />
    </>
  );
});

function Pines({ spots, radius, shape, material }: { spots: [number, number][]; radius: number; shape: THREE.BufferGeometry; material: THREE.Material }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    if (!mesh.current) return;
    const o = new THREE.Object3D();
    const c = new THREE.Color();
    spots.forEach(([x, z], i) => {
      const s = 0.85 + ((i * 37) % 10) * 0.04; // small natural variation
      o.rotation.set(0, i * 1.7, 0);
      o.position.set(x, ground(x, z, radius), z);
      o.scale.set(s, s * (0.95 + ((i * 13) % 7) * 0.03), s);
      o.updateMatrix();
      mesh.current!.setMatrixAt(i, o.matrix);
      mesh.current!.setColorAt(i, c.setScalar(0.93 + ((i * 29) % 9) * 0.018));
    });
    mesh.current.instanceMatrix.needsUpdate = true;
    if (mesh.current.instanceColor) mesh.current.instanceColor.needsUpdate = true;
  }, [spots, radius, shape]);
  return <instancedMesh key={`${spots.length}${shape.uuid}`} ref={mesh} args={[shape, material, spots.length]} castShadow frustumCulled={false} />;
}
