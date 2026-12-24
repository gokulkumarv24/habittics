"use client";

import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { useGame } from "../store";
import { geo, mat } from "../engine/assets";

const PER = 16;
const BURSTS = 12;
const LIFE = 1000;

/** Object pool: 192 droplets are allocated once and recycled for every splash. */
export function SplashPool({ reducedMotion }: { reducedMotion: boolean }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const o = useMemo(() => new THREE.Object3D(), []);
  useFrame(() => {
    const m = mesh.current;
    if (!m) return;
    const live = useGame.getState().live;
    const now = performance.now();
    if (live.splashes.length) live.splashes = live.splashes.filter((s) => now - s.t0 < LIFE);
    const bursts = reducedMotion ? [] : live.splashes.slice(-BURSTS);
    m.count = bursts.length * PER;
    m.visible = m.count > 0;
    bursts.forEach((s, b) => {
      const t = (now - s.t0) / LIFE;
      for (let i = 0; i < PER; i++) {
        const a = i * 2.4, up = 2.2 + (i % 4) * 0.5, out = 0.8 + (i % 3) * 0.35;
        o.position.set(s.x + Math.cos(a) * out * t, s.y + 0.6 + up * t - 4 * t * t, s.z + Math.sin(a) * out * t);
        o.scale.setScalar(0.075 * (1 - t));
        o.updateMatrix();
        m.setMatrixAt(b * PER + i, o.matrix);
      }
    });
    if (m.count) m.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh ref={mesh} args={[geo.ico(), mat("#7dd3fc", { emissive: "#38bdf8", emissiveIntensity: 0.6 }), PER * BURSTS]} frustumCulled={false} />;
}
