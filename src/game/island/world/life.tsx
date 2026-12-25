"use client";

import { useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { islandHeight } from "@/lib/island";
import { geo } from "../engine/assets";
import { model } from "../engine/merge";
import { solidMaterial } from "../engine/surface";
import { useGame } from "../store";

/** Fireflies at night: additive points drifting over the island. */
export function Fireflies({ radius, reducedMotion }: { radius: number; reducedMotion: boolean }) {
  const points = useRef<THREE.Points>(null);
  const seeds = useMemo(() => Array.from({ length: 60 }, (_, i) => ({ a: i * 2.4, r: 1 + (((i * 37) % 100) / 100) * radius * 0.8, h: 0.7 + (i % 5) * 0.35, s: 0.2 + (i % 7) * 0.05 })), [radius]);
  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(seeds.length * 3), 3));
    return g;
  }, [seeds]);
  useFrame(({ clock }) => {
    if (!points.current) return;
    const t = reducedMotion ? 0 : clock.elapsedTime;
    const pos = geometry.attributes.position as THREE.BufferAttribute;
    seeds.forEach((s, i) => {
      const a = s.a + t * s.s;
      pos.setXYZ(i, Math.cos(a) * s.r, s.h + Math.sin(t * 1.3 + i) * 0.25, Math.sin(a * 1.1) * s.r);
    });
    pos.needsUpdate = true;
    (points.current.material as THREE.PointsMaterial).opacity = 0.7 + Math.sin(t * 3) * 0.3;
  });
  return (
    <points ref={points} geometry={geometry} frustumCulled={false}>
      <pointsMaterial color="#fff0a0" size={0.14} transparent opacity={0.9} blending={THREE.AdditiveBlending} depthWrite={false} />
    </points>
  );
}

const WINGS = ["#f9a8d4", "#fde047", "#93c5fd", "#fdba74", "#c4b5fd"];
const wing = () => model("wing", () => [{ g: geo.octa(), c: "#ffffff", s: [0.5, 0.04, 0.42], p: [0.5, 0, 0.12] }, { g: geo.octa(), c: "#ffffff", s: [0.34, 0.04, 0.3], p: [0.36, 0, -0.3] }]);

