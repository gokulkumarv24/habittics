"use client";

import { useMemo } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { useGame } from "../store";

const PER = 42, BURSTS = 12, LIFE = 1.5;

const vertex = /* glsl */ `
  uniform vec4 uBurst[${BURSTS}]; // where and how long ago
  uniform float uKind[${BURSTS}], uPx;
  attribute vec4 seed; // burst, angle, speed, size
  varying float vAlpha, vKind, vShine;
  void main() {
    int b = int(seed.x + 0.5);
    vec4 burst = uBurst[b];
    float t = burst.w, kind = uKind[b], life = ${LIFE.toFixed(1)};
    vKind = kind; vShine = fract(seed.y * 7.0);
    vec3 p = burst.xyz;
    if (kind < 0.5) {
      // Water: thrown up, pulled down, one small bounce
      float up = 2.6 + seed.z * 2.2, out_ = 0.5 + seed.z * 1.1, fall = up / 4.9 * 1.08;
      float air = t < fall ? t : t - fall;
      float lift = t < fall ? up : up * 0.32;
      p.y += (t < fall ? 0.55 * (1.0 - t / fall) : 0.0) + max(0.0, lift * air - 4.9 * air * air);
      p.xz += vec2(cos(seed.y), sin(seed.y)) * out_ * min(t, fall + 0.22);
      vAlpha = 1.0 - smoothstep(0.75, 1.0, t / life);
    } else {
      // Dust: rolls outwards along the ground and thins
      p.xz += vec2(cos(seed.y), sin(seed.y)) * (0.3 + seed.z * 1.1) * (1.0 - exp(-t * 3.5));
      p.y += 0.1 + t * 0.35 * seed.z;
      vAlpha = (1.0 - smoothstep(0.1, 0.75, t / life)) * 0.4;
    }
    vec4 mv = viewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float size = kind < 0.5 ? 0.07 + seed.w * 0.09 : 0.35 + t * 0.6 * (0.5 + seed.w);
    gl_PointSize = t < 0.0 || t > life ? 0.0 : min(uPx * size / -mv.z, 90.0);
  }
`;
const fragment = /* glsl */ `
  varying float vAlpha, vKind, vShine;
  void main() {
    vec2 q = gl_PointCoord - 0.5;
    float r = length(q) * 2.0;
    if (r > 1.0) discard;
    vec3 col = vKind < 0.5 ? mix(vec3(0.12, 0.5, 0.85), vec3(1.5, 1.9, 2.2), smoothstep(0.45, 0.0, length(q - vec2(-0.14, -0.16)) * 2.0)) * (0.8 + vShine * 0.5) : vec3(0.72, 0.62, 0.48);
    gl_FragColor = vec4(col, (vKind < 0.5 ? smoothstep(1.0, 0.75, r) : smoothstep(1.0, 0.0, r)) * vAlpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/**
 * Particle system for short bursts: water splashes and landing dust. All drops
 * exist from the start and the GPU works out their flight from the age of their burst.
 */
export function SplashPool({ reducedMotion }: { reducedMotion: boolean }) {
  const px = useThree((s) => s.size.height * s.viewport.dpr) * 1.2;
  const points = useMemo(() => {
    const n = PER * BURSTS, g = new THREE.BufferGeometry(), seed = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) seed.set([Math.floor(i / PER), i * 2.399, (i * 0.618) % 1, (i * 0.377) % 1], i * 4);
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute("seed", new THREE.BufferAttribute(seed, 4));
    const m = new THREE.ShaderMaterial({ uniforms: { uBurst: { value: Array.from({ length: BURSTS }, () => new THREE.Vector4(0, 0, 0, -1)) }, uKind: { value: new Array(BURSTS).fill(0) }, uPx: { value: 1 } }, vertexShader: vertex, fragmentShader: fragment, transparent: true, depthWrite: false });
    const p = new THREE.Points(g, m);
    p.frustumCulled = false;
    p.visible = false;
    return p;
  }, []);
  useFrame(() => {
    const live = useGame.getState().live, now = performance.now(), u = (points.material as THREE.ShaderMaterial).uniforms;
    if (live.splashes.length) live.splashes = live.splashes.filter((s) => now - s.t0 < LIFE * 1000);
    const bursts = reducedMotion ? [] : live.splashes.slice(-BURSTS);
    points.visible = bursts.length > 0;
    if (!points.visible) return;
    u.uPx.value = px;
    for (let i = 0; i < BURSTS; i++) {
      const s = bursts[i];
      u.uBurst.value[i].set(s?.x ?? 0, s?.y ?? 0, s?.z ?? 0, s ? (now - s.t0) / 1000 : -1);
      u.uKind.value[i] = s?.dust ? 1 : 0;
    }
  });
  return <primitive object={points} />;
}
