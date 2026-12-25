"use client";

import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { islandHeight } from "@/lib/island";
import { clampDelta } from "../engine/loop";
import { useGame, type CameraMode } from "../store";

/** Tall phone screens see less to the sides, so overview starts further out. */
const distanceFor = (mode: CameraMode, aspect: number) => (mode === "explore" ? 9 : aspect < 1 ? 37 : 25);

/**
 * One orbit camera, two behaviours. Overview circles the island and glides to a
 * selected plant; explore follows the player while you can still look around.
 */
export function CameraRig({ radius, focus, reducedMotion }: { radius: number; focus: [number, number, number] | null; reducedMotion: boolean }) {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const controls = useRef<React.ComponentRef<typeof OrbitControls>>(null);
  const mode = useGame((s) => s.mode);
  const zoomUntil = useRef(0);
  const v = useMemo(() => ({ goal: new THREE.Vector3(), before: new THREE.Vector3(), offset: new THREE.Vector3() }), []);

  useEffect(() => {
    zoomUntil.current = performance.now() + 1400;
  }, [mode]);

  useFrame((_, rawDt) => {
    const c = controls.current;
    if (!c) return;
    const dt = clampDelta(rawDt);
    if (mode === "explore") {
      const { x, z } = useGame.getState().live.player;
      v.goal.set(x, Math.max(0.05, islandHeight(x, z, radius)) + 0.5, z);
    } else if (focus) v.goal.set(focus[0], focus[1] + 0.8, focus[2]);
    else v.goal.set(0, 0.8, 0);

    v.before.copy(c.target);
    c.target.lerp(v.goal, 1 - Math.exp(-dt * (mode === "explore" ? 9 : 2.5)));
    // While following, the camera travels with the target instead of just turning
    if (mode === "explore") camera.position.add(v.offset.copy(c.target).sub(v.before));
    if (performance.now() < zoomUntil.current) {
      v.offset.copy(camera.position).sub(c.target);
      v.offset.setLength(THREE.MathUtils.lerp(v.offset.length(), distanceFor(mode, size.width / size.height), 1 - Math.exp(-dt * 4)));
      camera.position.copy(c.target).add(v.offset);
    }
  }, -1); // before OrbitControls' own update

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enablePan={false}
      enableDamping
      minDistance={4}
      maxDistance={40}
      minPolarAngle={0.35}
      maxPolarAngle={Math.PI * 0.44}
      autoRotate={mode === "overview" && !focus && !reducedMotion}
      autoRotateSpeed={0.35}
    />
  );
}
