"use client";

import { useMemo } from "react";
import * as THREE from "three";
import { SEASON_LOOK, type Season } from "@/lib/season";
import { useShader } from "../engine/shader";
import { uTime } from "../engine/surface";

interface Fall {
  count: number;
  speed: number;
  drift: number;
  size: number;
  /** 0 round and soft, 1 tumbling leaf, 2 streak */
  shape: number;
}
const FALL: Record<Season, Fall> = {
  spring: { count: 170, speed: 0.7, drift: 0.9, size: 0.2, shape: 1 },
  summer: { count: 60, speed: -0.12, drift: 0.5, size: 0.07, shape: 0 }, // pollen floating up
  autumn: { count: 190, speed: 1, drift: 1.2, size: 0.26, shape: 1 },
  winter: { count: 620, speed: 1.2, drift: 0.45, size: 0.12, shape: 0 },
};
const RAIN: Fall = { count: 900, speed: 13, drift: 0, size: 0.32, shape: 2 };
const SUMMER_DUST = ["#fef9c3", "#fde68a"];

const vertex = /* glsl */ `
  uniform float uTime, uSpeed, uDrift, uPx, uShape;
  attribute vec3 color;
  attribute float seed;
  varying vec3 vColor;
  varying float vSpin, vFade;
  void main() {
    vec3 p = position;
    float top = 12.0;
    p.y = mod(p.y - uTime * uSpeed * (0.7 + fract(seed * 7.0) * 0.6), top);
    p.x += sin(uTime * 0.8 + seed * 40.0) * uDrift;
    p.z += cos(uTime * 0.6 + seed * 31.0) * uDrift * 0.7;
    vColor = color;
    vSpin = seed * 6.28 + uTime * (0.6 + fract(seed * 3.0) * 1.5);
    vFade = smoothstep(0.0, 0.8, p.y) * smoothstep(top, top - 1.5, p.y);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = min(uPx * (0.7 + fract(seed * 11.0) * 0.6) / -mv.z, 48.0);
  }
`;
const fragment = /* glsl */ `
  uniform float uShape, uDim;
  varying vec3 vColor;
  varying float vSpin, vFade;
  void main() {
    vec2 q = gl_PointCoord - 0.5;
    float a;
    if (uShape < 0.5) a = smoothstep(0.5, 0.1, length(q));
    else if (uShape < 1.5) {
      // A leaf turning over as it falls
      float c = cos(vSpin), s = sin(vSpin);
      q = mat2(c, -s, s, c) * q;
      q.y /= 0.28 + 0.2 * abs(sin(vSpin * 1.7));
      a = smoothstep(0.5, 0.42, length(q));
    } else a = smoothstep(0.045, 0.0, abs(q.x)) * smoothstep(0.5, 0.2, abs(q.y)) * 0.55;
    a *= vFade;
    if (a < 0.02) discard;
    gl_FragColor = vec4(vColor * uDim, a);
    #include <colorspace_fragment>
  }
`;

/** Petals, leaves, snow, pollen or rain. The GPU moves every flake; the CPU does nothing. */
function Falling({ fall, colors, amount, px, dim }: { fall: Fall; colors: string[]; amount: number; px: number; dim: number }) {
  const n = Math.round(fall.count * amount);
  const geometry = useMemo(() => {
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), seed = new Float32Array(n);
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      pos.set([(Math.random() - 0.5) * 36, Math.random() * 12, (Math.random() - 0.5) * 36], i * 3);
      c.set(colors[i % colors.length]).toArray(col, i * 3);
      seed[i] = Math.random();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    g.setAttribute("seed", new THREE.BufferAttribute(seed, 1));
    return g;
  }, [n, colors]);
  const { material, uniforms } = useShader(
    () => ({ uniforms: { uTime, uSpeed: { value: fall.speed }, uDrift: { value: fall.drift }, uShape: { value: fall.shape }, uPx: { value: 1 }, uDim: { value: 1 } }, vertexShader: vertex, fragmentShader: fragment, transparent: true, depthWrite: false }),
    [fall]
  );
  uniforms.uPx.value = px * fall.size;
  uniforms.uDim.value = dim;
  return (
    <points geometry={geometry} material={material} frustumCulled={false} />
  );
}

export function SeasonParticles({ season, heavy, raining, night, detail, px, reducedMotion }: { season: Season; heavy: boolean; raining: boolean; night: boolean; detail: number; px: number; reducedMotion: boolean }) {
  if (reducedMotion) return null; // nothing to animate for people who prefer less motion
  const dim = night ? 0.55 : 1;
  return (
    <>
      <Falling key={season} fall={FALL[season]} colors={SEASON_LOOK[season].particle ?? SUMMER_DUST} amount={detail * (heavy ? 1.8 : 1)} px={px} dim={dim} />
      {raining && <Falling fall={RAIN} colors={RAIN_COLORS} amount={detail} px={px} dim={dim} />}
    </>
  );
}
const RAIN_COLORS = ["#b9d8ff"];
