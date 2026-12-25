"use client";

import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import type { BuildKind } from "@/lib/island-build";
import { BUILD_PARTS, PartBatch } from "./parts";

export interface IslandBuild {
  kind: BuildKind;
  fraction: number;
}

/** Where each project stands: angle around the island, distance (radius × k), height. */
const SITE: Record<BuildKind, { angle: number; k: number; y: number; bob: number }> = {
  bridge: { angle: -0.75, k: 0.93, y: 0, bob: 0 },
  boat: { angle: 1.15, k: 1.3, y: 0.05, bob: 0.06 },
  balloon: { angle: 2.1, k: 1.4, y: 3.2, bob: 0.25 },
  tower: { angle: -2.45, k: 1.35, y: 0, bob: 0 },
};

/** Projects built with partners, standing around the shore for good once finished. */
export function SharedBuilds({ builds, radius, reducedMotion }: { builds: IslandBuild[]; radius: number; reducedMotion: boolean }) {
  return builds.map((b) => <Build key={b.kind} {...b} radius={radius} reducedMotion={reducedMotion} />);
}

function Build({ kind, fraction, radius, reducedMotion }: IslandBuild & { radius: number; reducedMotion: boolean }) {
  const root = useRef<THREE.Group>(null);
  const site = SITE[kind];
  const shown = Math.max(1, Math.round(BUILD_PARTS[kind].length * fraction));
  const placements = useMemo(() => [{ parts: BUILD_PARTS[kind].slice(0, shown), x: 0, y: 0, z: 0, rot: 0 }], [kind, shown]);
  useFrame(({ clock }) => {
    if (root.current && site.bob && !reducedMotion) root.current.position.y = site.y + Math.sin(clock.elapsedTime * 0.8) * site.bob;
  });
  const d = radius * site.k;
  return (
    <group ref={root} position={[Math.cos(site.angle) * d, site.y, Math.sin(site.angle) * d]} rotation-y={-site.angle}>
      <PartBatch placements={placements} />
    </group>
  );
}
