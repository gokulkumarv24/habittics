"use client";

import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { Sky, Stars } from "@react-three/drei";
import { islandHeight, type SkyPhase } from "@/lib/island";
import type { SeasonLook } from "@/lib/season";
import { clampDelta } from "../engine/loop";
import { geo, mat } from "../engine/assets";

/** Procedural low-poly island: a displaced plane coloured by height (sand → grass → hills). */
export function Terrain({ radius, look }: { radius: number; look: SeasonLook }) {
  const geometry = useMemo(() => {
    const size = radius * 2.8;
    const g = new THREE.PlaneGeometry(size, size, 110, 110);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3);
    const sand = new THREE.Color("#ecd9a6");
    const wetSand = new THREE.Color("#c9b27a");
    const grass = new THREE.Color(look.grass);
    const lush = new THREE.Color(look.lush);
    const hill = new THREE.Color(look.hill);
    const c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const h = islandHeight(x, z, radius);
      const y = h > 0 ? h : Math.max(-2.5, h * 2.2);
      pos.setY(i, y);
      if (y < -0.05) c.copy(wetSand);
      else if (y < 0.18) c.copy(sand);
      else if (y < 0.6) c.copy(sand).lerp(grass, Math.min(1, (y - 0.18) / 0.2));
      else if (y < 1.1) c.copy(grass).lerp(lush, (y - 0.6) / 0.5);
      else c.copy(lush).lerp(hill, Math.min(1, (y - 1.1) / 0.5));
      // tiny per-vertex variation keeps flat shading lively
      const jitter = (Math.sin(x * 12.9 + z * 78.2) * 43758.5) % 1;
      c.offsetHSL(0, 0, jitter * 0.03);
      colors.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    g.computeVertexNormals();
    return g;
  }, [radius, look]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  return (
    <mesh geometry={geometry} receiveShadow>
      <meshStandardMaterial vertexColors flatShading roughness={0.95} metalness={0} />
    </mesh>
  );
}

const oceanVertex = /* glsl */ `
  uniform float uTime;
  varying float vWave;
  varying float vDist;
  void main() {
    vDist = length(position.xy);
    vec3 p = position;
    float w = sin(p.x * 0.35 + uTime * 0.9) * 0.09 + cos(p.y * 0.42 + uTime * 1.2) * 0.07 + sin((p.x + p.y) * 0.8 + uTime * 1.7) * 0.03;
    p.z += w;
    vWave = w;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;
const oceanFragment = /* glsl */ `
  uniform vec3 uDeep;
  uniform vec3 uShallow;
  uniform float uNight;
  varying float vWave;
  varying float vDist;
  void main() {
    vec3 col = mix(uShallow, uDeep, smoothstep(11.0, 59.0, vDist));
    col += vec3(0.12, 0.16, 0.16) * smoothstep(0.02, 0.16, vWave); // soft highlight on wave crests
    col = mix(col, vec3(0.80, 0.90, 0.95), smoothstep(60.0, 150.0, vDist) * 0.85); // haze hides the edge
    col = mix(col, col * 0.35 + vec3(0.02, 0.04, 0.12), uNight);
    gl_FragColor = vec4(col, 1.0);
  }
