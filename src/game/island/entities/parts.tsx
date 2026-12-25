"use client";

import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { geo, mat, type MatOpts } from "../engine/assets";
import { emitDust } from "../store";

type V3 = [number, number, number];

/** One coloured primitive of a prop: geometry, colour, scale, position, rotation. */
export interface Part {
  g: THREE.BufferGeometry;
  c: string;
  s: V3;
  p: V3;
  r?: V3;
  o?: MatOpts;
}

export interface Placement {
  parts: Part[];
  x: number;
  y: number;
  z: number;
  rot: number;
}

/**
 * Draws any number of props built from parts. Identical (shape, colour) pairs
 * share one InstancedMesh, so 80 decorations cost about 30 draw calls, not 400.
 */
export const PartBatch = memo(function PartBatch({ placements, onPick }: { placements: Placement[]; onPick?: (index: number) => void }) {
  const groups = useMemo(() => {
    const map = new Map<string, { g: THREE.BufferGeometry; m: THREE.Material; matrices: THREE.Matrix4[]; owner: number[] }>();
    const base = new THREE.Object3D();
    const local = new THREE.Object3D();
    placements.forEach((pl, owner) => {
      base.position.set(pl.x, pl.y, pl.z);
      base.rotation.set(0, pl.rot, 0);
      base.updateMatrix();
      for (const part of pl.parts) {
        const wear = part.o?.emissive || part.o?.flat === false ? undefined : part.g === geo.box() ? "box" : part.g === geo.cylinder(8) || part.g === geo.taper(8) || part.g === geo.taper(6) ? "round" : undefined;
        const m = mat(part.c, wear ? { ...part.o, wear } : part.o);
        const key = `${part.g.uuid}|${m.uuid}`;
        let entry = map.get(key);
        if (!entry) map.set(key, (entry = { g: part.g, m, matrices: [], owner: [] }));
        local.position.set(...part.p);
        local.rotation.set(...(part.r ?? ([0, 0, 0] as V3)));
        local.scale.set(...part.s);
        local.updateMatrix();
        entry.matrices.push(base.matrix.clone().multiply(local.matrix));
        entry.owner.push(owner);
      }
    });
    return [...map.entries()];
  }, [placements]);
  return groups.map(([key, e]) => <Instances key={`${key}${e.matrices.length}`} {...e} onPick={onPick} />);
});

/** Same, but the newest prop drops in with a little bounce (used while decorating). */
export function PoppingBatch({ placements, onPick }: { placements: Placement[]; onPick?: (index: number) => void }) {
  const count = useRef(placements.length);
  const [fresh, setFresh] = useState(false);
  useEffect(() => {
    const grew = placements.length === count.current + 1;
    count.current = placements.length;
    if (!grew) return;
    setFresh(true);
    const id = setTimeout(() => setFresh(false), 700);
    return () => clearTimeout(id);
  }, [placements.length]);
  const settled = useMemo(() => (fresh ? placements.slice(0, -1) : placements), [placements, fresh]);
  const last = placements[placements.length - 1];
  return (
    <>
      <PartBatch placements={settled} onPick={onPick} />
      {fresh && last && <Pop key={placements.length} placement={last} />}
    </>
  );
}

function Pop({ placement }: { placement: Placement }) {
  const root = useRef<THREE.Group>(null);
  const t = useRef(0);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => emitDust(placement.x, placement.y, placement.z), []);
  const own = useMemo(() => [{ ...placement, x: 0, y: 0, z: 0 }], [placement]);
  useFrame((_, dt) => {
    if (!root.current) return;
    t.current = Math.min(1, t.current + dt / 0.6);
    const k = t.current, s = 1 - Math.pow(2, -9 * k) * Math.cos(k * 11); // overshoots, then settles
    root.current.scale.set(1 + (1 - s) * 0.35, Math.max(0.05, s), 1 + (1 - s) * 0.35);
  });
  return (
    <group ref={root} position={[placement.x, placement.y, placement.z]}>
      <PartBatch placements={own} />
    </group>
  );
}

