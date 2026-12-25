import * as THREE from "three";
import { tileFbm } from "../engine/textures";

/** Fractal plants, drawn once into small alpha masks. Everything outside the drawing is cut away. */

const N = 128;

function toTexture(ink: Float32Array, tone: (x: number, y: number) => number) {
  const data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const i = y * N + x, g = 255 * Math.min(1, tone(x / N, y / N) * (0.88 + tileFbm(x / N, y / N, 0.2, 8, 2) * 0.24));
      data.set([g, g, g, Math.min(255, ink[i] * 255)], i * 4);
    }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 2;
  t.needsUpdate = true;
  return t;
}
const dab = (ink: Float32Array, x: number, y: number, r: number) => {
  const cx = x * N, cy = y * N, R = r * N;
  for (let j = Math.max(0, Math.floor(cy - R - 1)); j <= Math.min(N - 1, cy + R + 1); j++)
    for (let i = Math.max(0, Math.floor(cx - R - 1)); i <= Math.min(N - 1, cx + R + 1); i++) ink[j * N + i] = Math.max(ink[j * N + i], Math.min(1, R + 0.7 - Math.hypot(i + 0.5 - cx, j + 0.5 - cy)));
};
const line = (ink: Float32Array, x0: number, y0: number, x1: number, y1: number, r0: number, r1: number) => {
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * N * 1.5) + 1;
  for (let i = 0; i <= n; i++) dab(ink, x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, r0 + ((r1 - r0) * i) / n);
};
const once = <T>(make: () => T) => {
  let v: T | undefined;
  return () => (v ??= make());
};

/** Barnsley's fern: four small rules, repeated, become a whole frond. */
export const fernMask = once(() => {
  const ink = new Float32Array(N * N);
  let x = 0, y = 0, s = 11;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 26000; i++) {
    const r = rnd();
    const [a, b, c, d, f] = r < 0.01 ? [0, 0, 0, 0.16, 0] : r < 0.86 ? [0.85, 0.03, -0.03, 0.85, 1.6] : r < 0.93 ? [0.2, -0.26, 0.23, 0.22, 1.6] : [-0.15, 0.28, 0.26, 0.24, 0.44];
    [x, y] = [a * x + b * y, c * x + d * y + f];
    if (i > 20) dab(ink, 0.5 + x * 0.1, 0.01 + y * 0.097, 0.0065);
  }
  line(ink, 0.5, 0, 0.5, 0.75, 0.012, 0.005);
  return toTexture(ink, (u) => 0.95 - Math.max(0, 0.03 - Math.abs(u - 0.5)) * 6);
});

/** A conifer branch: needles on twigs on a stem, each level shaped like the one above. */
export const needleMask = once(() => {
  const ink = new Float32Array(N * N);
  const grow = (x: number, y: number, a: number, len: number, level: number) => {
    const ex = x + Math.cos(a) * len, ey = y + Math.sin(a) * len;
    line(ink, x, y, ex, ey, level ? 0.004 + level * 0.004 : 0.007, 0.0035);
    if (!level) return;
    const n = level === 2 ? 9 : 8;
    for (let i = 1; i <= n; i++) {
      const t = i / (n + 0.4), l = len * (level === 2 ? 0.52 : 0.34) * (1.08 - t * 0.8);
      for (const side of [-1, 1]) grow(x + (ex - x) * t, y + (ey - y) * t, a + side * (level === 2 ? 0.8 : 0.62), l, level - 1);
    }
  };
  grow(0.5, 0.01, Math.PI / 2, 0.95, 2);
  return toTexture(ink, (_, v) => 0.72 + v * 0.3);
});

/** A wild plant from an L-system: F -> F[+F]F[-F]F, with leaves and buds at the ends. */
export const weedMask = once(() => {
  const ink = new Float32Array(N * N);
  let rule = "X";
  for (let i = 0; i < 4; i++) rule = rule.replace(/X|F/g, (c) => (c === "X" ? "F[+X]F[-X]+X" : "FF"));
  const stack: [number, number, number, number][] = [];
  const points: [number, number, number, number, number][] = [];
  let x = 0, y = 0, a = Math.PI / 2, depth = 0, k = 0, minX = 0, maxX = 0, maxY = 1;
  const tips: [number, number][] = [];
  for (const c of rule) {
    k++;
    if (c === "F") {
      const nx = x + Math.cos(a), ny = y + Math.sin(a);
      points.push([x, y, nx, ny, depth]);
      [x, y] = [nx, ny];
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    } else if (c === "+") a += 0.42 + (k % 5) * 0.03;
    else if (c === "-") a -= 0.4 + (k % 7) * 0.025;
    else if (c === "[") stack.push([x, y, a, depth++]);
    else if (c === "]") {
      tips.push([x, y]);
      [x, y, a, depth] = stack.pop()!;
    }
  }
  const size = Math.max(maxX - minX, maxY) * 1.08, X = (v: number) => 0.5 + (v - (minX + maxX) / 2) / size, Y = (v: number) => 0.01 + v / size;
  for (const [x0, y0, x1, y1, d] of points) line(ink, X(x0), Y(y0), X(x1), Y(y1), 0.009 / (1 + d * 0.35), 0.007 / (1 + d * 0.35));
  for (const [tx, ty] of tips) {
    dab(ink, X(tx), Y(ty), 0.02);
    dab(ink, X(tx) + 0.014, Y(ty) - 0.018, 0.015);
  }
  return toTexture(ink, (_, v) => 0.7 + v * 0.35);
});
