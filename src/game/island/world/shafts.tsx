"use client";

import { useEffect, useMemo } from "react";
import * as THREE from "three";
import type { Mood } from "@/lib/island-mood";
import { useShader } from "../engine/shader";
import { MAX_LAMPS, uLampPower, uLamps, uTime } from "../engine/surface";
import { detailTexture } from "../engine/textures";
import { NO_MIRROR } from "../systems/mirror";

const shaftVertex = /* glsl */ `
  uniform vec3 uSunDir;
  uniform float uTime;
  attribute vec3 foot; // where the ray lands
  attribute float seed;
  varying vec2 vUv;
  varying float vSeed;
  void main() {
    vUv = uv; vSeed = seed;
    vec3 along = normalize(uSunDir);
    vec3 at = foot + along * (uv.y * 15.0);
    // Always turn the broad side to the camera
    vec3 side = normalize(cross(along, cameraPosition - at));
    at += side * position.x * (1.1 + seed * 1.6) * (0.8 + uv.y * 0.5);
    gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
  }
`;
const shaftFragment = /* glsl */ `
  uniform float uTime, uAmount;
  uniform vec3 uSun;
  uniform sampler2D uDetail;
  varying vec2 vUv;
  varying float vSeed;
  void main() {
    // Dust drifting through the beam gives it volume
    float dust = texture2D(uDetail, vec2(vUv.x * 0.22 + vSeed, vUv.y * 0.5 - uTime * 0.012 + vSeed * 3.0)).a;
    float edge = pow(max(1.0 - abs(vUv.x - 0.5) * 2.0, 0.0), 1.6);
    float a = edge * smoothstep(0.0, 0.12, vUv.y) * smoothstep(1.0, 0.45, vUv.y) * (0.35 + 0.85 * dust);
    a *= uAmount * (0.65 + 0.35 * sin(uTime * 0.23 + vSeed * 20.0));
    gl_FragColor = vec4(uSun * a, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** Volumetric sunbeams: strong at dawn and golden hour, a hint at midday. */
export function SunShafts({ mood, sun, amount, radius, count }: { mood: Mood; sun: [number, number, number]; amount: number; radius: number; count: number }) {
  const mesh = useMemo(() => {
    const g = new THREE.InstancedBufferGeometry();
    const plane = new THREE.PlaneGeometry(1, 1);
    g.index = plane.index;
    g.setAttribute("position", plane.attributes.position);
    g.setAttribute("uv", plane.attributes.uv);
    const foot = new Float32Array(count * 3), seed = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const a = i * 2.4 + 0.7, d = radius * 0.78 * Math.sqrt((i + 0.4) / count);
      foot.set([Math.cos(a) * d, 0.3, Math.sin(a) * d], i * 3);
      seed[i] = (i * 0.618) % 1;
    }
    g.setAttribute("foot", new THREE.InstancedBufferAttribute(foot, 3));
    g.setAttribute("seed", new THREE.InstancedBufferAttribute(seed, 1));
    g.instanceCount = count;
    const m = new THREE.ShaderMaterial({ uniforms: { uTime, uAmount: { value: 0 }, uSun: { value: new THREE.Color() }, uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uDetail: { value: detailTexture() } }, vertexShader: shaftVertex, fragmentShader: shaftFragment, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(g, m);
    mesh.frustumCulled = false;
    mesh.layers.set(NO_MIRROR);
    return mesh;
  }, [radius, count]);
  useEffect(() => () => (mesh.geometry.dispose(), (mesh.material as THREE.Material).dispose()), [mesh]);
  const u = (mesh.material as THREE.ShaderMaterial).uniforms;
  u.uAmount.value = amount;
  u.uSun.value.set(mood.sun);
  u.uSunDir.value.set(sun[0], Math.max(sun[1], 9), sun[2]);
  return <primitive object={mesh} />;
}

const haloVertex = /* glsl */ `
  uniform vec4 uLamps[${MAX_LAMPS}];
  uniform float uPx;
  attribute float lamp;
  varying float vLamp;
  void main() {
    vec4 l = uLamps[int(lamp + 0.5)];
    vLamp = lamp;
    vec4 mv = viewMatrix * vec4(l.xyz, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = l.y < -50.0 ? 0.0 : min(uPx * l.w * 1.15 / -mv.z, 200.0);
  }
`;
const haloFragment = /* glsl */ `
  uniform float uTime, uLampPower;
  uniform sampler2D uDetail;
  varying float vLamp;
  void main() {
    vec2 q = (gl_PointCoord - 0.5) * 2.0;
    float r = length(q);
    if (r > 1.0) discard;
    // Light scattered towards you along the ray: brightest near the lamp, never a hard edge
    float air = (1.0 / (0.12 + r * 1.6) - 1.0 / 1.72) * (1.0 - r) * 0.085;
    float drift = texture2D(uDetail, q * 0.12 + vec2(vLamp * 0.17 + uTime * 0.01, uTime * 0.014)).a;
    air *= (0.7 + 0.6 * drift) * (0.92 + 0.08 * sin(uTime * 7.0 + vLamp * 2.3));
    gl_FragColor = vec4(vec3(1.0, 0.58, 0.24) * air * uLampPower, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** Glowing air around every lamp and fire. One draw call. */
export function LampHalos({ px }: { px: number }) {
  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(MAX_LAMPS * 3), 3));
    g.setAttribute("lamp", new THREE.BufferAttribute(Float32Array.from({ length: MAX_LAMPS }, (_, i) => i), 1));
    return g;
  }, []);
  const { material, uniforms } = useShader(() => ({ uniforms: { uTime, uLamps, uLampPower, uPx: { value: 1 }, uDetail: { value: detailTexture() } }, vertexShader: haloVertex, fragmentShader: haloFragment, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  uniforms.uPx.value = px;
  return (
    <points geometry={geometry} material={material} frustumCulled={false} />
  );
}
