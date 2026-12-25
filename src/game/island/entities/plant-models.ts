import * as THREE from "three";
import { geo } from "../engine/assets";
import { model, type Shape, type V3 } from "../engine/merge";
import { growTree, leafCards, stripCards } from "./fractal";

/** Rough height of a plant at each growth stage (0-5). */
const H = [0.3, 0.5, 0.95, 1.45, 1.95, 2.45];
const shade = (c: string, l: number) => `#${new THREE.Color(c).offsetHSL(0, 0, l).getHexString()}`;
const blend = (a: string, b: string, t: number) => `#${new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString()}`;
const around = (n: number, make: (a: number, i: number) => Shape | Shape[], start = 0) => Array.from({ length: n }, (_, i) => make(start + (i / n) * Math.PI * 2, i)).flat();
const at = (a: number, r: number, y: number): V3 => [Math.cos(a) * r, y, Math.sin(a) * r];

const BARK = "#6f4a2a", BARK_TIP = "#9a6b40", STEM = "#4d8f3a";

const soil = (): Shape[] => [
  { g: geo.taper(9), c: "#4a3220", tip: "#7a5636", s: [0.46, 0.16, 0.46], p: [0, 0.03, 0], rough: 0.06 },
  ...around(4, (a, i): Shape => ({ g: geo.dodeca(), c: "#8d9aa8", tip: "#b9c4cf", s: 0.055 + (i % 2) * 0.02, p: at(a + 0.5, 0.44, 0.05) })),
];

/** A pointed leaf growing from radius `r`, height `y`, leaning outwards by `tilt`. */
const leafOut = (c: string, a: number, r: number, y: number, len: number, w: number, tilt: number, sway = 0.1): Shape => {
  const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2 - a);
  const lean = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), tilt);
  const e = new THREE.Euler().setFromQuaternion(turn.multiply(lean));
  const d = r + Math.sin(tilt) * len * 0.5;
  return { g: geo.octa(), c: shade(c, -0.06), tip: shade(c, 0.1), s: [w, len / 2, w * 0.28], p: [Math.cos(a) * d, y + Math.cos(tilt) * len * 0.5, Math.sin(a) * d], r: [e.x, e.y, e.z], sway };
};
const move = (s: Shape, x: number, z: number): Shape => ({ ...s, p: [s.p![0] + x, s.p![1], s.p![2] + z] });
const stem = (x: number, z: number, h: number, w = 0.03, c = STEM): Shape => ({ g: geo.cylinder(5), c: shade(c, -0.05), tip: c, s: [w, h, w], p: [x, h / 2, z], sway: 0.1 });

/** Species that are real trees: branches by fractal rule, leaves as masked cards. */
const TREES: Record<string, { bark: string; barkTip: string; lean: number; spread: number; seed: number; leafSize: number }> = {
  sprout: { bark: BARK, barkTip: BARK_TIP, lean: 0.04, spread: 0.62, seed: 11, leafSize: 0.17 },
  cherry: { bark: "#4f3426", barkTip: "#86604c", lean: 0.2, spread: 0.86, seed: 29, leafSize: 0.18 },
};
const tree = (species: string, stage: number) => {
  const t = TREES[species];
  return growTree({ height: H[stage] * (species === "cherry" ? 0.86 : 0.92), width: 0.045 + stage * 0.02, depth: stage >= 4 ? 3 : 2, spread: t.spread, lean: t.lean, bark: t.bark, barkTip: t.barkTip, seed: t.seed });
};
/** Leaves drawn as masked cards: the crown of a tree or the fronds of a fern. Null for the rest. */
export function crownModel(species: string, stage: number, leaf: string, bloom: string, snow: number): THREE.BufferGeometry | null {
  if (stage < 2) return null;
  if (species === "fern")
    return stripCards(`fern|${stage}|${leaf}`, snow * 0.6, () => {
      const n = 6 + stage * 2, len = 0.4 + stage * 0.2;
      return Array.from({ length: n }, (_, i) => {
        const a = i * 2.4, inner = i / n, reach = len * (0.95 - inner * 0.5), rise = len * (0.5 + inner * 0.75);
        const path = Array.from({ length: 5 }, (_, k) => {
          const t = k / 4;
          return new THREE.Vector3(Math.cos(a) * reach * t, 0.1 + Math.sin(t * Math.PI * (0.72 - inner * 0.2)) * rise, Math.sin(a) * reach * t);
        });
        return { path, width: len * 0.3, low: shade(leaf, -0.04), high: shade(leaf, 0.16) };
      });
    });
  if (!TREES[species]) return null;
  const blossoming = species === "cherry" ? (stage >= 5 ? 0.9 : stage >= 4 ? 0.4 : 0) : 0;
  const c = blend(leaf, bloom, blossoming);
  return leafCards(`${species}|${stage}|${leaf}|${bloom}|${snow}`, () => ({
    tips: tree(species, stage).tips, size: TREES[species].leafSize * (0.46 + stage * 0.09), perTip: stage >= 4 ? 6 : 9,
    low: shade(c, -0.05), high: shade(c, 0.17), accent: species === "sprout" && stage >= 5 ? bloom : undefined, snow,
  }));
}

