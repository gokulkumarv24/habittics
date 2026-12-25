import * as THREE from "three";
import { dress } from "./surface";

/**
 * Asset manager for procedural assets. Every plant, crystal and prop reuses the
 * same unit-sized geometries (scaled per instance) and one material per colour,
 * instead of allocating new GPU buffers per object. Less memory, fewer shader
 * programs, no garbage-collection spikes when the scene re-renders.
 */
const geometries = new Map<string, THREE.BufferGeometry>();
const materials = new Map<string, THREE.Material>();

export function cached<T extends THREE.BufferGeometry>(key: string, make: () => T): T {
  let g = geometries.get(key) as T | undefined;
  if (!g) {
    g = make();
    geometries.set(key, g);
  }
  return g;
}

export const geo = {
  /** unit cylinder: radius 1, height 1 (scale to size) */
  cylinder: (sides = 6) => cached(`cyl${sides}`, () => new THREE.CylinderGeometry(1, 1, 1, sides)),
  taper: (sides = 6) => cached(`taper${sides}`, () => new THREE.CylinderGeometry(0.7, 1, 1, sides)),
  cone: (sides = 6) => cached(`cone${sides}`, () => new THREE.ConeGeometry(1, 1, sides)),
  ico: () => cached("ico", () => new THREE.IcosahedronGeometry(1, 0)),
  ico1: () => cached("ico1", () => new THREE.IcosahedronGeometry(1, 1)),
  dodeca: () => cached("dodeca", () => new THREE.DodecahedronGeometry(1, 0)),
  octa: () => cached("octa", () => new THREE.OctahedronGeometry(1, 0)),
  sphere: () => cached("sphere", () => new THREE.SphereGeometry(1, 14, 12)),
  box: () => cached("box", () => new THREE.BoxGeometry(1, 1, 1)),
  capsule: () => cached("capsule", () => new THREE.CapsuleGeometry(1, 1, 4, 8)),
  ring: () => cached("ring", () => new THREE.RingGeometry(0.62, 0.74, 32).rotateX(-Math.PI / 2)),
  disc: () => cached("disc", () => new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2)),
};

export interface MatOpts {
  emissive?: string;
  emissiveIntensity?: number;
  flat?: boolean;
  metalness?: number;
  roughness?: number;
  opacity?: number;
  basic?: boolean;
  /** Worn edges for unit boxes and cylinders */
  wear?: "box" | "round";
}

/** One material per (colour, options) — shared across every mesh that needs it. */
export function mat(color: string, o: MatOpts = {}): THREE.Material {
  const key = `${color}|${JSON.stringify(o)}`;
  let m = materials.get(key);
  if (!m) {
    const transparent = o.opacity !== undefined && o.opacity < 1;
    m = o.basic
      ? new THREE.MeshBasicMaterial({ color, transparent, opacity: o.opacity ?? 1, depthWrite: !transparent })
      : new THREE.MeshStandardMaterial({
          color,
          flatShading: o.flat ?? true,
          emissive: o.emissive ?? "#000000",
          emissiveIntensity: o.emissiveIntensity ?? 0,
          metalness: o.metalness ?? 0,
          roughness: o.roughness ?? 0.85,
          transparent,
          opacity: o.opacity ?? 1,
        });
    if (!o.basic && !transparent) dress(m as THREE.MeshStandardMaterial, o.flat === false ? {} : { bump: 0.012, rough: 0.5, scale: 0.35, wear: o.wear });
    materials.set(key, m);
  }
  return m;
}
