"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { Stars } from "@react-three/drei";
import type { Mood } from "@/lib/island-mood";
import { geo } from "../engine/assets";
import { clampDelta } from "../engine/loop";
import { model } from "../engine/merge";

const vertex = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const fragment = /* glsl */ `
  uniform vec3 uTop, uHorizon, uSun, uSunDir;
  uniform float uDisc;
  varying vec3 vDir;
  void main() {
    vec3 d = normalize(vDir);
    vec3 col = mix(uHorizon, uTop, smoothstep(0.0, 0.55, d.y));
    float s = max(dot(d, normalize(uSunDir)), 0.0);
    col += uSun * (pow(s, 6.0) * 0.16 + pow(s, 60.0) * 0.35) + uSun * smoothstep(0.9985, 0.9992, s) * uDisc;
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** Gradient sky with a glowing sun (or moon), and stars at night. */
export function SkyDome({ mood, sun, night, still }: { mood: Mood; sun: [number, number, number]; night: boolean; still: boolean }) {
  const material = useRef<THREE.ShaderMaterial>(null);
  const uniforms = useMemo(() => ({ uTop: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uSun: { value: new THREE.Color() }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uDisc: { value: 1 } }), []);
  useLayoutEffect(() => {
    const u = material.current!.uniforms;
    u.uTop.value.set(mood.top);
    u.uHorizon.value.set(mood.horizon);
    u.uSun.value.set(mood.sun);
    u.uSunDir.value.set(...sun);
    u.uDisc.value = night ? 0.8 : 2;
  }, [mood, sun, night]);
  return (
    <>
      <mesh renderOrder={-1} frustumCulled={false}>
        <sphereGeometry args={[180, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.54]} />
        <shaderMaterial ref={material} uniforms={uniforms} vertexShader={vertex} fragmentShader={fragment} side={THREE.BackSide} depthWrite={false} />
      </mesh>
      {night && <Stars radius={90} depth={40} count={1600} factor={3} fade speed={still ? 0 : 0.6} />}
    </>
  );
}

const cloud = (dark: boolean) =>
  model(`cloud|${dark}`, () =>
    [[0, 0, 0, 1.2], [1.15, -0.2, 0.2, 0.85], [-1.15, -0.22, -0.1, 0.8], [0.45, 0.5, -0.2, 0.8], [-0.5, 0.35, 0.25, 0.7], [1.9, -0.4, 0, 0.45], [-1.85, -0.42, 0.1, 0.42]].map(([x, y, z, r]) => ({
      g: geo.ico1(), c: dark ? "#7f8c9b" : "#cfe0f5", tip: dark ? "#aeb8c4" : "#ffffff", s: [r, r * 0.72, r * 0.85] as [number, number, number], p: [x, y, z] as [number, number, number], rough: 0.05,
    }))
  );

type Weather = "sunny" | "partly" | "cloudy" | "rainy" | "fresh";

/** Drifting clouds; count and tone follow the week's consistency. One draw call. */
export function Clouds({ weather, reducedMotion }: { weather: Weather; reducedMotion: boolean }) {
  const count = weather === "sunny" ? 3 : weather === "partly" || weather === "fresh" ? 5 : weather === "cloudy" ? 8 : 10;
  const dark = weather === "rainy" || weather === "cloudy";
  const mesh = useRef<THREE.InstancedMesh>(null);
  const o = useMemo(() => new THREE.Object3D(), []);
  const t = useRef(0);
  useFrame((_, raw) => {
    if (!mesh.current) return;
    if (!reducedMotion) t.current += clampDelta(raw);
    for (let i = 0; i < count; i++) {
      const span = 64, x = ((((i * 37) % span) + t.current * (0.25 + (i % 3) * 0.12)) % span) - span / 2;
      // Behind and beside the island, where they don't cover the plants
      o.position.set(x, 9.5 + (i % 3) * 1.6, -14 - ((i * 53) % 20));
      o.scale.setScalar((1 + (i % 4) * 0.35) * Math.min(1, (span / 2 - Math.abs(x)) / 5)); // melt in and out at the ends
      o.updateMatrix();
      mesh.current.setMatrixAt(i, o.matrix);
    }
    mesh.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh key={`${count}${dark}`} ref={mesh} args={[cloud(dark), undefined, count]} frustumCulled={false}>
      <meshStandardMaterial vertexColors roughness={1} emissive="#ffffff" emissiveIntensity={dark ? 0 : 0.12} />
    </instancedMesh>
  );
}