type Build = (stage: number, leaf: string, bloom: string) => Shape[];

const seedling: Build = (stage, leaf) =>
  stage === 0
    ? [{ g: geo.cone(5), c: shade(leaf, -0.05), tip: shade(leaf, 0.1), s: [0.06, 0.2, 0.06], p: [0, 0.18, 0], sway: 0.1 }]
    : [stem(0, 0, 0.36), ...around(2, (a) => leafOut(leaf, a, 0.01, 0.3, 0.3, 0.13, 0.95)), leafOut(leaf, 1.5, 0, 0.34, 0.2, 0.08, 0.2)];

const MODELS: Record<string, Build> = {
  // Round, friendly tree; its leaves come from crownModel
  sprout: (s) => tree("sprout", s).wood,
  // Only the crown bud; the fronds are fractal cards from crownModel
  fern: (s, leaf) => around(5, (a) => leafOut(leaf, a, 0.02, 0.06, 0.12 + s * 0.03, 0.04, 0.3, 0.05)),
  // A bunch of cups on slim stems
  tulip: (s, leaf, bloom) => {
    const n = [0, 0, 2, 4, 6, 9][s], h = 0.4 + s * 0.13, open = s >= 5;
    return [
      ...around(n + 2, (a) => leafOut(leaf, a + 0.3, 0.1, 0.05, h * 0.85, 0.075, 0.4)),
      ...around(n, (a, i) => {
        const r = i === 0 ? 0 : 0.14 + (i % 2) * 0.14, x = Math.cos(a) * r, z = Math.sin(a) * r, y = h * (0.85 + ((i * 7) % 5) * 0.09);
        const size = 0.085 + s * 0.012, c = s >= 4 ? bloom : blend(leaf, bloom, 0.45);
        return [
          stem(x, z, y),
          { g: geo.octa(), c: shade(c, -0.08), tip: c, s: [size, size * 1.35, size] as V3, p: [x, y + size * 0.6, z] as V3, sway: 0.1 },
          ...(open ? around(3, (b): Shape => ({ g: geo.octa(), c, tip: shade(c, 0.12), s: [size * 0.6, size * 1.25, size * 0.6], p: [x + Math.cos(b) * size * 0.55, y + size * 0.95, z + Math.sin(b) * size * 0.55], sway: 0.1 })) : []),
        ];
      }),
    ];
  },
  // Tall stalks with big golden faces
  sunflower: (s, leaf, bloom) => {
    const stalks = [[0, 0, 1], [0.3, -0.12, 0.76], [-0.3, 0.06, 0.62]].slice(0, s >= 5 ? 3 : s >= 4 ? 2 : 1);
    return stalks.flatMap(([x, z, k]) => {
      const h = H[s] * 0.84 * k, face = (0.1 + s * 0.035) * (0.6 + k * 0.4), tilt = 1.05;
      const top: V3 = [x, h, z + 0.06];
      return [
        stem(x, z, h, 0.035 + s * 0.004),
        ...Array.from({ length: s }, (_, i) => move(leafOut(leaf, i * 2.4 + x, 0.02, h * (0.2 + i * 0.13), 0.3 + s * 0.02, 0.12, 1.15), x, z)),
        { g: geo.cylinder(10), c: "#4a2c14", tip: "#7a4a22", s: [face * 0.62, 0.07, face * 0.62], p: top, r: [tilt, 0, 0] as V3, sway: 0.1 },
        ...(s >= 3
          ? around(s >= 5 ? 13 : 9, (a): Shape => {
              // Petals lie in the plane of the face, which looks towards +Z
              const len = face * (s >= 5 ? 0.62 : 0.4), d = face * 0.55 + len * 0.55, u = Math.cos(a) * d, v = Math.sin(a) * d;
              return { g: geo.octa(), c: shade(bloom, -0.05), tip: shade(bloom, 0.06), s: [len * 0.42, len, 0.02], p: [x + u, h + v * Math.sin(tilt), z + 0.06 - v * Math.cos(tilt)], r: [tilt - Math.PI / 2, 0, a - Math.PI / 2], sway: 0.1 };
            })
          : []),
      ];
    });
  },
  // Ribbed desert column with arms
  cactus: (s, leaf, bloom) => {
    const h = H[s] * 0.7, w = 0.12 + s * 0.026;
    const rib = (x: number, y: number, z: number, r: number, len: number): Shape[] => [
      { g: geo.capsule(), c: shade(leaf, -0.07), tip: shade(leaf, 0.1), s: [r, len / 3, r], p: [x, y, z], smooth: true },
      ...around(6, (a): Shape => ({ g: geo.box(), c: shade(leaf, 0.02), tip: shade(leaf, 0.16), s: [r * 0.2, len * 0.62, r * 0.2], p: [x + Math.cos(a) * r * 0.95, y, z + Math.sin(a) * r * 0.95], r: [0, -a, 0] })),
    ];
    const arm = (side: number, y: number, len: number): Shape[] => [
      { g: geo.cylinder(8), c: shade(leaf, -0.05), tip: leaf, s: [w * 0.5, w * 2, w * 0.5], p: [side * w * 1.7, y, 0], r: [0, 0, Math.PI / 2], smooth: true },
      ...rib(side * w * 2.5, y + len * 0.42, 0, w * 0.52, len),
    ];
    return [
      ...rib(0, 0.08 + h / 2, 0, w, h),
      ...(s >= 3 ? arm(1, h * 0.42, h * 0.42) : []),
      ...(s >= 4 ? arm(-1, h * 0.55, h * 0.36) : []),
      ...(s >= 5 ? ([[0, h + 0.14, 1.3], [w * 2.5, h * 0.92, 0.9], [-w * 2.5, h * 0.99, 0.9]] as const).flatMap(([x, y, k]) => around(6, (a): Shape => ({ g: geo.octa(), c: bloom, tip: shade(bloom, 0.12), s: [0.035 * k, 0.08 * k, 0.035 * k], p: [x + Math.cos(a) * 0.06 * k, y, Math.sin(a) * 0.06 * k], r: [Math.sin(a) * 0.6, 0, -Math.cos(a) * 0.6] }))) : []),
    ];
  },
  // Water lilies in a small stone basin
  lotus: (s, leaf, bloom) => {
    const flowers = [[0, 0, 1.25], [0.3, 0.2, 0.75], [-0.28, -0.22, 0.7]].slice(0, s >= 5 ? 3 : s >= 3 ? s - 2 : 1);
    return [
      ...around(11, (a, i): Shape => ({ g: geo.dodeca(), c: "#8794a3", tip: "#c3ccd6", s: 0.12 + (i % 3) * 0.02, p: at(a, 0.62, 0.07), rough: 0.12 })),
      { g: geo.cylinder(14), c: "#2a8fae", tip: "#46bfd6", s: [0.6, 0.08, 0.6], p: [0, 0.08, 0] },
      ...around(2 + s, (a, i): Shape => ({ g: geo.cylinder(8), c: leaf, tip: shade(leaf, 0.08), s: [0.13 + (i % 2) * 0.04, 0.02, 0.13 + (i % 2) * 0.04], p: at(a + 0.4, 0.4, 0.135) })),
      ...flowers.flatMap(([x, z, k]) => {
        const size = (0.12 + s * 0.035) * k, open = 0.15 + s * 0.13;
        return [
          ...[[8, 1, open], [6, 0.8, open * 0.6], [4, 0.6, open * 0.25]].flatMap(([n, len, tilt], ring) =>
            around(n, (a) => move(leafOut(blend(bloom, "#ffffff", ring * 0.22), a + ring * 0.4, 0.03, 0.14, size * len * 1.7, size * 0.34, tilt * 1.4, 0.03), x, z))
          ),
          { g: geo.dodeca(), c: "#f59e0b", tip: "#fde047", s: size * 0.28, p: [x, 0.14 + size * 0.5, z] as V3 },
        ];
      }),
    ];
  },
  // Leaning trunk with wide branches, petals on the ground when it blooms
  cherry: (s, _leaf, bloom) => [
    ...tree("cherry", s).wood,
    ...(s >= 5 ? around(14, (a, i): Shape => ({ g: geo.octa(), c: bloom, s: [0.05, 0.008, 0.035], p: at(a * 1.7, 0.5 + (i % 4) * 0.12, 0.12 - (i % 4) * 0.02) })) : []),
  ],
};

