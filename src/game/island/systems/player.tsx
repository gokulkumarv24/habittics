"use client";

import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { islandHeight } from "@/lib/island";
import { accumulate, FIXED_STEP } from "../engine/loop";
import { BlobShadow, CreatureBody } from "../entities/creature";
import { useGame } from "../store";
import { soundscape } from "./soundscape";
import { nearest, resolveCollisions, type Circle, type SpatialGrid } from "./colliders";

const SPEED = 3.6;
const PLAYER_RADIUS = 0.3;
const REACH = 0.9;
const SHORE = 0.08; // lowest ground the player may stand on

/**
 * The player: camera-relative input → fixed 60 Hz simulation (move, collide,
 * stay ashore) → interpolated rendering.
 */
export function Player({ color, stage, radius, grid, interactables, reducedMotion, onInteract }: { color: string; stage: number; radius: number; grid: SpatialGrid; interactables: Circle[]; reducedMotion: boolean; onInteract: (id: string) => void }) {
  const camera = useThree((s) => s.camera);
  const root = useRef<THREE.Group>(null);
  const body = useRef<THREE.Group>(null);
  const start = useGame.getState().live.player;
  const sim = useRef({ x: start.x, z: start.z, px: start.x, pz: start.z, acc: 0, yaw: start.yaw, walk: 0 });
  const forward = useMemo(() => new THREE.Vector3(), []);

  useFrame((_, dt) => {
    const { live, setNearby } = useGame.getState();
    const s = sim.current;

    // Input is relative to where the camera looks
    camera.getWorldDirection(forward);
    forward.y = 0;
    forward.normalize();
    const vx = forward.x * -live.move.z - forward.z * live.move.x;
    const vz = forward.z * -live.move.z + forward.x * live.move.x;
    const moving = Math.hypot(vx, vz) > 0.08;

    const step = accumulate(s.acc, dt);
    s.acc = step.accumulator;
    for (let i = 0; i < step.steps; i++) {
      s.px = s.x;
      s.pz = s.z;
      const dx = vx * SPEED * FIXED_STEP, dz = vz * SPEED * FIXED_STEP;
      // Test each axis on its own, so the player slides along the shore
      if (islandHeight(s.x + dx, s.z, radius) > SHORE) s.x += dx;
      if (islandHeight(s.x, s.z + dz, radius) > SHORE) s.z += dz;
      const [cx, cz] = resolveCollisions(s.x, s.z, PLAYER_RADIUS, grid);
      if (islandHeight(cx, cz, radius) > SHORE) {
        s.x = cx;
        s.z = cz;
      } else {
        s.x = s.px;
        s.z = s.pz;
      }
      if (moving) {
        const stride = Math.floor((s.walk * 11) / Math.PI);
        s.walk += FIXED_STEP;
        if (Math.floor((s.walk * 11) / Math.PI) !== stride) {
          soundscape.step(); // each landing
          live.footprints.push({ x: s.x, z: s.z, yaw: s.yaw, side: stride % 2 ? 1 : -1, t0: performance.now() });
        }
      }
    }

    const x = THREE.MathUtils.lerp(s.px, s.x, step.alpha);
    const z = THREE.MathUtils.lerp(s.pz, s.z, step.alpha);
    if (moving) {
      const diff = Math.atan2(Math.sin(Math.atan2(vx, vz) - s.yaw), Math.cos(Math.atan2(vx, vz) - s.yaw));
      s.yaw += diff * Math.min(1, dt * 12);
    }
    if (root.current) {
      root.current.position.set(x, Math.max(0.05, islandHeight(x, z, radius)), z);
      root.current.rotation.y = s.yaw;
    }
    if (body.current) {
      const hop = moving && !reducedMotion ? Math.abs(Math.sin(s.walk * 11)) : 0;
      const k = moving && !reducedMotion ? (hop - 0.5) * 0.12 : 0; // squash and stretch
      body.current.position.y = hop * 0.16;
      body.current.rotation.z = moving && !reducedMotion ? Math.sin(s.walk * 11) * 0.09 : 0;
      body.current.scale.set(0.5 * (1 - k / 2), 0.5 * (1 + k), 0.5 * (1 - k / 2));
    }
    live.player.x = x;
    live.player.z = z;
    live.player.yaw = s.yaw;

    const near = nearest(x, z, REACH, interactables);
    setNearby(near?.id ?? null);
    if (live.interactRequested) {
      live.interactRequested = false;
      if (near) onInteract(near.id);
    }
  });

  return (
    <group ref={root}>
      <BlobShadow size={0.42} />
      <group ref={body} scale={0.5}>
        <CreatureBody color={color} stage={Math.max(1, stage)} />
      </group>
    </group>
  );
}
