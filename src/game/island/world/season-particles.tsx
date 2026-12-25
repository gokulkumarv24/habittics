"use client";

import { useMemo } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { SEASON_LOOK, type Season } from "@/lib/season";
import { useShader } from "../engine/shader";
import { uTime } from "../engine/surface";
import { NO_MIRROR } from "../systems/mirror";

interface Fall {
  count: number;
  speed: number;
  drift: number;
  size: number;
  /** 0 round and soft, 1 tumbling leaf, 2 streak */
  shape: number;
  /** Weather is everywhere you look; petals and leaves only blow around the island */
  everywhere?: boolean;
}
const FALL: Record<Season, Fall> = {
  spring: { count: 170, speed: 0.7, drift: 0.9, size: 0.2, shape: 1 },
  summer: { count: 60, speed: -0.12, drift: 0.5, size: 0.07, shape: 0 }, // pollen floating up
  autumn: { count: 190, speed: 1, drift: 1.2, size: 0.26, shape: 1 },
  winter: { count: 3600, speed: 1.2, drift: 0.45, size: 0.13, shape: 0, everywhere: true },
};
const RAIN: Fall = { count: 3400, speed: 13, drift: 0, size: 0.5, shape: 2, everywhere: true };
const SUMMER_DUST = ["#fef9c3", "#fde68a"];

const vertex = /* glsl */ `
  uniform float uTime, uSpeed, uDrift, uPx, uShape, uBox;
  uniform vec2 uAt;
  attribute vec3 color;
  attribute float seed;
  varying vec3 vColor;
  varying float vSpin, vFade;
  void main() {
    vec3 p = position;
    float top = 12.0, fall = uTime * uSpeed * (0.7 + fract(seed * 7.0) * 0.6), edge = 1.0, grow = 1.0;
    if (uBox > 0.0) {
      // One block of weather that travels with your view and grows as you zoom out. A flake
      // that leaves on one side comes back on the other, so you never see where it ends
      top = uBox * 0.45;
      p.y = fract(p.y - fall / 16.0) * top;
      p.xz = (fract(p.xz - uAt / uBox + 0.5) - 0.5) * uBox + uAt;
      vec2 e = abs(p.xz - uAt) / uBox;
      edge = smoothstep(0.5, 0.38, max(e.x, e.y));
      grow = sqrt(max(uBox / 80.0, 0.5));
    } else p.y = mod(p.y - fall, top);
    p.x += sin(uTime * 0.8 + seed * 40.0) * uDrift;
    p.z += cos(uTime * 0.6 + seed * 31.0) * uDrift * 0.7;
    vColor = color;
    vSpin = seed * 6.28 + uTime * (0.6 + fract(seed * 3.0) * 1.5);
    vFade = smoothstep(0.0, 0.8, p.y) * smoothstep(top, top - 1.5, p.y) * edge;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vFade *= smoothstep(0.8, 2.5, -mv.z);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(uPx * grow * (0.7 + fract(seed * 11.0) * 0.6) / -mv.z, 1.4, 48.0);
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
    } else a = smoothstep(0.045, 0.0, abs(q.x)) * smoothstep(0.5, 0.2, abs(q.y)) * 0.85;
    a *= vFade;
    if (a < 0.02) discard;
    gl_FragColor = vec4(vColor * uDim, a);
    #include <colorspace_fragment>
  }
`;

/** Petals, leaves, snow, pollen or rain. The GPU moves every flake; the CPU does nothing. */
function Falling({ fall, colors, amount, px, dim, radius }: { radius: number; fall: Fall; colors: string[]; amount: number; px: number; dim: number }) {
  const n = Math.round(fall.count * amount);
  const geometry = useMemo(() => {
    const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), seed = new Float32Array(n);
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      if (fall.everywhere) pos.set([Math.random(), Math.random(), Math.random()], i * 3);
      else {
        // Thick over the land, thinning out over the water
        const a = Math.random() * Math.PI * 2, d = radius * 0.72 * Math.sqrt(-2 * Math.log(1 - Math.random() * 0.98));
        pos.set([Math.cos(a) * d, Math.random() * 12, Math.sin(a) * d], i * 3);
      }
      c.set(colors[i % colors.length]).toArray(col, i * 3);
      seed[i] = Math.random();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    g.setAttribute("seed", new THREE.BufferAttribute(seed, 1));
    return g;
  }, [n, colors, fall, radius]);
  const { material, uniforms } = useShader(
    () => ({ uniforms: { uTime, uSpeed: { value: fall.speed }, uDrift: { value: fall.drift }, uShape: { value: fall.shape }, uPx: { value: 1 }, uDim: { value: 1 }, uBox: { value: 0 }, uAt: { value: new THREE.Vector2() } }, vertexShader: vertex, fragmentShader: fragment, transparent: true, depthWrite: false }),
    [fall]
  );
  uniforms.uPx.value = px * fall.size;
  uniforms.uDim.value = dim;
  const controls = useThree((s) => s.controls) as { target?: THREE.Vector3 } | null;
  const ahead = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera }) => {
    if (!fall.everywhere) return;
    const away = controls?.target ? camera.position.distanceTo(controls.target) : 30, box = THREE.MathUtils.clamp(away * 2.4, 36, 180);
    camera.getWorldDirection(ahead).setY(0).normalize();
    uniforms.uBox.value = box;
    uniforms.uAt.value.set(camera.position.x + ahead.x * box * 0.44, camera.position.z + ahead.z * box * 0.44);
  });
  return (
    <points geometry={geometry} material={material} layers={NO_MIRROR} frustumCulled={false} />
  );
}

export function SeasonParticles({ season, heavy, raining, night, detail, px, radius, reducedMotion }: { /** Of the island */ radius: number; season: Season; heavy: boolean; raining: boolean; night: boolean; detail: number; px: number; reducedMotion: boolean }) {
  if (reducedMotion) return null; // nothing to animate for people who prefer less motion
  const dim = night ? 0.55 : 1;
  return (
    <>
      <Falling key={season} fall={FALL[season]} colors={SEASON_LOOK[season].particle ?? SUMMER_DUST} amount={detail * (heavy ? 1.8 : 1)} px={px} dim={dim} radius={radius} />
      {raining && <Falling fall={RAIN} colors={RAIN_COLORS} amount={detail} px={px} dim={dim} radius={radius} />}
    </>
  );
}
const RAIN_COLORS = ["#dcebff"];
