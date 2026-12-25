"use client";

import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { islandHeight, noise2 } from "@/lib/island";
import type { SeasonLook } from "@/lib/season";

/** 0-1: how worn the ground is here. Paths wind from the middle to every plant. */
export function pathAt(x: number, z: number, spots: [number, number][]): number {
  let best = 0;
  const wx = x + (noise2(x * 0.9, z * 0.9) - 0.5) * 0.9, wz = z + (noise2(x * 0.9 + 40, z * 0.9) - 0.5) * 0.9;
  for (const [sx, sz] of spots) {
    const len = sx * sx + sz * sz || 1;
    const t = Math.min(1, Math.max(0, (wx * sx + wz * sz) / len));
    const d = Math.hypot(wx - sx * t, wz - sz * t);
    best = Math.max(best, 1 - THREE.MathUtils.smoothstep(d, 0.12, 0.5));
  }
  return best;
}

export function Terrain({ radius, look, spots }: { radius: number; look: SeasonLook; spots: [number, number][] }) {
  const geometry = useMemo(() => {
    const size = radius * 2.6, seg = 100;
    const g = new THREE.PlaneGeometry(size, size, seg, seg);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const [sand, wet, floor, grass, lush, hill, path] = ["#f3dfae", "#cdb27c", "#7fae9f", look.grass, look.lush, look.hill, look.path].map((c) => new THREE.Color(c));
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const h = islandHeight(x, z, radius);
      const y = h > 0 ? h : Math.max(-2.5, h * 2.2);
      pos.setY(i, y);
      const patch = noise2(x * 0.55 + 9, z * 0.55 - 4); // broad meadow patches
      if (y < -0.04) c.copy(wet).lerp(floor, Math.min(1, -y / 0.9));
      else if (y < 0.18) c.copy(wet).lerp(sand, Math.min(1, (y + 0.04) / 0.1));
      else {
        const inland = Math.min(1, Math.max(0, (y - 0.2 - (patch - 0.5) * 0.12) / 0.22));
        c.copy(grass).lerp(lush, THREE.MathUtils.smoothstep(patch, 0.3, 0.75)).lerp(hill, THREE.MathUtils.smoothstep(y, 1.1, 1.7) * 0.6);
        c.lerp(path, pathAt(x, z, spots) * 0.75);
        c.lerpColors(sand, c, inland);
      }
      c.offsetHSL(0, 0, (noise2(x * 3.1, z * 3.1) - 0.5) * 0.035);
      c.toArray(colors, i * 3);
    }
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    g.computeVertexNormals();
    // The deep sea floor can't be seen: leave it out
    const index = g.index!, keep: number[] = [];
    for (let i = 0; i < index.count; i += 3) {
      const t = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
      if (t.some((v) => pos.getY(v) > -2.3)) keep.push(...t);
    }
    g.setIndex(keep);
    return g;
  }, [radius, look, spots]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  return (
    <mesh geometry={geometry} receiveShadow>
      <meshStandardMaterial vertexColors roughness={0.95} metalness={0} />
    </mesh>
  );
}
