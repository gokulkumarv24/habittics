import * as THREE from "three";
import { geo } from "../engine/assets";
import { model, type Shape, type V3 } from "../engine/merge";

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

/** A clump of leaves: dark below, light on top. */
const clump = (leaf: string, r: number, p: V3, tip = shade(leaf, 0.12)): Shape => ({ g: geo.ico1(), c: shade(leaf, -0.09), tip, s: [r, r * 0.88, r], p, rough: 0.1, sway: 0.045 });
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

type Build = (stage: number, leaf: string, bloom: string) => Shape[];

const seedling: Build = (stage, leaf) =>
  stage === 0
    ? [{ g: geo.cone(5), c: shade(leaf, -0.05), tip: shade(leaf, 0.1), s: [0.06, 0.2, 0.06], p: [0, 0.18, 0], sway: 0.1 }]
    : [stem(0, 0, 0.36), ...around(2, (a) => leafOut(leaf, a, 0.01, 0.3, 0.3, 0.13, 0.95)), leafOut(leaf, 1.5, 0, 0.34, 0.2, 0.08, 0.2)];

const MODELS: Record<string, Build> = {
  // Round, friendly tree covered in small blossoms
  sprout: (s, leaf, bloom) => {
    const h = H[s], r = 0.2 + s * 0.085, y = h * 0.62;
    return [
      { g: geo.taper(7), c: BARK, tip: BARK_TIP, s: [0.05 + s * 0.022, h * 0.62, 0.05 + s * 0.022], p: [0, h * 0.31, 0], rough: 0.05 },
      clump(leaf, r, [0, y + r * 0.55, 0]),
      ...(s >= 3 ? around(s, (a, i) => clump(leaf, r * 0.62, [Math.cos(a) * r * 0.85, y + (i % 2) * r * 0.45, Math.sin(a) * r * 0.85])) : []),
      ...(s >= 5 ? around(11, (a, i): Shape => ({ g: geo.dodeca(), c: bloom, tip: shade(bloom, 0.1), s: 0.075, p: at(a * 1.6, r * (1.05 + (i % 3) * 0.12), y + (i % 4) * r * 0.42), sway: 0.045 })) : []),
    ];
  },
  // Fountain of arching fronds
  fern: (s, leaf) => {
    const n = 5 + s * 2, len = 0.32 + s * 0.17;
    return around(n, (a, i) => {
      const reach = len * (i % 2 ? 1 : 0.72), rise = len * (i % 2 ? 0.75 : 1.15);
      return Array.from({ length: 5 }, (_, j) => {
        const t = (j + 0.5) / 5;
        return leafOut(leaf, a + (i % 2) * 0.1, reach * t * 0.9, 0.08 + Math.sin(t * Math.PI * 0.62) * rise * 0.9, reach * 0.34, 0.085 * (1.25 - t * 0.7) * (1 + s * 0.1), 0.35 + t * 1.6, 0.12);
      });
    });
  },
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
  // Leaning trunk under wide, flat clouds of blossom
  cherry: (s, leaf, bloom) => {
    const h = H[s], w = 0.05 + s * 0.022, c = s >= 5 ? bloom : s >= 4 ? blend(leaf, bloom, 0.35) : leaf;
    const spots: [number, number, number, number][] = [[0.12, 1, 0, 0.5], [-0.42, 0.84, 0.12, 0.38], [0.52, 0.86, -0.14, 0.36], [0.02, 0.82, -0.44, 0.34], [0.12, 0.8, 0.46, 0.33]];
    const n = [0, 0, 1, 3, 4, 5][s], k = 0.35 + s * 0.13;
    return [
      { g: geo.taper(7), c: "#4f3426", tip: "#7d5642", s: [w * 1.15, h * 0.42, w * 1.15], p: [-0.03, h * 0.2, 0], r: [0, 0, -0.12], rough: 0.08 },
      { g: geo.taper(6), c: "#6a4635", tip: "#7d5642", s: [w * 0.8, h * 0.42, w * 0.8], p: [0.05, h * 0.56, 0], r: [0, 0, -0.08] },
      ...(s >= 3 ? [[0.32, -0.75], [-0.24, 0.8]].map(([x, r]): Shape => ({ g: geo.taper(5), c: "#6a4635", s: [w * 0.45, h * 0.34, w * 0.45], p: [x * k, h * 0.62, 0], r: [0, 0, r] })) : []),
      ...spots.slice(0, n).map(([x, y, z, r]): Shape => ({ g: geo.ico1(), c: shade(c, -0.07), tip: shade(c, 0.08), s: [r * k * 1.35, r * k * 0.85, r * k * 1.35], p: [x * k, h * y * 0.92, z * k], rough: 0.13, sway: 0.045 })),
      ...(s >= 5 ? around(12, (a, i): Shape => ({ g: geo.octa(), c: bloom, s: [0.05, 0.008, 0.035], p: at(a * 1.7, 0.5 + (i % 4) * 0.12, 0.12 - (i % 4) * 0.02) })) : []),
    ];
  },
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

/** Pine for the focus grove; `color` follows the season. */
export const pineModel = (color: string, snow: number) =>
  model(`pine|${color}`, () => [
    { g: geo.taper(6), c: "#5a3a22", tip: "#7a5230", s: [0.08, 0.7, 0.08], p: [0, 0.35, 0] },
    ...([[0.56, 0.46, 0.55], [0.86, 0.38, 0.5], [1.14, 0.29, 0.44], [1.4, 0.18, 0.36]] as const).map(([y, r, h], i): Shape => ({ g: geo.cone(8), c: shade(color, -0.06), tip: shade(color, 0.06 + i * 0.015), s: [r, h, r], p: [0, y, 0], r: [0, i * 0.4, 0], rough: 0.07, sway: 0.03 })),
  ], snow);
