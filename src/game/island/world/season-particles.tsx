"use client";

import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import type { Season } from "@/lib/season";
import { SEASON_LOOK } from "@/lib/season";
import { clampDelta } from "../engine/loop";

const TOP = 11;
const FALL: Record<Season, { count: number; speed: number; drift: number; size: number }> = {
  spring: { count: 160, speed: 0.7, drift: 0.7, size: 0.11 },
  summer: { count: 0, speed: 0, drift: 0, size: 0 },
  autumn: { count: 180, speed: 1, drift: 1, size: 0.15 },
  winter: { count: 520, speed: 1.3, drift: 0.35, size: 0.09 },
};

/** Falling petals, leaves or snow: one recycled point cloud. */
export function SeasonParticles({ season, heavy, reducedMotion }: { season: Season; heavy: boolean; reducedMotion: boolean }) {
  const points = useRef<THREE.Points>(null);
  const f = FALL[season];
  const colors = SEASON_LOOK[season].particle;
  const n = colors ? Math.round(f.count * (heavy ? 1.8 : 1)) : 0;
  const geometry = useMemo(() => {
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3);
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      pos.set([(Math.random() - 0.5) * 34, Math.random() * TOP, (Math.random() - 0.5) * 34], i * 3);
      c.set(colors![i % colors!.length]).toArray(col, i * 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    return g;
  }, [n, colors]);
  useFrame(({ clock }, raw) => {
    if (!points.current || reducedMotion) return;
    const dt = clampDelta(raw), t = clock.elapsedTime;
    const pos = points.current.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i) - dt * f.speed * (0.7 + (i % 5) * 0.15);
      pos.setY(i, y < 0 ? TOP : y);
      pos.setX(i, pos.getX(i) + Math.sin(t + i) * dt * f.drift);
    }
    pos.needsUpdate = true;
  });
  // Nothing to animate for people who prefer less motion
  if (!n || reducedMotion) return null;
  return (
    <points ref={points} geometry={geometry} frustumCulled={false}>
      <pointsMaterial vertexColors size={f.size} transparent opacity={0.9} depthWrite={false} />
    </points>
  );
}