/** Butterflies wandering from plant to plant on warm days. */
export function Butterflies({ spots, radius, count }: { spots: [number, number][]; radius: number; count: number }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const o = useMemo(() => ({ body: new THREE.Object3D(), wing: new THREE.Object3D(), m: new THREE.Matrix4(), c: new THREE.Color() }), []);
  const painted = useRef(false);
  useFrame(({ clock }) => {
    const m = mesh.current;
    if (!m) return;
    const t = clock.elapsedTime;
    for (let i = 0; i < count; i++) {
      const [hx, hz] = spots.length ? spots[(i * 3) % spots.length] : [0, 0];
      const at = (k: number) => [hx + Math.cos(k * 0.43 + i * 2) * (1 + (i % 3) * 0.6), hz + Math.sin(k * 0.61 + i) * 1.4] as const;
      const [x, z] = at(t), [nx, nz] = at(t + 0.1);
      o.body.position.set(x, Math.max(0.1, islandHeight(x, z, radius)) + 1.1 + Math.sin(t * 1.7 + i * 2) * 0.35 + Math.sin(t * 9 + i) * 0.03, z);
      o.body.rotation.y = Math.atan2(nx - x, nz - z);
      o.body.scale.setScalar(0.15);
      o.body.updateMatrix();
      const flap = Math.sin(t * 15 + i * 3) * 0.95;
      for (const side of [0, 1]) {
        o.wing.scale.x = side ? -1 : 1;
        o.wing.rotation.z = side ? -flap : flap;
        o.wing.updateMatrix();
        m.setMatrixAt(i * 2 + side, o.m.multiplyMatrices(o.body.matrix, o.wing.matrix));
        if (!painted.current) m.setColorAt(i * 2 + side, o.c.set(WINGS[i % WINGS.length]));
      }
    }
    if (!painted.current && m.instanceColor) m.instanceColor.needsUpdate = painted.current = true;
    m.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={mesh} args={[wing(), undefined, count * 2]} frustumCulled={false}>
      <meshStandardMaterial vertexColors side={THREE.DoubleSide} roughness={0.7} />
    </instancedMesh>
  );
}

const fish = () =>
  model("fish", () => [
    { g: geo.sphere(), c: "#f0f9ff", tip: "#fb923c", s: [0.14, 0.17, 0.38], smooth: true },
    { g: geo.cone(4), c: "#f97316", s: [0.05, 0.28, 0.2], p: [0, 0, -0.48], r: [Math.PI / 2, 0, 0] },
    { g: geo.cone(4), c: "#f97316", s: [0.03, 0.14, 0.12], p: [0, 0.2, -0.02] },
  ]);
const EVERY = 9, AIR = 1.15;

/** Now and then a fish leaps offshore and leaves a ring on the water. */
export function JumpingFish({ radius }: { radius: number }) {
  const body = useRef<THREE.Mesh>(null);
  const ring = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (!body.current || !ring.current) return;
    const n = Math.floor(clock.elapsedTime / EVERY), t = (clock.elapsedTime % EVERY) - 3;
    const a = n * 2.4 + 0.9, d = radius * 1.18, reach = 1.5;
    const k = t / AIR, up = k > 0 && k < 1;
    body.current.visible = up;
    if (up) {
      const along = (k - 0.5) * reach;
      body.current.position.set(Math.cos(a) * d - Math.sin(a) * along, 0.05 + Math.sin(k * Math.PI) * 1.1, Math.sin(a) * d + Math.cos(a) * along);
      body.current.rotation.set(-(0.5 - k) * 2.2, -a, 0, "YXZ");
    }
    // Ripple where it left the water, then where it landed
    const second = t > AIR, r = second ? (t - AIR) / 1.4 : t / 1.1;
    ring.current.visible = r > 0 && r < 1;
    if (ring.current.visible) {
      const along = (second ? 0.5 : -0.5) * reach;
      ring.current.position.set(Math.cos(a) * d - Math.sin(a) * along, 0.14, Math.sin(a) * d + Math.cos(a) * along);
      ring.current.scale.setScalar(0.3 + r * 1.3);
      (ring.current.material as THREE.MeshBasicMaterial).opacity = (1 - r) * 0.6;
    }
  });
  return (
    <>
      <mesh ref={body} geometry={fish()} material={solidMaterial()} visible={false} />
      <mesh ref={ring} geometry={geo.ring()} visible={false}>
        <meshBasicMaterial color="#ffffff" transparent depthWrite={false} />
      </mesh>
    </>
  );
}

const PRINTS = 48, PRINT_LIFE = 9000;

/** Footprints in snow and wet sand, from a recycled pool. */
export function Footprints({ radius, snow }: { radius: number; snow: boolean }) {
  const mesh = useRef<THREE.InstancedMesh>(null);
  const o = useMemo(() => new THREE.Object3D(), []);
  useFrame(() => {
    const m = mesh.current;
    if (!m) return;
    const now = performance.now(), live = useGame.getState().live;
    if (live.footprints.length) live.footprints = live.footprints.filter((f) => now - f.t0 < PRINT_LIFE).slice(-PRINTS);
    let n = 0;
    for (const f of live.footprints) {
      const y = islandHeight(f.x, f.z, radius);
      if (!snow && y > 0.32) continue;
      const age = (now - f.t0) / PRINT_LIFE;
      o.position.set(f.x + Math.cos(f.yaw) * 0.1 * f.side, Math.max(0.05, y) + 0.025, f.z - Math.sin(f.yaw) * 0.1 * f.side);
      o.rotation.y = f.yaw;
      o.scale.set(0.075, 1, 0.12).multiplyScalar(1 - age * age);
      o.updateMatrix();
      m.setMatrixAt(n++, o.matrix);
    }
    m.count = n;
    m.visible = n > 0;
    if (n) m.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={mesh} args={[geo.disc(), undefined, PRINTS]} frustumCulled={false}>
      <meshBasicMaterial color={snow ? "#8fa9c9" : "#a98d5b"} transparent opacity={0.55} depthWrite={false} />
    </instancedMesh>
  );
}