function Instances({ g, m, matrices, owner, onPick }: { g: THREE.BufferGeometry; m: THREE.Material; matrices: THREE.Matrix4[]; owner: number[]; onPick?: (i: number) => void }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    matrices.forEach((mx, i) => mesh.setMatrixAt(i, mx));
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere(); // clicks are tested against this
  }, [matrices]);
  const click = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation();
    if (e.delta <= 8 && e.instanceId !== undefined) onPick!(owner[e.instanceId]);
  };
  return <instancedMesh ref={ref} args={[g, m, matrices.length]} castShadow receiveShadow frustumCulled={false} onClick={onPick ? click : undefined} />;
}

const box = (c: string, s: V3, p: V3, r?: V3, o?: MatOpts): Part => ({ g: geo.box(), c, s, p, r, o });
const cyl = (c: string, s: V3, p: V3, r?: V3, o?: MatOpts): Part => ({ g: geo.cylinder(8), c, s, p, r, o });
const cone = (c: string, s: V3, p: V3, o?: MatOpts): Part => ({ g: geo.cone(8), c, s, p, o });
const ball = (c: string, s: number | V3, p: V3, o?: MatOpts): Part => ({ g: geo.ico1(), c, s: typeof s === "number" ? [s, s, s] : s, p, o });
const gem = (c: string, s: number, p: V3, o?: MatOpts): Part => ({ g: geo.dodeca(), c, s: [s, s, s], p, o });

const WOOD = "#9a6a3a", DARK = "#6b4423", STONE = "#b6c0cc", WATER = "#38bdf8", LEAF = "#3f9a3a";
const GLOW = (c: string, i: number): MatOpts => ({ emissive: c, emissiveIntensity: i });
const flower = (c: string, x: number, z: number, h = 0.24): Part[] => [cyl(LEAF, [0.015, h, 0.015], [x, h / 2, z]), gem(c, 0.07, [x, h + 0.03, z])];

