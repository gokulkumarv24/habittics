"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { islandHeight, noise2 } from "@/lib/island";
import { poissonDisk } from "@/lib/poisson";
import type { Season, SeasonLook } from "@/lib/season";
import { cached, geo } from "../engine/assets";
import { model, type Shape } from "../engine/merge";
import { bladeMaterial, foliageMaterial, solidMaterial, stoneMaterial, weedMaterial } from "../engine/surface";
import { pathAt } from "./terrain";

const FLOWER_COLORS = ["#f472b6", "#fbbf24", "#a78bfa", "#fb923c", "#f9a8d4", "#ffffff"];

interface Spot {
  x: number;
  y: number;
  z: number;
  r: number;
}

/**
 * Poisson-disk scattering on land: nothing crowds, meadows thicken and thin out
 * with the noise, and plots, decorations and paths stay clear.
 */
function scatter(count: number, radius: number, avoid: [number, number][], paths: [number, number][], minH: number, maxH: number, salt: number, patchy = 0.35): Spot[] {
  if (!count) return [];
  const usual = Math.sqrt((Math.PI * radius * radius * 0.5) / count) * 0.82;
  return poissonDisk({
    radius, count, seed: salt,
    gap: (x, z) => {
      const y = islandHeight(x, z, radius);
      if (y < minH || y > maxH) return 0;
      const n = noise2(x * 0.5 + salt, z * 0.5);
      if (n < patchy) return 0;
      if (avoid.some(([ax, az]) => (x - ax) ** 2 + (z - az) ** 2 < 0.5)) return 0;
      if (paths.length && pathAt(x, z, paths) > 0.35) return 0;
      return usual * (1.35 - (n - patchy) * 0.9); // denser in the heart of a meadow
    },
  }).map((p) => ({ ...p, y: islandHeight(p.x, p.z, radius) }));
}

