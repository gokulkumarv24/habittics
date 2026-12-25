"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import type { Mood } from "@/lib/island-mood";
import { uTime } from "../engine/surface";
import { cloudTexture } from "../engine/textures";
import { clampDelta } from "../engine/loop";

const vertex = /* glsl */ `
  varying vec3 vFrom, vTo;
  varying float vSeed;
  void main() {
    // Every cloud is only moved and scaled, so the camera fits into its box by hand
    vec3 at = instanceMatrix[3].xyz;
    vec3 size = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
    vFrom = (cameraPosition - at) / size;
    vTo = position;
    vSeed = float(gl_InstanceID);
    gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(position, 1.0);
  }
`;
const fragment = /* glsl */ `
  precision highp sampler3D;
  uniform sampler3D uNoise;
  uniform float uTime, uCover;
  uniform vec3 uSunDir, uLit, uShade;
  varying vec3 vFrom, vTo;
  varying float vSeed;
  float density(vec3 p) {
    // A flat-bottomed puff, eaten away at the edges by two sizes of noise
    vec3 q = p * vec3(2.0, p.y > -0.12 ? 2.1 : 4.6, 2.0);
    float shape = 1.0 - length(q + vec3(0.0, 0.18, 0.0));
    vec3 n = p * vec3(1.25, 0.7, 0.9) + vec3(vSeed * 0.37 + uTime * 0.006, vSeed * 0.21, 0.0);
    float puff = textureLod(uNoise, n, 0.0).r * 0.65 + textureLod(uNoise, n * 2.7 + uTime * 0.004, 0.0).r * 0.35;
    return clamp((shape + (puff - 0.56) * 1.35) * 4.0, 0.0, 1.0) * uCover;
  }
  void main() {
    vec3 dir = normalize(vTo - vFrom);
    vec3 a = (-0.5 - vFrom) / dir, b = (0.5 - vFrom) / dir;
    vec3 lo = min(a, b), hi = max(a, b);
    float t = max(max(lo.x, lo.y), max(lo.z, 0.0)), end = min(hi.x, min(hi.y, hi.z));
    float stepLen = (end - t) / float(STEPS);
    if (stepLen <= 0.0) discard;
    // A different start for each pixel turns banding into fine grain
    t += stepLen * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    float clear = 1.0;
    vec3 light = vec3(0.0);
    for (int i = 0; i < STEPS; i++) {
      vec3 p = vFrom + dir * t;
      float d = density(p);
      if (d > 0.01) {
        float thick = density(p + uSunDir * 0.14); // how much cloud lies towards the sun
        float hit = 1.0 - exp(-d * stepLen * 13.0);
        light += clear * hit * mix(uLit, uShade, clamp(thick * 0.85 - p.y * 0.5, 0.0, 1.0));
        clear *= 1.0 - hit;
        if (clear < 0.03) break;
      }
      t += stepLen;
    }
    if (clear > 0.985) discard;
    gl_FragColor = vec4(light / (1.0 - clear), 1.0 - clear);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export type Weather = "sunny" | "partly" | "cloudy" | "rainy" | "fresh";
const CLOUD_COUNT: Record<Weather, number> = { sunny: 3, partly: 5, fresh: 5, cloudy: 8, rainy: 10 };
/** How much of the sky the high, painted clouds take */
export const COVER: Record<Weather, number> = { sunny: 0.92, partly: 1.08, fresh: 1, cloudy: 1.4, rainy: 1.7 };
const isDark = (w: Weather) => w === "rainy" || w === "cloudy";

/** Raymarched clouds: each one is a small box the shader walks through. */
export function VolumeClouds({ weather, mood, sun, steps, night, reducedMotion }: { /** 0 day, 1 deep night */ night: number; weather: Weather; mood: Mood; sun: [number, number, number]; steps: number; reducedMotion: boolean }) {
  const count = CLOUD_COUNT[weather], dark = isDark(weather);
  const mesh = useRef<THREE.InstancedMesh>(null);
  const o = useMemo(() => new THREE.Object3D(), []);
  const clock = useRef(0);
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { uNoise: { value: cloudTexture() }, uTime, uCover: { value: 1 }, uSunDir: { value: new THREE.Vector3() }, uLit: { value: new THREE.Color() }, uShade: { value: new THREE.Color() } },
        vertexShader: vertex, fragmentShader: fragment, defines: { STEPS: steps }, transparent: true, depthWrite: false,
      }),
    [steps]
  );
  useLayoutEffect(() => {
    const u = material.uniforms, sunlight = new THREE.Color(mood.sun).multiplyScalar(mood.sunPower * 0.36);
    u.uSunDir.value.set(...sun).normalize();
    u.uLit.value.set(mood.fill).multiplyScalar(mood.fillPower * 0.2).add(sunlight).multiplyScalar(dark ? 0.55 : 1);
    u.uShade.value.set(mood.fill).multiplyScalar(mood.fillPower * 0.34).add(new THREE.Color(mood.horizon).multiplyScalar(0.16)).multiplyScalar(dark ? 0.5 : 1);
    u.uCover.value = dark ? 1 : 0.85;
    // At night clouds are dim grey shapes against the stars
    for (const c of [u.uLit.value, u.uShade.value]) c.lerp(new THREE.Color().setScalar((c.r + c.g + c.b) / 3), night * 0.55).multiplyScalar(1 - night * 0.58);
  }, [material, mood, sun, dark, night]);
  useLayoutEffect(() => () => material.dispose(), [material]);
  useFrame((_, raw) => {
    if (!mesh.current) return;
    if (!reducedMotion) clock.current += clampDelta(raw);
    for (let i = 0; i < count; i++) {
      const span = 190, x = ((((i * 71 + 20) % span) + clock.current * (0.5 + (i % 3) * 0.24)) % span) - span / 2;
      const grow = (1 + (i % 4) * 0.3) * Math.min(1, (span / 2 - Math.abs(x)) / 15); // melt in and out at the ends
      o.position.set(x, 27 + (i % 3) * 8, -48 - ((i * 53) % 30)); // high over the sea, well behind the island
      o.scale.set(24 * grow, 11 * grow, 16 * grow);
      o.updateMatrix();
      mesh.current.setMatrixAt(i, o.matrix);
    }
    mesh.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh key={`${count}${steps}`} ref={mesh} args={[undefined, material, count]} frustumCulled={false}>
      <boxGeometry args={[1, 1, 1]} />
    </instancedMesh>
  );
}