/** Shapes for every decoration in src/lib/island-decor.ts. */
export const DECOR_PARTS: Record<string, Part[]> = {
  path: [cyl(STONE, [0.3, 0.08, 0.26], [0, 0.03, 0])],
  flowerbed: [
    cyl(DARK, [0.42, 0.1, 0.42], [0, 0.04, 0]),
    ...(["#f472b6", "#fbbf24", "#a78bfa", "#fb7185", "#ffffff", "#f472b6"] as const).flatMap((c, i) => flower(c, Math.cos(i * 1.05) * 0.26, Math.sin(i * 1.05) * 0.26)),
    ...flower("#fbbf24", 0, 0, 0.32),
  ],
  fence: [-0.3, 0, 0.3].map((x) => box("#f1ece2", [0.08, 0.5, 0.06], [x, 0.25, 0])).concat([0.18, 0.38].map((y) => box("#f1ece2", [0.72, 0.06, 0.04], [0, y, 0]))),
  bench: [
    box(WOOD, [0.9, 0.06, 0.32], [0, 0.32, 0]),
    box(WOOD, [0.9, 0.24, 0.05], [0, 0.56, -0.17], [-0.15, 0, 0]),
    ...[-0.36, 0.36].map((x) => box("#475569", [0.06, 0.32, 0.28], [x, 0.16, 0])),
  ],
  mailbox: [cyl(DARK, [0.04, 0.6, 0.04], [0, 0.3, 0]), box("#dc2626", [0.2, 0.2, 0.34], [0, 0.68, 0]), box("#fbbf24", [0.02, 0.14, 0.05], [0.12, 0.8, -0.05])],
  campfire: [
    ...Array.from({ length: 7 }, (_, i) => gem("#94a3b8", 0.09, [Math.cos(i * 0.9) * 0.3, 0.05, Math.sin(i * 0.9) * 0.3])),
    ...[0, 1.05, 2.1].map((a) => cyl(DARK, [0.05, 0.46, 0.05], [0, 0.1, 0], [Math.PI / 2, 0, a])),
    cone("#fdba4d", [0.07, 0.2, 0.07], [0, 0.2, 0], GLOW("#f97316", 1.8)), // glowing heart; the flames are particles
  ],
  picnic: [
    box("#ef4444", [1, 0.03, 1], [0, 0.05, 0]),
    ...[-0.3, 0.3].flatMap((x) => [box("#fff7ed", [0.16, 0.032, 1.001], [x, 0.052, 0]), box("#fff7ed", [1.001, 0.033, 0.16], [0, 0.052, x])]),
    box("#c08a4a", [0.3, 0.2, 0.22], [0.22, 0.17, -0.2]),
    ball("#ef4444", 0.06, [-0.2, 0.12, 0.15]),
  ],
  arch: [
    ...[-0.45, 0.45].map((x) => cyl("#f1ece2", [0.05, 1.3, 0.05], [x, 0.65, 0])),
    box("#f1ece2", [1.05, 0.07, 0.12], [0, 1.32, 0]),
    ...Array.from({ length: 9 }, (_, i) => gem(["#f472b6", "#ffffff", "#fb7185"][i % 3], 0.1, [-0.48 + i * 0.12, 1.36 + Math.sin((i / 8) * Math.PI) * 0.16, 0.03])),
    ...[0.4, 0.8, 1.1].flatMap((y) => [-0.45, 0.45].map((x) => ball(LEAF, 0.1, [x, y, 0.02]))),
  ],
  pond: [
    ...Array.from({ length: 11 }, (_, i) => gem(STONE, 0.13, [Math.cos(i * 0.571) * 0.72, 0.06, Math.sin(i * 0.571) * 0.72])),
    cyl(WATER, [0.7, 0.05, 0.7], [0, 0.07, 0], undefined, { flat: false, roughness: 0.15, metalness: 0.1 }),
    ...([[0.3, 0.2], [-0.25, -0.3], [-0.35, 0.2]] as const).map(([x, z]) => cyl("#22c55e", [0.13, 0.02, 0.13], [x, 0.11, z])),
    gem("#f9a8d4", 0.07, [0.3, 0.16, 0.2]),
  ],
  house: [
    box("#f5e9d5", [1.4, 0.95, 1.15], [0, 0.48, 0]),
    { g: geo.cone(4), c: "#b45309", s: [1.2, 0.75, 1.1], p: [0, 1.32, 0], r: [0, Math.PI / 4, 0] },
    box("#7c4a21", [0.3, 0.55, 0.04], [0, 0.28, 0.58]),
    ...[-0.45, 0.45].map((x) => box("#fde68a", [0.24, 0.24, 0.04], [x, 0.55, 0.58], undefined, GLOW("#fbbf24", 0.8))),
    box("#94a3b8", [0.18, 0.5, 0.18], [0.4, 1.5, -0.15]),
  ],
  fountain: [
    cyl(STONE, [0.7, 0.24, 0.7], [0, 0.12, 0]),
    cyl(WATER, [0.6, 0.04, 0.6], [0, 0.24, 0], undefined, { flat: false, roughness: 0.15 }),
    cyl(STONE, [0.1, 0.6, 0.1], [0, 0.5, 0]),
    cyl(STONE, [0.32, 0.08, 0.32], [0, 0.78, 0]),
    cyl(WATER, [0.27, 0.03, 0.27], [0, 0.82, 0], undefined, { flat: false, roughness: 0.15 }),
    ball("#bae6fd", 0.1, [0, 0.95, 0], GLOW("#38bdf8", 0.4)),
  ],
  statue: [
    box(STONE, [0.7, 0.3, 0.7], [0, 0.15, 0]),
    { g: geo.taper(6), c: "#e2e8f0", s: [0.2, 0.75, 0.2], p: [0, 0.68, 0] },
    ball("#e2e8f0", 0.17, [0, 1.18, 0]),
    { g: geo.octa(), c: "#fbbf24", s: [0.14, 0.2, 0.14], p: [0, 1.55, 0], o: GLOW("#f59e0b", 0.6) },
  ],
};

/** Rare flowers from quests: tall, glowing, three colours. */
export const RARE_FLOWERS: Part[][] = ["#22d3ee", "#c084fc", "#fda4af"].map((c) => [
  cyl("#15803d", [0.025, 0.55, 0.025], [0, 0.27, 0]),
  ...[0, 1, 2, 3, 4].map((i) => gem(c, 0.09, [Math.cos(i * 1.257) * 0.12, 0.58, Math.sin(i * 1.257) * 0.12], GLOW(c, 0.9))),
  gem("#fef9c3", 0.07, [0, 0.62, 0], GLOW("#fde047", 1.2)),
]);

