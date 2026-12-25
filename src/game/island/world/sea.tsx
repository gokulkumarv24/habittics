"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { islandHeight } from "@/lib/island";
import type { Mood } from "@/lib/island-mood";
import { uTime } from "../engine/wind";

const vertex = /* glsl */ `
  uniform float uTime;
  varying vec3 vWorld;
  varying float vWave;
  void main() {
    vec3 p = position;
    float w = sin(p.x * 0.35 + uTime * 0.9) * 0.05 + cos(p.y * 0.42 + uTime * 1.2) * 0.04 + sin((p.x + p.y) * 0.8 + uTime * 1.7) * 0.02;
    p.z += w;
    vWave = w;
    vec4 world = modelMatrix * vec4(p, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;
const fragment = /* glsl */ `
  uniform float uTime, uSize, uSunPower;
  uniform vec3 uDeep, uShallow, uHorizon, uSun, uSunDir;
  uniform sampler2D uShore, uRipple;
  varying vec3 vWorld;
  varying float vWave;
  float noise(vec2 p) { return texture2D(uRipple, p / 64.0).r; } // baked: far cheaper than computing it per pixel
  void main() {
    vec2 w = vWorld.xz;
    float far = length(w);
    float depth = 1.5 - texture2D(uShore, w / uSize + 0.5).r * 2.0;
    float n1 = noise(w * 1.4 + vec2(uTime * 0.35, uTime * 0.2));
    float n2 = noise(w * 2.3 - vec2(uTime * 0.25, uTime * 0.4));

    vec3 col = mix(uShallow, uDeep, smoothstep(0.05, 1.35, depth) * 0.75 + smoothstep(18.0, 70.0, far) * 0.25);
    col += (n1 + n2 - 1.0) * 0.07 + vWave * 0.5;

    // Foam: a lapping edge on the sand and thin lines rolling in
    float lap = 0.05 + 0.045 * sin(uTime * 0.9 + n1 * 5.0);
    float foam = smoothstep(0.075, 0.0, abs(depth - lap));
    float line = sin(depth * 15.0 + uTime * 1.1 + n1 * 3.5);
    foam += smoothstep(0.86, 1.0, line) * smoothstep(0.62, 0.12, depth) * smoothstep(0.35, 0.6, n2) * 0.7;

    // Sun glitter on the ripples
    vec3 normal = normalize(vec3((n1 - 0.5) * 0.55, 1.0, (n2 - 0.5) * 0.55));
    vec3 view = normalize(cameraPosition - vWorld);
    float glint = pow(max(dot(normal, normalize(view + uSunDir)), 0.0), 140.0);
    col += uSun * glint * uSunPower * 0.4;
    // The sky mirrors at shallow angles
    col = mix(col, uHorizon, pow(1.0 - max(view.y, 0.0), 3.0) * 0.55);

    col = mix(col, mix(vec3(1.0), uSun, 0.25) * clamp(uSunPower * 0.4, 0.45, 1.0), clamp(foam, 0.0, 1.0) * 0.85);
    col = mix(col, uHorizon, smoothstep(55.0, 145.0, far));
    float alpha = max(mix(0.5, 1.0, smoothstep(0.0, 0.58, depth)), foam);
    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** The shoreline as a small height texture, so the sea knows how deep it is. */
function shoreTexture(radius: number, size: number) {
  const n = 160, data = new Uint8Array(n * n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const h = islandHeight(((i + 0.5) / n - 0.5) * size, ((j + 0.5) / n - 0.5) * size, radius);
      data[j * n + i] = Math.round(THREE.MathUtils.clamp((h + 1.5) / 2, 0, 1) * 255);
    }
  const t = new THREE.DataTexture(data, n, n, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

let ripple: THREE.DataTexture | undefined;
/** Soft, repeating noise: 64 × 64 random values, smoothed four times finer. */
function rippleTexture() {
  if (ripple) return ripple;
  const cells = 64, k = 4, n = cells * k, data = new Uint8Array(n * n);
  const value = (x: number, y: number) => {
    const s = Math.sin((x % cells) * 127.1 + (y % cells) * 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = Math.floor(i / k), y = Math.floor(j / k), u = THREE.MathUtils.smoothstep((i % k) / k, 0, 1), v = THREE.MathUtils.smoothstep((j % k) / k, 0, 1);
      data[j * n + i] = 255 * THREE.MathUtils.lerp(THREE.MathUtils.lerp(value(x, y), value(x + 1, y), u), THREE.MathUtils.lerp(value(x, y + 1), value(x + 1, y + 1), u), v);
    }
  ripple = new THREE.DataTexture(data, n, n, THREE.RedFormat);
  ripple.wrapS = ripple.wrapT = THREE.RepeatWrapping;
  ripple.magFilter = THREE.LinearFilter;
  ripple.minFilter = THREE.LinearMipmapLinearFilter; // also calms shimmer in the distance
  ripple.generateMipmaps = true;
  ripple.needsUpdate = true;
  return ripple;
}

/** Sea with see-through shallows, foam on the shore and sun glitter; all on the GPU. */
export function Sea({ radius, mood, sun }: { radius: number; mood: Mood; sun: [number, number, number] }) {
  const material = useRef<THREE.ShaderMaterial>(null);
  const size = radius * 3.2;
  const shore = useMemo(() => shoreTexture(radius, size), [radius, size]);
  useEffect(() => () => shore.dispose(), [shore]);
  const uniforms = useMemo(
    () => ({ uTime, uSize: { value: 1 }, uSunPower: { value: 1 }, uShore: { value: null as THREE.Texture | null }, uRipple: { value: rippleTexture() }, uDeep: { value: new THREE.Color() }, uShallow: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uSun: { value: new THREE.Color() }, uSunDir: { value: new THREE.Vector3(0, 1, 0) } }),
    []
  );
  useLayoutEffect(() => {
    const u = material.current!.uniforms;
    u.uShore.value = shore;
    u.uSize.value = size;
    u.uSunPower.value = mood.sunPower;
    u.uSunDir.value.set(...sun).normalize();
    u.uDeep.value.set(mood.deep);
    u.uShallow.value.set(mood.shallow);
    u.uHorizon.value.set(mood.horizon);
    u.uSun.value.set(mood.sun);
  }, [shore, size, mood, sun]);
  return (
    <mesh rotation-x={-Math.PI / 2} position-y={0.02}>
      <ringGeometry args={[0.01, 150, 56, 40]} />
      <shaderMaterial ref={material} uniforms={uniforms} vertexShader={vertex} fragmentShader={fragment} transparent />
    </mesh>
  );
}
