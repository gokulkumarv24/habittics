"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { islandHeight } from "@/lib/island";
import { clampDelta } from "../engine/loop";
import { useGame, type CameraMode } from "../store";

const INTRO_SEC = 2.8;
const WIDE_PITCH = 0.25, CLOSE_PITCH = 0.3, WALK_PITCH = 0.3, BUILD_PITCH = 0.85, SKY_PITCH = -0.2;
const SKY_AIM = 13;
/** From afar the camera aims above the island, so the picture has room for the sky */
const scaleOf = (radius: number) => (radius + 7) / 20;
const aimHeight = (distance: number, wide: number, tall: boolean, radius: number) => 0.8 + (tall ? 5.2 : 4.6) * scaleOf(radius) * THREE.MathUtils.smoothstep(distance, wide * 0.4, wide);
const SWAY = 0.12;
/** Tall phone screens see less to the sides, so overview starts further out. */
const distanceFor = (mode: CameraMode, focused: boolean, aspect: number, radius: number) => {
  const wide = (aspect < 1 ? 47 : 34) * scaleOf(radius); // a small, new island is seen from closer by
  if (mode === "sky") return aspect < 1 ? 42 : 34;
  return mode === "explore" ? (aspect < 1 ? 8.5 : 9) : focused && mode === "overview" ? 12 : mode === "decorate" ? wide * 0.9 : wide;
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
 * touch hands control straight back to you: pinch or scroll zooms to that spot,
 * two fingers (or the right mouse button) move the view, a double tap flies there.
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
  const canvas = useThree((s) => s.gl.domElement);
  const tall = size.width < size.height;
  /** How far out you can zoom: the whole island small under the sky */
  const FAR = distanceFor("overview", false, size.width / size.height, radius) * 2;
  const home = aimHeight(1e3, 1, tall, radius);
  // A tall phone screen gets a wider lens, or the island wouldn't fit across it
  /** Where you moved the view to in overview, and how close; null = the usual distance */
  const look = useMemo(() => new THREE.Vector3(0, 4, 0), []);
  const near = useRef<number | null>(null);
  /** Height angle to settle on while gliding; close-ups look across, not down */
  const pitch = useRef<number | null>(null);
  /** Turning back to face south, where the Sun, Moon and planets pass */
  const homing = useRef(false), lastMode = useRef<CameraMode>(mode);
  const handsOn = useRef({ held: false, moved: 0, until: 0 });
  const [drifting, setDrifting] = useState(true);
  const rest = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(rest.current), []);

  useEffect(() => {
    zooming.current = true;
    near.current = null;
    pitch.current = focused && mode === "overview" ? CLOSE_PITCH : mode === "explore" ? WALK_PITCH : mode === "decorate" ? BUILD_PITCH : mode === "sky" ? SKY_PITCH : WIDE_PITCH;
    v.zoom.set(0, 0, 0);
    homing.current = mode === "sky" || (mode === "overview" && lastMode.current === "sky");
    lastMode.current = mode;
    if (mode !== "overview") look.set(0, home, 0);
  }, [mode, focused, v, look]);

  // A tap must not stop a glide; only a real drag, pinch or scroll takes over
  useEffect(() => {
    const take = (by: number) => {
      const h = handsOn.current, before = h.moved;
      h.moved += by;
      if (before > 6 || h.moved <= 6) return;
      zooming.current = false;
      near.current = null;
      homing.current = false;
      setDrifting(false);
    };
    const move = (e: PointerEvent) => handsOn.current.held && take(Math.hypot(e.movementX, e.movementY));
    const wheel = () => {
      handsOn.current.moved = 0;
      take(99);
      handsOn.current.until = performance.now() + 450;
    };
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("wheel", wheel, { capture: true, passive: true });
    return () => {
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("wheel", wheel, { capture: true });
    };
  }, [canvas]);

  useFrame(({ clock }, rawDt) => {
    const c = controls.current;
    if (!c || !useGame.getState().ready) return; // the flight in waits for the first picture
    const dt = clampDelta(rawDt);
    const lens = camera as THREE.PerspectiveCamera, fov = tall ? (mode === "sky" ? 72 : 58) : mode === "sky" ? 52 : 46;
    if (Math.abs(lens.fov - fov) > 0.02) {
      lens.fov += (fov - lens.fov) * (intro.current === 0 ? 1 : 1 - Math.exp(-dt * 4));
      lens.updateProjectionMatrix();
    }
    // Drift slowly from side to side, so sun, moon and planets stay in the picture
    c.autoRotateSpeed = Math.cos(clock.elapsedTime * SWAY) * 0.3;
    const { live } = useGame.getState();
    if (live.view) {
      const ask = live.view;
      live.view = null;
      intro.current = 1;
      zooming.current = true;
      v.zoom.set(0, 0, 0);
      const now = near.current ?? camera.position.distanceTo(c.target);
      if (ask.kind === "in") near.current = Math.max(c.minDistance, now * 0.7);
      else if (ask.kind === "out") near.current = Math.min(FAR, now / 0.7);
      else if (ask.kind === "fly") {
        near.current = 10.5;
        pitch.current = CLOSE_PITCH;
        look.set(ask.x, Math.max(0.05, islandHeight(ask.x, ask.z, radius)) + 0.6, ask.z);
      } else {
        near.current = null;
        pitch.current = WIDE_PITCH;
        homing.current = true;
        look.set(0, home, 0);
        setDrifting(true);
      }
      if (ask.kind !== "reset") setDrifting(false);
    }
    // While you hold the view, the camera's own aim is the truth
    const mine = mode !== "explore" && ((handsOn.current.held && handsOn.current.moved > 6) || performance.now() < handsOn.current.until);
    if (mine) {
      const far = Math.hypot(c.target.x, c.target.z), edge = radius * 0.95;
      if (far > edge) { // never lose the island
        c.target.x *= edge / far;
        c.target.z *= edge / far;
      }
      // Close up you look at the ground, from afar over the island
      const want = mode === "sky" ? SKY_AIM : mode === "decorate" ? 0.8 : aimHeight(camera.position.distanceTo(c.target), distanceFor("overview", false, size.width / size.height, radius), size.width < size.height, radius);
      c.target.y += (want - c.target.y) * (1 - Math.exp(-dt * 5));
      look.copy(c.target);
      v.vel.set(0, 0, 0);
      return;
    }
    if (mode === "explore") {
      const { x, z } = live.player;
      v.goal.set(x, Math.max(0.05, islandHeight(x, z, radius)) + 0.5, z);
    } else if (focus) v.goal.set(focus[0], focus[1] + 0.8, focus[2]);
    else {
      v.goal.copy(look);
      if (near.current === null && Math.hypot(look.x, look.z) < 0.5 && !handsOn.current.held && zooming.current) look.y = v.goal.y = mode === "sky" ? SKY_AIM : mode === "decorate" ? 0.8 : home;
    }

    v.before.copy(c.target);
    smoothTo(c.target, v.goal, v.vel, reducedMotion ? 0.05 : mode === "explore" ? 0.16 : 0.55, dt);
    // While following, the camera travels with the target instead of just turning
    if (mode === "explore") camera.position.add(v.offset.copy(c.target).sub(v.before));

    const goal = near.current ?? distanceFor(mode, focused, size.width / size.height, radius);
    if (intro.current < 1 && mode === "overview") {
      // Sweep down and in from high above the sea
      intro.current = Math.min(1, intro.current + dt / INTRO_SEC);
      const k = ease(intro.current), a = (1 - k) * -1.1, lift = THREE.MathUtils.lerp(0.8, WIDE_PITCH, k), d = goal * THREE.MathUtils.lerp(1.7, 1, k);
      c.maxDistance = FAR * 2;
      c.target.set(0, home, 0);
      look.copy(c.target);
      camera.position.set(c.target.x + Math.sin(a) * Math.cos(lift) * d, c.target.y + Math.sin(lift) * d, c.target.z + Math.cos(a) * Math.cos(lift) * d);
      if (intro.current === 1) zooming.current = false;
    } else {
      c.maxDistance = FAR;
      if (zooming.current) {
        v.offset.copy(camera.position).sub(c.target);
        v.len.set(v.offset.length(), 0, 0);
        smoothTo(v.len, v.want.set(goal, 0, 0), v.zoom, reducedMotion ? 0.05 : 0.5, dt);
        v.offset.setLength(v.len.x);
        let settled = true;
        if (pitch.current !== null) {
          const flat = Math.hypot(v.offset.x, v.offset.z) || 0.001, now = Math.atan2(v.offset.y, flat), next = now + (pitch.current - now) * (1 - Math.exp(-dt * 2.6));
          const k = (Math.cos(next) * v.len.x) / flat;
          v.offset.set(v.offset.x * k, Math.sin(next) * v.len.x, v.offset.z * k);
          settled = Math.abs(pitch.current - next) < 0.01;
        }
        if (homing.current) {
          const flat = Math.hypot(v.offset.x, v.offset.z), yaw = Math.atan2(v.offset.x, v.offset.z) * Math.exp(-dt * 2.6);
          v.offset.set(Math.sin(yaw) * flat, v.offset.y, Math.cos(yaw) * flat);
          homing.current = Math.abs(yaw) > 0.01;
          settled &&= !homing.current;
        }
        camera.position.copy(c.target).add(v.offset);
        if (settled && Math.abs(v.len.x - goal) < 0.05) zooming.current = false;
      }
    }
  }, -1); // before OrbitControls' own update

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      // One finger turns, two fingers zoom and move
      enablePan={mode !== "explore" && mode !== "sky"}
      screenSpacePanning={false}
      panSpeed={1.1}
      zoomToCursor={mode !== "explore" && mode !== "sky"}
      enableDamping
      dampingFactor={0.07}
      minDistance={5}
      maxDistance={FAR}
      minPolarAngle={0.35}
      maxPolarAngle={Math.PI * (mode === "sky" ? 0.572 : 0.492)} // low enough to look up at the stars
      autoRotate={drifting && mode === "overview" && !focus && !reducedMotion}
      onStart={() => {
        intro.current = 1;
        handsOn.current = { held: true, moved: 0, until: handsOn.current.until };
        clearTimeout(rest.current);
      }}
      onEnd={() => {
        const { moved } = handsOn.current;
        handsOn.current = { held: false, moved: 0, until: moved > 6 ? performance.now() + 450 : 0 }; // lets the glide after a swipe finish
        // Drift again after a while, but only if you're looking at the whole island
        rest.current = setTimeout(() => {
          if (Math.hypot(look.x, look.z) < 2 && camera.position.distanceTo(look) > 24) setDrifting(true);
        }, 15_000);
      }}
    />
  );
}
