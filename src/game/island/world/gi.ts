import * as THREE from "three";
import { uGi, uGiSize } from "../engine/surface";

/** Something that blocks sky and passes on its colour. */
export interface Bouncer {
  x: number;
  z: number;
  /** Footprint and height */
  r: number;
  h: number;
  color: string;
}

const N = 64;
let map: THREE.DataTexture | undefined;

/**
 * Global illumination, one bounce, baked on the CPU whenever the island changes.
 * RGB: colour reflected onto this spot by what stands around it (a red roof
 * warms the grass). A: how much open sky is left. Every surface reads it, so
 * things feel grounded and share their colours without any extra passes.
 */
export function bakeGi(items: Bouncer[], radius: number) {
  const size = radius * 2.3, data = new Uint8Array(N * N * 4), c = new THREE.Color();
  const list = items.map((b) => ({ ...b, rgb: c.set(b.color).toArray() as number[], reach: b.r + b.h * 1.4 + 0.4 }));
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const x = ((i + 0.5) / N - 0.5) * size, z = ((j + 0.5) / N - 0.5) * size;
      let sky = 1, r = 0, g = 0, b = 0;
      for (const o of list) {
        const d = Math.max(0, Math.hypot(x - o.x, z - o.z) - o.r * 0.6);
        if (d > o.reach * 2) continue;
        // Share of the view taken up by a wall of this height, seen from here
        const seen = (o.h / Math.sqrt(d * d + o.h * o.h)) * Math.min(1, o.r / (d + o.r)) * Math.max(0, 1 - d / (o.reach * 2));
        sky *= 1 - seen * 0.62;
        r += o.rgb[0] * seen;
        g += o.rgb[1] * seen;
        b += o.rgb[2] * seen;
      }
      data.set([Math.min(255, r * 255), Math.min(255, g * 255), Math.min(255, b * 255), sky * 255], (j * N + i) * 4);
    }
  map?.dispose();
  map = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  uGi.value = map;
  uGiSize.value = size;
}
