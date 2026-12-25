import * as THREE from "three";

/**
 * Procedural noise, baked once into small repeating textures. Looking a value
 * up costs far less than computing it for every pixel of every frame.
 */

const hash3 = (x: number, y: number, z: number) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};
const fade = (t: number) => t * t * (3 - 2 * t);
const mod = (a: number, n: number) => ((a % n) + n) % n;

/** Value noise that repeats every `period` cells. */
function tileNoise(x: number, y: number, z: number, period: number): number {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const u = fade(x - xi), v = fade(y - yi), w = fade(z - zi);
  const at = (i: number, j: number, k: number) => hash3(mod(xi + i, period), mod(yi + j, period), mod(zi + k, period));
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  return mix(mix(mix(at(0, 0, 0), at(1, 0, 0), u), mix(at(0, 1, 0), at(1, 1, 0), u), v), mix(mix(at(0, 0, 1), at(1, 0, 1), u), mix(at(0, 1, 1), at(1, 1, 1), u), v), w);
}

/** Several octaves of repeating noise, 0-1. `p` runs from 0 to 1 across one tile. */
export function tileFbm(px: number, py: number, pz: number, cells: number, octaves: number): number {
  let sum = 0, amp = 0.5, total = 0;
  for (let o = 0; o < octaves; o++) {
    const n = cells << o;
    sum += tileNoise(px * n, py * n, pz * n + o * 7, n) * amp;
    total += amp;
    amp *= 0.5;
  }
  return sum / total;
}

const once = <T>(make: () => T) => {
  let v: T | undefined;
  return () => (v ??= make());
};

/** Surface detail: R,G = slope for normal mapping, B = height (bumps, roughness), A = broad patches. */
export const detailTexture = once(() => {
  const n = 256, height = new Float32Array(n * n), data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) height[y * n + x] = tileFbm(x / n, y / n, 0, 8, 4);
  const h = (x: number, y: number) => height[mod(y, n) * n + mod(x, n)];
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const i = (y * n + x) * 4;
      data[i] = THREE.MathUtils.clamp(128 + (h(x - 1, y) - h(x + 1, y)) * 900, 0, 255);
      data[i + 1] = THREE.MathUtils.clamp(128 + (h(x, y - 1) - h(x, y + 1)) * 900, 0, 255);
      data[i + 2] = THREE.MathUtils.clamp((h(x, y) - 0.5) * 420 + 128, 0, 255);
      data[i + 3] = THREE.MathUtils.clamp((tileFbm(x / n, y / n, 0.5, 4, 3) - 0.5) * 420 + 128, 0, 255);
    }
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
});

/** Turbulence: folded noise with sharp creases. R: billows, G: ridges (cracks, veins), B: fine billows. */
export const turbulenceTexture = once(() => {
  const n = 128, data = new Uint8Array(n * n * 4);
  const fold = (x: number, y: number, cells: number, z: number) => {
    let sum = 0, amp = 0.5, total = 0;
    for (let o = 0; o < 4; o++) {
      const c = cells << o;
      sum += Math.abs(tileNoise(x * c, y * c, z * c + o * 5, c) * 2 - 1) * amp;
      total += amp;
      amp *= 0.55;
    }
    return sum / total;
  };
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const u = x / n, v = y / n, a = fold(u, v, 4, 0.1), ridge = 1 - fold(u, v, 3, 0.6);
      data.set([Math.min(255, a * 440), Math.min(255, ridge ** 3 * 330), Math.min(255, fold(u, v, 8, 0.3) * 440), 255], (y * n + x) * 4);
    }
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
});

/** A small block of 3D noise for the raymarched clouds. */
export const cloudTexture = once(() => {
  const n = 32, data = new Uint8Array(n * n * n);
  for (let z = 0; z < n; z++) for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) data[(z * n + y) * n + x] = THREE.MathUtils.clamp((tileFbm(x / n, y / n, z / n, 4, 3) - 0.5) * 380 + 128, 0, 255);
  const t = new THREE.Data3DTexture(data, n, n, n);
  t.format = THREE.RedFormat;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
});
