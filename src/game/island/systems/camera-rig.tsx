"use client";

import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { islandHeight } from "@/lib/island";
import { clampDelta } from "../engine/loop";
import { useGame, type CameraMode } from "../store";

const INTRO_SEC = 2.8;
const FAR = 40;
/** Tall phone screens see less to the sides, so overview starts further out. */
const distanceFor = (mode: CameraMode, focused: boolean, aspect: number) => {
  const wide = aspect < 1 ? 37 : 25;
  return mode === "explore" ? 9 : focused && mode === "overview" ? wide * 0.62 : wide;
};
const ease = (t: number) => 1 - Math.pow(1 - t, 4);

/** Spring that never overshoots: starts and stops gently at any frame rate. */
function smoothTo(v: THREE.Vector3, goal: THREE.Vector3, vel: THREE.Vector3, time: number, dt: number) {
  const w = 2 / time, x = w * dt, e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
  for (const k of ["x", "y", "z"] as const) {
    const d = v[k] - goal[k], t = (vel[k] + w * d) * dt;
    vel[k] = (vel[k] - w * t) * e;
    v[k] = goal[k] + (d + t) * e;
  }
}

/**
 * One orbit camera. It flies in when the island opens, circles in overview,
 * glides closer to a chosen plant, and follows the player while walking. Any
 * touch hands control straight back to you.
 */
export function CameraRig({ radius, focus, reducedMotion }: { radius: number; focus: [number, number, number] | null; reducedMotion: boolean }) {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const controls = useRef<React.ComponentRef<typeof OrbitControls>>(null);
  const mode = useGame((s) => s.mode);
  const intro = useRef(reducedMotion ? 1 : 0);
  const zooming = useRef(true);
  const v = useMemo(() => ({ goal: new THREE.Vector3(), before: new THREE.Vector3(), offset: new THREE.Vector3(), vel: new THREE.Vector3(), zoom: new THREE.Vector3(), len: new THREE.Vector3(), want: new THREE.Vector3() }), []);
  const focused = !!focus;

  useEffect(() => {
    zooming.current = true;
    v.zoom.set(0, 0, 0);
  }, [mode, focused, v]);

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
    smoothTo(c.target, v.goal, v.vel, reducedMotion ? 0.05 : mode === "explore" ? 0.16 : 0.55, dt);
    // While following, the camera travels with the target instead of just turning
    if (mode === "explore") camera.position.add(v.offset.copy(c.target).sub(v.before));

    const goal = distanceFor(mode, focused, size.width / size.height);
    if (intro.current < 1 && mode === "overview") {
      // Sweep down and in from high above the sea
      intro.current = Math.min(1, intro.current + dt / INTRO_SEC);
      const k = ease(intro.current), a = (1 - k) * -1.1, lift = THREE.MathUtils.lerp(0.95, 0.56, k), d = goal * THREE.MathUtils.lerp(1.9, 1, k);
      c.maxDistance = FAR * 2;
      camera.position.set(c.target.x + Math.sin(a) * Math.cos(lift) * d, c.target.y + Math.sin(lift) * d, c.target.z + Math.cos(a) * Math.cos(lift) * d);
      if (intro.current === 1) zooming.current = false;
    } else {
      c.maxDistance = FAR;
      if (zooming.current) {
        v.offset.copy(camera.position).sub(c.target);
        v.len.set(v.offset.length(), 0, 0);
        smoothTo(v.len, v.want.set(goal, 0, 0), v.zoom, reducedMotion ? 0.05 : 0.5, dt);
        camera.position.copy(c.target).add(v.offset.setLength(v.len.x));
        if (Math.abs(v.len.x - goal) < 0.05) zooming.current = false;
      }
    }
  }, -1); // before OrbitControls' own update

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enablePan={false}
      enableDamping
      dampingFactor={0.07}
      minDistance={4}
      maxDistance={FAR}
      minPolarAngle={0.35}
      maxPolarAngle={Math.PI * 0.44}
      autoRotate={mode === "overview" && !focus && !reducedMotion}
      autoRotateSpeed={0.35}
      onStart={() => {
        intro.current = 1;
        zooming.current = false;
      }}
    />
  );
}
