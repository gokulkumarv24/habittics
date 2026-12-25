import * as THREE from "three";
import { cached, geo } from "../engine/assets";
import { tileFbm } from "../engine/textures";
import type { Shape } from "../engine/merge";

export interface FractalTree {
  wood: Shape[];
  /** Twig ends, where leaves grow */
  tips: THREE.Vector3[];
}

/**
 * A tree grown by one rule applied to itself: every branch splits into shorter,
 * thinner ones, turned by the golden angle. Same numbers in, same tree out.
 */
export function growTree(o: { height: number; width: number; depth: number; spread: number; lean: number; bark: string; barkTip: string; seed: number }): FractalTree {
  const wood: Shape[] = [], tips: THREE.Vector3[] = [], up = new THREE.Vector3(0, 1, 0);
  let n = o.seed;
  const rnd = () => (n = (n * 16807) % 2147483647) / 2147483647;
  const bark = new THREE.Color(o.bark), tip = new THREE.Color(o.barkTip);
  const branch = (from: THREE.Vector3, dir: THREE.Vector3, len: number, width: number, depth: number, turn: number) => {
    const to = from.clone().addScaledVector(dir, len), age = depth / o.depth;
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(up, dir));
    const c = `#${tip.clone().lerp(bark, age).getHexString()}`;
    wood.push({ g: geo.taper(depth > 1 ? 6 : 4), c, tip: `#${tip.clone().lerp(bark, Math.max(0, age - 0.3)).getHexString()}`, s: [width, len * 1.06, width], p: from.clone().lerp(to, 0.5).toArray(), r: [e.x, e.y, e.z], rough: 0.04, sway: 0.02 });
    if (depth <= 1) tips.push(from.clone().lerp(to, 0.55));
    if (depth === 0) return void tips.push(to);
    const kids = depth === o.depth ? 4 : 2, side = new THREE.Vector3(1, 0, 0).cross(dir).normalize();
    if (side.lengthSq() < 0.01) side.set(0, 0, 1);
    for (let k = 0; k < kids; k++) {
      const d = dir.clone().applyAxisAngle(side, o.spread * (0.75 + rnd() * 0.5)).applyAxisAngle(dir, turn + (k / kids) * Math.PI * 2 + rnd() * 0.5);
      d.y += 0.12; // everything still reaches for the light
      branch(to, d.normalize(), len * (0.62 + rnd() * 0.16), width * 0.62, depth - 1, turn + 2.4);
    }
    // One leader keeps going up
    if (depth === o.depth) branch(to, dir.clone().lerp(up, 0.5).normalize(), len * 0.72, width * 0.68, depth - 1, turn + 1.2);
  };
  branch(new THREE.Vector3(), new THREE.Vector3(o.lean, 1, 0).normalize(), 1, 0.13, o.depth, rnd() * 6);
  // Built at any size, then fitted to the height this plant should have
  const top = Math.max(...tips.map((t) => t.y)), k = o.height / top, w = o.width / 0.13;
  for (const s of wood) {
    s.p = s.p!.map((v) => v * k) as [number, number, number];
    const [x, y, z] = s.s as [number, number, number];
    s.s = [x * w, y * k, z * w];
  }
  tips.forEach((t) => t.multiplyScalar(k));
  return { wood, tips };
}

/** Alpha mask: a sprig of leaves drawn by a formula. Everything outside is cut away. */
export function leafMask(): THREE.DataTexture {
  const n = 64, data = new Uint8Array(n * n * 4);
  const leaves = Array.from({ length: 9 }, (_, i) => {
    const a = i * 2.4, r = i === 0 ? 0 : 0.14 + (i % 3) * 0.09;
    return { x: 0.5 + Math.cos(a) * r, y: 0.5 + Math.sin(a) * r, a: a + 0.4, l: 0.19, w: 0.085 };
  });
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const u = (x + 0.5) / n, v = (y + 0.5) / n;
      let alpha = 0, tone = 0.9;
      leaves.forEach((l, i) => {
        const dx = u - l.x, dy = v - l.y, along = dx * Math.cos(l.a) + dy * Math.sin(l.a), across = -dx * Math.sin(l.a) + dy * Math.cos(l.a);
        const t = along / l.l, edge = l.w * Math.max(0, 1 - t * t) * (1 - t * 0.25); // pointed at both ends
        const inside = (edge - Math.abs(across)) * 40 + 0.5;
        if (inside > 0.5) tone = 0.86 + (i % 4) * 0.05 - (Math.abs(across) < 0.007 ? 0.16 : 0); // vein down the middle
        alpha = Math.max(alpha, Math.min(1, inside));
      });
      const g = 255 * Math.min(1, tone * (0.9 + tileFbm(u, v, 0, 8, 2) * 0.2));
      data.set([g, g, g, alpha * 255], (y * n + x) * 4);
    }
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

