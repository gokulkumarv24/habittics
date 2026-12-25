import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { cached } from "./assets";

export type V3 = [number, number, number];

/** One coloured piece of a model. */
export interface Shape {
  g: THREE.BufferGeometry;
  /** Colour at the bottom, and optionally at the top, of the piece */
  c: string;
  tip?: string;
  s: number | V3;
  p?: V3;
  r?: V3;
  /** Pushes corners around for an organic outline (0-0.3) */
  rough?: number;
  /** Rounded instead of faceted */
  smooth?: boolean;
  /** How much the wind moves it, per unit of height */
  sway?: number;
}

const bump = (x: number, y: number, z: number, salt: number) => {
  const s = Math.sin(x * 12.99 + y * 78.23 + z * 37.72 + salt) * 43758.5453;
  return s - Math.floor(s) - 0.5;
};

/**
 * Melts many pieces into one geometry with colours baked into the corners: a
 * detailed plant then costs a single draw call. `snow` (0-1) whitens whatever
 * faces the sky.
 */
export function mergeShapes(shapes: Shape[], snow = 0): THREE.BufferGeometry {
  const o = new THREE.Object3D();
  const a = new THREE.Color(), b = new THREE.Color(), out = new THREE.Color(), white = new THREE.Color("#f8fbff");
  const parts = shapes.map((shape, n) => {
    const g = shape.g.index ? shape.g.toNonIndexed() : shape.g.clone();
    for (const name of Object.keys(g.attributes)) if (name !== "position" && name !== "normal") g.deleteAttribute(name);
    const pos = g.attributes.position as THREE.BufferAttribute;
    if (shape.rough) {
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
        // The same corner always moves the same way, so faces stay joined
        const k = 1 + bump(Math.round(x * 50), Math.round(y * 50), Math.round(z * 50), n) * 2 * shape.rough;
        pos.setXYZ(i, x * k, y * k, z * k);
      }
    }
    g.computeBoundingBox();
    const { min, max } = g.boundingBox!;
    const lift = new Float32Array(pos.count);
    for (let i = 0; i < pos.count; i++) lift[i] = (pos.getY(i) - min.y) / (max.y - min.y || 1);

    o.position.set(...(shape.p ?? [0, 0, 0]));
    o.rotation.set(...(shape.r ?? [0, 0, 0]));
    if (typeof shape.s === "number") o.scale.setScalar(shape.s);
    else o.scale.set(...shape.s);
    o.updateMatrix();
    g.applyMatrix4(o.matrix);
    if (!shape.smooth) g.computeVertexNormals();

    const normal = g.attributes.normal as THREE.BufferAttribute;
    const color = new Float32Array(pos.count * 3), sway = new Float32Array(pos.count);
    a.set(shape.c);
    b.set(shape.tip ?? shape.c);
    for (let i = 0; i < pos.count; i++) {
      out.copy(a).lerp(b, lift[i]);
      if (!shape.smooth) out.offsetHSL(0, 0, bump(Math.floor(i / 3), n, 0, 1) * 0.045);
      if (snow) out.lerp(white, snow * THREE.MathUtils.smoothstep(normal.getY(i), 0.25, 0.8));
      out.toArray(color, i * 3);
      sway[i] = Math.max(0, pos.getY(i)) * (shape.sway ?? 0);
    }
    g.setAttribute("color", new THREE.BufferAttribute(color, 3));
    g.setAttribute("sway", new THREE.BufferAttribute(sway, 1));
    return g;
  });
  const merged = mergeGeometries(parts)!;
  parts.forEach((g) => g.dispose());
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/** Builds a model once per key and shares it from then on. */
export const model = (key: string, make: () => Shape[], snow = 0) => cached(`model|${key}|${snow}`, () => mergeShapes(make(), snow));
