"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { islandHeight, noise2 } from "@/lib/island";
import { clampDelta } from "../engine/loop";
import { geo } from "../engine/assets";

const FLOWER_COLORS = ["#f472b6", "#fbbf24", "#a78bfa", "#fb923c", "#f9a8d4", "#ffffff"];

function hash(i: number, salt: number) {
  const s = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/** Random land spots (deterministic), away from habit plots. */
function scatter(count: number, radius: number, avoid: [number, number][], minH: number, maxH: number, salt: number) {
  const out: { x: number; y: number; z: number; r: number }[] = [];
  for (let i = 0; out.length < count && i < count * 6; i++) {
    const a = hash(i, salt) * Math.PI * 2;
    const d = Math.sqrt(hash(i, salt + 1)) * radius;
    const x = Math.cos(a) * d, z = Math.sin(a) * d;
    const y = islandHeight(x, z, radius);
    if (y < minH || y > maxH) continue;
    if (avoid.some(([ax, az]) => Math.hypot(x - ax, z - az) < 0.75)) continue;
    // meadow patches instead of uniform carpet
    if (noise2(x * 0.5 + salt, z * 0.5) < 0.35) continue;
    out.push({ x, y, z, r: hash(i, salt + 2) });
  }
  return out;
}

/**
 * Thousands of grass blades + flowers + shore rocks as InstancedMesh: one draw
 * call each. A tiny vertex-shader patch sways the grass on the GPU.
 */
export function Vegetation({ radius, avoid, grassCount, flowerCount, blade, reducedMotion }: { radius: number; avoid: [number, number][]; grassCount: number; flowerCount: number; blade: string; reducedMotion: boolean }) {
  const grass = useRef<THREE.InstancedMesh>(null);
  const flowers = useRef<THREE.InstancedMesh>(null);
  const rocks = useRef<THREE.InstancedMesh>(null);
  const time = useMemo(() => ({ value: 0 }), []);

  const blades = useMemo(() => scatter(grassCount, radius, avoid, 0.3, 1.5, 11), [grassCount, radius, avoid]);
  const blooms = useMemo(() => scatter(flowerCount, radius, avoid, 0.35, 1.4, 53), [flowerCount, radius, avoid]);
  const stones = useMemo(() => scatter(40, radius * 1.02, avoid, 0.02, 0.35, 97), [radius, avoid]);

  const grassMaterial = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.9, flatShading: true });
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = time;
      shader.vertexShader = `uniform float uTime;\n${shader.vertexShader}`.replace(
        "#include <begin_vertex>",
        /* glsl */ `
        vec3 transformed = vec3(position);
        #ifdef USE_INSTANCING
          vec4 root = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          float sway = sin(uTime * 1.7 + root.x * 0.8 + root.z * 1.1) * 0.22;
          transformed.x += sway * position.y * position.y; // tips move most
        #endif
        `
      );
    };
    return m;
  }, [time]);

  useLayoutEffect(() => {
    const o = new THREE.Object3D();
    const c = new THREE.Color();
    if (grass.current) {
      blades.forEach((b, i) => {
        o.position.set(b.x, b.y + 0.05, b.z);
        o.rotation.set(0, b.r * Math.PI * 2, 0);
        const s = 0.5 + b.r * 0.6;
        o.scale.set(0.045, 0.16 * s, 0.045);
        o.updateMatrix();
        grass.current!.setMatrixAt(i, o.matrix);
        grass.current!.setColorAt(i, c.set(blade).offsetHSL((b.r - 0.5) * 0.03, 0, (b.r - 0.5) * 0.14));
      });
      grass.current.instanceMatrix.needsUpdate = true;
      if (grass.current.instanceColor) grass.current.instanceColor.needsUpdate = true;
    }
    if (flowers.current) {
      blooms.forEach((b, i) => {
        o.position.set(b.x, b.y + 0.12, b.z);
        o.rotation.set(0, b.r * 6, 0);
        o.scale.setScalar(0.045 + b.r * 0.03);
        o.updateMatrix();
        flowers.current!.setMatrixAt(i, o.matrix);
        flowers.current!.setColorAt(i, c.set(FLOWER_COLORS[Math.floor(b.r * FLOWER_COLORS.length)]));
      });
      flowers.current.instanceMatrix.needsUpdate = true;
      if (flowers.current.instanceColor) flowers.current.instanceColor.needsUpdate = true;
    }
    if (rocks.current) {
      stones.forEach((b, i) => {
        o.position.set(b.x, b.y, b.z);
        o.rotation.set(b.r * 3, b.r * 6, b.r);
        o.scale.setScalar(0.1 + b.r * 0.2);
        o.updateMatrix();
        rocks.current!.setMatrixAt(i, o.matrix);
      });
      rocks.current.instanceMatrix.needsUpdate = true;
    }
  }, [blades, blooms, stones, blade]);

  useFrame((_, dt) => {
    if (!reducedMotion) time.value += clampDelta(dt);
  });

  return (
    <>
      <instancedMesh key={`g${blades.length}`} ref={grass} args={[geo.cone(3), grassMaterial, Math.max(1, blades.length)]} receiveShadow frustumCulled={false} />
      <instancedMesh key={`f${blooms.length}`} ref={flowers} args={[geo.dodeca(), undefined, Math.max(1, blooms.length)]} frustumCulled={false}>
        <meshStandardMaterial flatShading roughness={0.7} />
      </instancedMesh>
      <instancedMesh key={`r${stones.length}`} ref={rocks} args={[geo.dodeca(), undefined, Math.max(1, stones.length)]} castShadow receiveShadow frustumCulled={false}>
        <meshStandardMaterial color="#94a3b8" flatShading roughness={1} />
      </instancedMesh>
    </>
  );
}