/** Crossed leaf cards around every twig, lit as one round crown. */
export const leafCards = (key: string, make: () => { tips: THREE.Vector3[]; size: number; perTip: number; low: string; high: string; accent?: string; snow: number }) =>
  cached(`leaves|${key}`, () => {
    const o = make(), pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], sway: number[] = [], index: number[] = [];
    const mid = o.tips.reduce((s, t) => s.add(t), new THREE.Vector3()).divideScalar(o.tips.length || 1);
    const bottom = Math.min(...o.tips.map((t) => t.y)), range = Math.max(0.01, Math.max(...o.tips.map((t) => t.y)) - bottom);
    const low = new THREE.Color(o.low), high = new THREE.Color(o.high), white = new THREE.Color("#f8fbff"), accent = o.accent ? new THREE.Color(o.accent) : null, c = new THREE.Color();
    const q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), n = new THREE.Vector3();
    let seed = 7;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const t of o.tips)
      for (let k = 0; k < o.perTip; k++) {
        const size = o.size * (0.75 + rnd() * 0.5), cx = t.x + (rnd() - 0.5) * o.size * 2.3, cy = t.y + (rnd() - 0.42) * o.size * 1.9, cz = t.z + (rnd() - 0.5) * o.size * 2.3;
        q.setFromEuler(e.set(rnd() * 3.1, rnd() * 6.3, rnd() * 6.3));
        const base = pos.length / 3, h = (cy - bottom) / range;
        c.copy(low).lerp(high, THREE.MathUtils.clamp(h * 0.8 + rnd() * 0.3, 0, 1));
        if (accent && rnd() < 0.3) c.lerp(accent, 0.85);
        if (o.snow) c.lerp(white, o.snow * THREE.MathUtils.smoothstep(h + rnd() * 0.3, 0.45, 0.9));
        for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          v.set(x * size, y * size, 0).applyQuaternion(q);
          pos.push(cx + v.x, cy + v.y, cz + v.z);
          n.set(cx + v.x * 0.5 - mid.x, (cy + v.y * 0.5 - mid.y) * 1.2 + 0.45, cz + v.z * 0.5 - mid.z).normalize();
          nor.push(n.x, n.y, n.z);
          uv.push((x + 1) / 2, (y + 1) / 2);
          col.push(c.r, c.g, c.b);
          sway.push(cy * 0.05 + (y + 1) * 0.012);
        }
        index.push(base, base + 1, base + 2, base, base + 2, base + 3);
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute("sway", new THREE.Float32BufferAttribute(sway, 1));
    g.setIndex(index);
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  });

export interface Strip {
  /** From root to tip */
  path: THREE.Vector3[];
  /** Half width at the root end of the picture */
  width: number;
  low: string;
  high: string;
}

/** Bent cards carrying a masked frond or branch: a few triangles look like hundreds of leaves. */
export const stripCards = (key: string, snow: number, make: () => Strip[]) =>
  cached(`strips|${key}|${snow}`, () => {
    const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], sway: number[] = [], index: number[] = [];
    const up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3(), side = new THREE.Vector3(), n = new THREE.Vector3(), a = new THREE.Color(), b = new THREE.Color(), c = new THREE.Color(), white = new THREE.Color("#f4f8ff");
    for (const s of make()) {
      const first = pos.length / 3, last = s.path.length - 1;
      a.set(s.low);
      b.set(s.high);
      s.path.forEach((p, i) => {
        dir.copy(s.path[Math.min(last, i + 1)]).sub(s.path[Math.max(0, i - 1)]).normalize();
        side.crossVectors(dir, up);
        if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
        side.normalize();
        n.crossVectors(side, dir).normalize().lerp(up, 0.35).normalize();
        if (n.y < 0) n.negate();
        const t = i / last;
        c.copy(a).lerp(b, t);
        if (snow) c.lerp(white, snow * (0.45 + 0.5 * t));
        for (const k of [-1, 1]) {
          pos.push(p.x + side.x * s.width * k, p.y + side.y * s.width * k - Math.abs(k) * 0.02 * s.width, p.z + side.z * s.width * k);
          nor.push(n.x, n.y, n.z);
          uv.push((k + 1) / 2, t * 0.985 + 0.005);
          col.push(c.r, c.g, c.b);
          sway.push(p.y * 0.03 + t * 0.05);
        }
        if (i < last) {
          const v = first + i * 2;
          index.push(v, v + 1, v + 3, v, v + 3, v + 2);
        }
      });
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute("sway", new THREE.Float32BufferAttribute(sway, 1));
    g.setIndex(index);
    g.computeBoundingBox();
    g.computeBoundingSphere();
    return g;
  });