/** Two crossed cards that carry a masked wild plant. */
const weedCards = () =>
  cached("weed-cards", () => {
    const pos: number[] = [], uv: number[] = [], nor: number[] = [], sway: number[] = [], col: number[] = [], index: number[] = [];
    [0.3, 1.9].forEach((a, k) => {
      for (const [x, y] of [[-0.5, 0], [0.5, 0], [0.5, 1], [-0.5, 1]]) {
        pos.push(Math.cos(a) * x, y, Math.sin(a) * x);
        uv.push(x + 0.5, y);
        nor.push(0, 1, 0);
        sway.push(y * 0.14);
        col.push(...[0, 0, 0].map(() => 0.7 + y * 0.45));
      }
      const v = k * 4;
      index.push(v, v + 1, v + 2, v, v + 2, v + 3);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute("sway", new THREE.Float32BufferAttribute(sway, 1));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(index);
    return g;
  });
/** Wild plants per season: how many, and their colours */
const WEEDS: Record<Season, { count: number; colors: string[] }> = {
  spring: { count: 90, colors: ["#8fd65f", "#a7de72", "#e7a6cf"] },
  summer: { count: 90, colors: ["#6fbf4d", "#8fcf5a", "#d9c25a"] },
  autumn: { count: 80, colors: ["#d08a3a", "#b9702e", "#c9a24a"] },
  winter: { count: 34, colors: ["#b8b3a4", "#d5dbe0"] },
};
const placeWeed = (o: THREE.Object3D, b: Spot) => {
  o.position.set(b.x, b.y - 0.02, b.z);
  o.rotation.set(0, b.r * 9, 0);
  const h = 0.38 + b.r * 0.34;
  o.scale.set(h * 0.95, h, h * 0.95);
};

/** Five curved blades in one tuft: dark at the root, light at the tip. */
const tuft = () =>
  cached("tuft", () => {
    const pos: number[] = [], col: number[] = [], sway: number[] = [], nor: number[] = [];
    for (let i = 0; i < 5; i++) {
      const a = i * 1.3, h = 0.7 + ((i * 3) % 5) * 0.12, lean = 0.3 + (i % 3) * 0.12, w = 0.13;
      const x = Math.cos(a) * 0.12, z = Math.sin(a) * 0.12, dx = Math.cos(a), dz = Math.sin(a);
      pos.push(x - dz * w, 0, z + dx * w, x + dz * w, 0, z - dx * w, x + dx * lean, h, z + dz * lean);
      col.push(0.72, 0.76, 0.7, 0.72, 0.76, 0.7, 1.55, 1.5, 1.3);
      sway.push(0, 0, 0.35 * h);
      nor.push(0, 1, 0, 0, 1, 0, 0, 1, 0); // lit like the ground it stands on
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute("sway", new THREE.Float32BufferAttribute(sway, 1));
    return g;
  });
const blossom = () => model("blossom", () => [...Array.from({ length: 5 }, (_, i): Shape => ({ g: geo.octa(), c: "#ffffff", s: [0.42, 0.12, 0.26], p: [Math.cos(i * 1.257) * 0.45, 1.4, Math.sin(i * 1.257) * 0.45], r: [0, -i * 1.257, 0.2], sway: 0.12 })), { g: geo.octa(), c: "#fff3c4", s: 0.26, p: [0, 1.46, 0], sway: 0.12 }]);

/** Small things lying around, different in every season. */
const LITTER: Record<Season, { shapes: () => Shape[]; colors: string[]; count: number; size: [number, number] }> = {
  spring: { shapes: () => [{ g: geo.octa(), c: "#ffffff", s: [1, 0.12, 0.65] }], colors: ["#fbcfe8", "#f9a8d4", "#ffffff"], count: 170, size: [0.045, 0.03] },
  summer: {
    shapes: () => [
      { g: geo.cylinder(6), c: "#fff7e6", s: [0.22, 0.7, 0.22], p: [0, 0.3, 0] },
      { g: geo.sphere(), c: "#ffffff", s: [0.62, 0.42, 0.62], p: [0, 0.68, 0], smooth: true },
    ],
    colors: ["#ef6a5a", "#f2b36b", "#e9dcc6"], count: 46, size: [0.12, 0.1],
  },
  autumn: { shapes: () => [{ g: geo.octa(), c: "#ffffff", s: [1, 0.14, 0.6] }], colors: ["#ea580c", "#f59e0b", "#b45309", "#dc2626"], count: 420, size: [0.07, 0.05] },
  winter: { shapes: () => [{ g: geo.ico1(), c: "#dfeaf5", tip: "#ffffff", s: [1, 0.3, 0.75], rough: 0.05 }], colors: ["#ffffff", "#f1f7fd"], count: 60, size: [0.3, 0.45] },
};
const stone = () => model("stone", () => [{ g: geo.dodeca(), c: "#7f8b99", tip: "#c4ccd6", s: 1, rough: 0.12 }]);

function Scattered({ spots, shape, material, place, colorOf, shadows = false }: { spots: Spot[]; shape: THREE.BufferGeometry; material: THREE.Material; place: (o: THREE.Object3D, s: Spot, i: number) => void; colorOf?: (c: THREE.Color, s: Spot, i: number) => void; shadows?: boolean }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const key = `${shape.uuid}${spots.length}`;
  useLayoutEffect(() => {
    const m = mesh.current;
    if (!m) return;
    const o = new THREE.Object3D(), c = new THREE.Color();
    spots.forEach((s, i) => {
      place(o, s, i);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
      if (colorOf) {
        colorOf(c, s, i);
        m.setColorAt(i, c);
      }
    });
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [spots, place, colorOf, key]);
  if (!spots.length) return null;
  return <instancedMesh key={key} ref={mesh} args={[shape, material, spots.length]} castShadow={shadows} receiveShadow frustumCulled={false} />;
}

const placeGrass = (o: THREE.Object3D, b: Spot) => {
  o.position.set(b.x, b.y - 0.01, b.z);
  o.rotation.set(0, b.r * 20, 0);
  o.scale.setScalar(0.17 + b.r * 0.13);
};
const placeFlower = (o: THREE.Object3D, b: Spot) => {
  o.position.set(b.x, b.y, b.z);
  o.rotation.set(0, b.r * 6, 0);
  o.scale.setScalar(0.085 + b.r * 0.05);
};
const placeStone = (o: THREE.Object3D, b: Spot) => {
  o.position.set(b.x, b.y, b.z);
  o.rotation.set(b.r * 3, b.r * 6, b.r);
  o.scale.setScalar(0.09 + b.r * b.r * 0.26);
};
const flowerColor = (c: THREE.Color, b: Spot) => c.set(FLOWER_COLORS[Math.floor(b.r * FLOWER_COLORS.length)]);

/** Grass, flowers, stones and seasonal litter: one draw call each, moved by the wind on the GPU. */
export function Vegetation({ radius, avoid, paths, season, look, grassCount, flowerCount, detail }: { radius: number; avoid: [number, number][]; paths: [number, number][]; season: Season; look: SeasonLook; grassCount: number; flowerCount: number; detail: number }) {
  const blades = useMemo(() => scatter(grassCount, radius, avoid, paths, 0.3, 1.6, 11, 0.28), [grassCount, radius, avoid, paths]);
  const blooms = useMemo(() => scatter(flowerCount, radius, avoid, paths, 0.35, 1.5, 53), [flowerCount, radius, avoid, paths]);
  const stones = useMemo(() => scatter(46, radius * 1.02, avoid, [], 0.0, 0.35, 97), [radius, avoid]);
  const litter = LITTER[season];
  const bits = useMemo(() => scatter(Math.round(litter.count * detail), radius, avoid, [], 0.2, 1.6, 131, 0.2), [litter, detail, radius, avoid]);
  const wild = WEEDS[season];
  const weeds = useMemo(() => scatter(Math.round(wild.count * detail), radius, avoid, paths, 0.38, 1.6, 211, 0.4), [wild, detail, radius, avoid, paths]);
  const style = useMemo(
    () => ({
      grass: (c: THREE.Color, b: Spot) => void c.set(look.blade).offsetHSL((b.r - 0.5) * 0.04, 0, (b.r - 0.5) * 0.12),
      weed: (c: THREE.Color, b: Spot, i: number) => void c.set(wild.colors[i % wild.colors.length]).offsetHSL(0, 0, (b.r - 0.5) * 0.08),
      bit: (c: THREE.Color, _: Spot, i: number) => void c.set(litter.colors[i % litter.colors.length]),
      placeBit: (o: THREE.Object3D, b: Spot) => {
        o.position.set(b.x, b.y + 0.015, b.z);
        o.rotation.set(season === "autumn" || season === "spring" ? (b.r - 0.5) * 0.6 : 0, b.r * 40, 0);
        o.scale.setScalar(litter.size[0] + b.r * litter.size[1]);
      },
    }),
    [look, litter, season, wild]
  );
  return (
    <>
      <Scattered spots={blades} shape={tuft()} material={bladeMaterial()} place={placeGrass} colorOf={style.grass} />
      <Scattered spots={weeds} shape={weedCards()} material={weedMaterial()} place={placeWeed} colorOf={style.weed} />
      <Scattered spots={blooms} shape={blossom()} material={foliageMaterial()} place={placeFlower} colorOf={flowerColor} />
      <Scattered spots={stones} shape={stone()} material={stoneMaterial()} place={placeStone} shadows />
      <Scattered spots={bits} shape={model(`litter|${season}`, litter.shapes)} material={solidMaterial()} place={style.placeBit} colorOf={style.bit} />
    </>
  );
}