`;

/** Animated ocean: waves are computed on the GPU in a tiny custom shader. */
export function Ocean({ night }: { night: boolean }) {
  const material = useRef<THREE.ShaderMaterial>(null);
  const uniforms = useMemo(
    () => ({
      uTime: { value: 0 },
      uDeep: { value: new THREE.Color("#2b8fc4") },
      uShallow: { value: new THREE.Color("#5fd3d6") },
      uNight: { value: 0 },
    }),
    []
  );
  useFrame((_, rawDt) => {
    if (!material.current) return;
    const dt = clampDelta(rawDt);
    material.current.uniforms.uTime.value += dt;
    const target = night ? 1 : 0;
    const u = material.current.uniforms.uNight;
    u.value += (target - u.value) * Math.min(1, dt * 2);
  });
  return (
    <mesh rotation-x={-Math.PI / 2} position-y={0.02}>
      <ringGeometry args={[0.01, 150, 72, 60]} />
      <shaderMaterial ref={material} uniforms={uniforms} vertexShader={oceanVertex} fragmentShader={oceanFragment} />
    </mesh>
  );
}

/** Sky by time of day: physical sky by day, stars at night. */
export function SkyDome({ phase, sun }: { phase: SkyPhase; sun: [number, number, number] }) {
  if (phase === "night") {
    return (
      <>
        <color attach="background" args={["#070d1c"]} />
        <Stars radius={90} depth={40} count={2500} factor={3} fade speed={0.6} />
      </>
    );
  }
  return <Sky sunPosition={sun} turbidity={phase === "day" ? 6 : 10} rayleigh={phase === "day" ? 1.2 : 3} mieCoefficient={0.006} mieDirectionalG={0.85} />;
}

type Weather = "sunny" | "partly" | "cloudy" | "rainy" | "fresh";

/** Drifting low-poly clouds; count and tone follow the week's consistency. */
export function Clouds({ weather, reducedMotion }: { weather: Weather; reducedMotion: boolean }) {
  const count = weather === "sunny" ? 2 : weather === "partly" || weather === "fresh" ? 4 : weather === "cloudy" ? 7 : 9;
  const dark = weather === "rainy" || weather === "cloudy";
  const group = useRef<THREE.Group>(null);
  const clouds = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        x: ((i * 37) % 40) - 20,
        y: 9 + (i % 3) * 1.4,
        z: ((i * 53) % 30) - 18,
        s: 1 + (i % 4) * 0.35,
        speed: 0.25 + (i % 3) * 0.12,
      })),
    [count]
  );
  useFrame((_, rawDt) => {
    if (reducedMotion || !group.current) return;
    const dt = clampDelta(rawDt);
    group.current.children.forEach((c, i) => {
      c.position.x += clouds[i].speed * dt;
      if (c.position.x > 28) c.position.x = -28;
    });
  });
  return (
    <group ref={group}>
      {clouds.map((c, i) => (
        <group key={i} position={[c.x, c.y, c.z]} scale={c.s}>
          {[[0, 0, 0, 1.2], [1.1, -0.15, 0.2, 0.9], [-1.1, -0.2, -0.1, 0.85], [0.4, 0.45, -0.2, 0.8]].map(([x, y, z, r], j) => (
            <mesh key={j} position={[x, y, z]} scale={r} geometry={geo.ico1()} material={mat(dark ? "#9aa6b2" : "#ffffff", { roughness: 1 })} />
          ))}
        </group>
      ))}
    </group>
  );
}

/** Rain as one instanced point cloud (a single draw call, recycled drops). */
export function Rain({ active, reducedMotion }: { active: boolean; reducedMotion: boolean }) {
  const points = useRef<THREE.Points>(null);
  const geometry = useMemo(() => {
    const n = 900;
    const arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      arr[i * 3] = (Math.random() - 0.5) * 36;
      arr[i * 3 + 1] = Math.random() * 14;
      arr[i * 3 + 2] = (Math.random() - 0.5) * 36;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(arr, 3));
    return g;
  }, []);
  useFrame((_, rawDt) => {
    if (!active || reducedMotion || !points.current) return;
    const dt = clampDelta(rawDt);
    const pos = points.current.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      let y = pos.getY(i) - dt * 14;
      if (y < 0) y = 14;
      pos.setY(i, y);
    }
    pos.needsUpdate = true;
  });
  if (!active) return null;
  return (
    <points ref={points} geometry={geometry}>
      <pointsMaterial color="#9cc8ff" size={0.08} transparent opacity={0.7} depthWrite={false} />
    </points>
  );
}

/** Fireflies at night — gentle additive points that drift over the island. */
export function Fireflies({ radius, active, reducedMotion }: { radius: number; active: boolean; reducedMotion: boolean }) {
  const points = useRef<THREE.Points>(null);
  const seeds = useMemo(() => Array.from({ length: 70 }, (_, i) => ({ a: i * 2.4, r: 1 + ((i * 37) % 100) / 100 * radius * 0.8, h: 0.6 + (i % 5) * 0.35, s: 0.2 + (i % 7) * 0.05 })), [radius]);
  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(seeds.length * 3), 3));
    return g;
  }, [seeds]);
  useFrame(({ clock }) => {
    if (!active || !points.current) return;
    const t = reducedMotion ? 0 : clock.elapsedTime;
    const pos = points.current.geometry.attributes.position as THREE.BufferAttribute;
    seeds.forEach((s, i) => {
      const a = s.a + t * s.s;
      pos.setXYZ(i, Math.cos(a) * s.r, s.h + Math.sin(t * 1.3 + i) * 0.25, Math.sin(a * 1.1) * s.r);
    });
    pos.needsUpdate = true;
    (points.current.material as THREE.PointsMaterial).opacity = 0.6 + Math.sin(t * 3) * 0.3;
  });
  if (!active) return null;
  return (
    <points ref={points} geometry={geometry}>
      <pointsMaterial color="#fde68a" size={0.16} transparent opacity={0.8} blending={THREE.AdditiveBlending} depthWrite={false} />
    </points>
  );
}