const islet = (r: number): Part[] => [cyl("#e3cf9b", [r, 0.5, r], [0, -0.1, 0]), cyl("#6cc04a", [r * 0.78, 0.2, r * 0.78], [0, 0.2, 0])];

/**
 * Shared builds, listed in building order: a project that is 40% done shows the
 * first 40% of its parts. +X points away from the island.
 */
export const BUILD_PARTS: Record<string, Part[]> = {
  bridge: [
    ...islet(1).map((p) => ({ ...p, p: [5.4, p.p[1], 0] as V3 })),
    ...Array.from({ length: 12 }, (_, i) => {
      const x = i * 0.4, y = 0.35 + Math.sin(((i + 0.5) / 12) * Math.PI) * 0.7;
      return [
        box(i % 2 ? "#a16207" : "#b7791f", [0.38, 0.08, 0.95], [x, y, 0]),
        ...(i % 3 === 0 ? [-0.45, 0.45].map((z) => cyl(DARK, [0.05, 0.6, 0.05], [x, y + 0.28, z])) : []),
      ];
    }).flat(),
    cyl(DARK, [0.05, 1.3, 0.05], [5.4, 0.9, 0]),
    box("#f43f5e", [0.5, 0.3, 0.03], [5.67, 1.38, 0]),
  ],
  boat: [
    box("#7c4a21", [1.8, 0.2, 0.7], [0, 0.05, 0]),
    box("#9a6a3a", [2.1, 0.22, 0.85], [0, 0.24, 0]),
    box("#9a6a3a", [0.35, 0.3, 0.5], [1.15, 0.32, 0], [0, 0, 0.4]),
    box("#f1ece2", [2.1, 0.05, 0.9], [0, 0.37, 0]),
    cyl(DARK, [0.05, 2.2, 0.05], [0.1, 1.45, 0]),
    { g: geo.cone(3), c: "#ffffff", s: [0.85, 1.7, 0.05], p: [-0.42, 1.5, 0] },
    { g: geo.cone(3), c: "#fda4af", s: [0.55, 1.2, 0.05], p: [0.62, 1.25, 0] },
    box("#f43f5e", [0.35, 0.2, 0.02], [0.3, 2.45, 0]),
  ],
  balloon: [
    box("#9a6a3a", [0.6, 0.45, 0.6], [0, 0, 0]),
    box("#7c4a21", [0.68, 0.08, 0.68], [0, 0.24, 0]),
    ...[[-0.27, -0.27], [0.27, -0.27], [-0.27, 0.27], [0.27, 0.27]].map(([x, z]) => cyl("#e7e5e4", [0.015, 1, 0.015], [x * 1.3, 0.72, z * 1.3])),
    { g: geo.sphere(), c: "#f59e0b", s: [0.6, 0.6, 0.6], p: [0, 1.35, 0], o: { flat: false } },
    { g: geo.sphere(), c: "#f43f5e", s: [1.15, 0.75, 1.15], p: [0, 1.95, 0], o: { flat: false } },
    { g: geo.sphere(), c: "#fbbf24", s: [1.25, 0.6, 1.25], p: [0, 2.3, 0], o: { flat: false } },
    { g: geo.sphere(), c: "#f43f5e", s: [1.02, 0.65, 1.02], p: [0, 2.72, 0], o: { flat: false } },
  ],
  tower: [
    ...islet(1.2),
    ...Array.from({ length: 6 }, (_, i): Part => ({ g: geo.taper(8), c: i % 2 ? "#cbd5e1" : "#a3afbd", s: [0.62 - i * 0.05, 0.42, 0.62 - i * 0.05], p: [0, 0.5 + i * 0.4, 0] })),
    cyl(DARK, [0.5, 0.08, 0.5], [0, 2.75, 0]),
    ball("#fb923c", 0.26, [0, 3, 0], GLOW("#f97316", 1.8)),
    cone("#fde047", [0.16, 0.45, 0.16], [0, 3.3, 0], GLOW("#facc15", 2)),
  ],
};
