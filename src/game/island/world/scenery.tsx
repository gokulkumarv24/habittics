"use client";

import { memo, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { islandHeight } from "@/lib/island";
import { geo } from "../engine/assets";
import { model, type Shape } from "../engine/merge";
import { fernMaterial, foliageMaterial, stoneMaterial } from "../engine/surface";
import { stripCards } from "../entities/fractal";

/**
 * Nature that every island has from the first day, so a new one is a place and
 * not a blank disc. None of it is a reward, and none of it stands for a habit.
 */

interface Item {
  x: number;
  y: number;
  z: number;
  s: number;
  rot: number;
}
const rnd = (i: number, salt: number) => {
  const v = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

/** Palms stand in the sand, in loose groups, and step aside for everything else. */
export function palmSpots(radius: number, avoid: { x: number; z: number; r: number }[]): Item[] {
  const out: Item[] = [];
  for (let i = 0; out.length < 9 && i < 220; i++) {
    const group = [2.6, 3.9, 5.5, 0.95][i % 4], a = group + (rnd(i, 1) - 0.5) * 0.75, d = radius * (0.76 + rnd(i, 2) * 0.18);
    const x = Math.cos(a) * d, z = Math.sin(a) * d, y = islandHeight(x, z, radius);
    if (y < 0.1 || y > 0.5) continue;
    if (avoid.some((o) => Math.hypot(x - o.x, z - o.z) < o.r + 0.6) || out.some((o) => Math.hypot(x - o.x, z - o.z) < 1.1)) continue;
    out.push({ x, y: y - 0.05, z, s: 0.85 + rnd(i, 3) * 0.5, rot: -a + (rnd(i, 4) - 0.5) * 1.2 }); // they lean out over the water
  }
  return out;
}

/** The trunk bends as it climbs. */
const bend = (t: number) => new THREE.Vector3(t * t * 0.75, t * 2.5, 0);
const palmWood = (snow: number) =>
  model("palm", () => {
    const top = bend(1);
    return [
      ...Array.from({ length: 9 }, (_, i): Shape => {
        const a = bend(i / 9), b = bend((i + 1) / 9), w = 0.15 - i * 0.009;
        return { g: geo.taper(7), c: "#6d5138", tip: "#a98a62", s: [w, a.distanceTo(b) * 1.16, w], p: [(a.x + b.x) / 2, (a.y + b.y) / 2, 0], r: [0, 0, -Math.atan2(b.x - a.x, b.y - a.y)], sway: 0.012 };
      }),
      ...[0, 2.1, 4.2].map((a): Shape => ({ g: geo.sphere(), c: "#4d3420", tip: "#7a5433", s: 0.1, p: [top.x + Math.cos(a) * 0.13, top.y - 0.1, Math.sin(a) * 0.13], smooth: true, sway: 0.012 })),
    ];
  }, snow * 0.5);
const palmFronds = (color: string, snow: number) =>
  stripCards(`palm|${color}`, snow * 0.55, () => {
    const top = bend(1), low = `#${new THREE.Color(color).multiplyScalar(0.62).getHexString()}`, high = `#${new THREE.Color(color).lerp(new THREE.Color("#d9ef8a"), 0.35).getHexString()}`;
    return Array.from({ length: 13 }, (_, i) => {
      const a = i * 2.4, young = i / 13, len = 1.45 - young * 0.4, rise = 0.12 + young * 0.6;
      const path = Array.from({ length: 6 }, (_, k) => {
        const t = k / 5;
        return new THREE.Vector3(top.x + Math.cos(a) * len * t, top.y + Math.sin(t * 1.9) * rise - t * t * (0.95 - young * 0.55), Math.sin(a) * len * t);
      });
      return { path, width: 0.3, low, high };
    });
  });

/** Boulders in the shallows, washed by the sea. */
function rocksFor(radius: number): Item[] {
  return Array.from({ length: 15 }, (_, i) => {
    const a = [2.2, 4.5, 5.9][i % 3] + (rnd(i, 5) - 0.5) * 0.6, d = radius * (1.02 + rnd(i, 6) * 0.17);
    return { x: Math.cos(a) * d, y: -0.12, z: Math.sin(a) * d, s: 0.22 + rnd(i, 7) ** 2 * 0.75, rot: i * 2.3 };
  });
}
const rock = (snow: number) => model("sea-rock", () => [
  { g: geo.dodeca(), c: "#4e5a63", tip: "#aeb6b4", s: [1, 0.85, 0.8], rough: 0.13 },
  { g: geo.dodeca(), c: "#4e5a63", tip: "#9aa5a6", s: [0.55, 0.5, 0.6], p: [0.8, -0.15, 0.3], rough: 0.13 },
], snow);

/** Neighbouring islands far out: they give the sea its size. */
const FAR_ISLES: Item[] = [[-31, 96, 1.25], [-13, 118, 0.85], [24, 104, 1.05], [47, 88, 0.8], [118, 92, 1.2], [-112, 100, 1.1], [172, 98, 1]].map(([deg, d, s], i) => ({ x: Math.sin((deg * Math.PI) / 180) * d, y: -0.4, z: -Math.cos((deg * Math.PI) / 180) * d, s, rot: i * 1.9 }));
const isle = (grass: string, tree: string, snow: number) =>
  model(`isle|${grass}|${tree}`, () => [
    { g: geo.sphere(), c: "#d9c08c", tip: "#e6d3a4", s: [11, 1, 6.6], smooth: true },
    { g: geo.ico1(), c: grass, tip: grass, s: [8.6, 2.6, 4.9], p: [0.4, 0.3, 0], rough: 0.05 },
    { g: geo.ico1(), c: "#76808a", tip: grass, s: [4.2, 5.6, 3.2], p: [-2.4, 0.5, -0.4], rough: 0.09 },
    { g: geo.dodeca(), c: "#5e6972", tip: "#97a2a8", s: [1.3, 1.5, 1.2], p: [10.6, 0.2, 1.4], rough: 0.12 },
    ...Array.from({ length: 34 }, (_, i): Shape => {
      const a = rnd(i, 8) * 6.283, r = 0.25 + rnd(i, 9) * 0.62, x = 0.4 + Math.cos(a) * r * 8.2, z = Math.sin(a) * r * 4.6, h = 1 + rnd(i, 10) * 0.9;
      return { g: geo.cone(6), c: `#${new THREE.Color(tree).multiplyScalar(0.6).getHexString()}`, tip: tree, s: [0.52, h * 1.5, 0.52], p: [x, 0.3 + 2.6 * Math.sqrt(Math.max(0, 1 - r * r)) + h * 0.5, z] };
    }),
  ], snow);

/** A tent and a log to sit on. The fire in front of it is the campfire decoration. */
export const CAMP = { tent: [-1.7, -1.1], fire: [0.2, 0.5] } as const;
const tent = (snow: number) => model("tent", () => {
  const lean = 0.56, wall = (side: number): Shape => ({ g: geo.box(), c: "#d9763a", tip: "#f4b56a", s: [0.05, 1.5, 1.9], p: [side * 0.4, 0.62, 0], r: [0, 0, side * lean] });
  return [
    wall(1), wall(-1),
    { g: geo.box(), c: "#5b4630", tip: "#8a6b48", s: [1.35, 0.04, 1.8], p: [0, 0.04, 0] },
    { g: geo.cylinder(6), c: "#6d5138", tip: "#a98a62", s: [0.03, 2.2, 0.03], p: [0, 1.27, 0], r: [Math.PI / 2, 0, 0] },
    ...[-0.98, 0.98].map((z): Shape => ({ g: geo.cylinder(6), c: "#6d5138", tip: "#a98a62", s: [0.03, 1.35, 0.03], p: [0, 0.64, z] })),
    { g: geo.capsule(), c: "#2f6f8f", tip: "#5aa7c4", s: [0.2, 0.36, 0.13], p: [0.22, 0.14, 0.1], r: [Math.PI / 2, 0, 0], smooth: true },
    { g: geo.cylinder(8), c: "#6a4a2e", tip: "#a07a4e", s: [0.17, 1.2, 0.17], p: [2.9, 0.16, 1.1], r: [Math.PI / 2, 0.5, 0], rough: 0.04 },
  ];
}, snow);

function Many({ items, shape, material, shadows }: { items: Item[]; shape: THREE.BufferGeometry; material: THREE.Material; shadows?: boolean }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    if (!mesh.current) return;
    const o = new THREE.Object3D();
    items.forEach((p, i) => {
      o.position.set(p.x, p.y, p.z);
      o.rotation.set(0, p.rot, 0);
      o.scale.setScalar(p.s);
      o.updateMatrix();
      mesh.current!.setMatrixAt(i, o.matrix);
    });
    mesh.current.instanceMatrix.needsUpdate = true;
  }, [items, shape]);
  if (!items.length) return null;
  return <instancedMesh key={`${items.length}${shape.uuid}`} ref={mesh} args={[shape, material, items.length]} castShadow={shadows} receiveShadow={shadows} frustumCulled={false} />;
}

export const Scenery = memo(function Scenery({ radius, palms, camp, grass, leaf, snow }: { radius: number; palms: Item[]; camp: boolean; grass: string; leaf: string; snow: number }) {
  const rocks = useMemo(() => rocksFor(radius), [radius]);
  const tents = useMemo(() => [{ x: CAMP.tent[0], y: Math.max(0.05, islandHeight(CAMP.tent[0], CAMP.tent[1], radius)), z: CAMP.tent[1], s: 1, rot: 0.55 }], [radius]);
  return (
    <>
      <Many items={palms} shape={palmWood(snow)} material={foliageMaterial()} shadows />
      <Many items={palms} shape={palmFronds(leaf, snow)} material={fernMaterial()} shadows />
      <Many items={rocks} shape={rock(snow)} material={stoneMaterial()} />
      <Many items={FAR_ISLES} shape={isle(grass, leaf, snow)} material={foliageMaterial()} />
      {camp && <Many items={tents} shape={tent(snow * 0.7)} material={foliageMaterial()} shadows />}
    </>
  );
});