/** One merged, cached model per look: a whole plant is a single draw call. */
export function plantModel(species: string, stage: number, leaf: string, bloom: string, snow: number): THREE.BufferGeometry {
  return model(`${species}|${stage}|${leaf}|${bloom}`, () => [...(species === "lotus" && stage >= 2 ? [] : soil()), ...(stage < 2 ? seedling : MODELS[species] ?? MODELS.sprout)(stage, leaf, bloom)], snow);
}

export const dropModel = () =>
  model("drop", () => [
    { g: geo.sphere(), c: "#0ea5e9", tip: "#7dd3fc", s: 0.13, smooth: true },
    { g: geo.cone(12), c: "#4fc3f7", tip: "#c8f0ff", s: [0.112, 0.2, 0.112], p: [0, 0.15, 0], smooth: true },
  ]);

/** Pine for the focus grove; `color` follows the season. A slim dark core inside feathery branches. */
export const pineModel = (color: string, snow: number) =>
  model(`pine|${color}`, () => [
    { g: geo.taper(6), c: "#5a3a22", tip: "#7a5230", s: [0.08, 0.7, 0.08], p: [0, 0.35, 0] },
    ...PINE_TIERS.map(([y, r, h], i): Shape => ({ g: geo.cone(7), c: shade(color, -0.12), tip: shade(color, -0.03), s: [r * 0.74, h, r * 0.74], p: [0, y, 0], r: [0, i * 0.4, 0], rough: 0.07, sway: 0.03 })),
  ], snow * 0.7);
const PINE_TIERS = [[0.56, 0.46, 0.55, 9], [0.86, 0.38, 0.5, 8], [1.14, 0.29, 0.44, 7], [1.4, 0.18, 0.36, 5]] as const;
export const pineNeedles = (color: string, snow: number) =>
  stripCards(`pine|${color}`, snow * 0.75, () =>
    PINE_TIERS.flatMap(([y, r, h, n], tier) =>
      Array.from({ length: n }, (_, i) => {
        const a = (i / n) * Math.PI * 2 + tier * 0.7, x = Math.cos(a), z = Math.sin(a), top = y + h * 0.22, out = r * 1.28;
        const path = [0, 0.55, 1].map((t) => new THREE.Vector3(x * (0.02 + out * t), top - h * (0.18 * t + 0.42 * t * t), z * (0.02 + out * t)));
        return { path, width: r * 0.52, low: shade(color, -0.05), high: shade(color, 0.1 + tier * 0.015) };
      })
    )
  );
