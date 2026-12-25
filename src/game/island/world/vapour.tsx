"use client";

import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { useShader } from "../engine/shader";
import { uTime } from "../engine/surface";
import { NO_MIRROR } from "../systems/mirror";
import { detailTexture } from "../engine/textures";

export interface Vent {
  x: number;
  y: number;
  z: number;
  kind: "steam" | "smoke" | "embers";
  size: number;
}

const vertex = /* glsl */ `
  uniform float uTime, uPx;
  attribute vec4 born; // seed, kind, size, phase
  varying float vAge, vSeed, vKind;
  void main() {
    float kind = born.y, life = kind > 1.5 ? 2.2 : 5.5;
    float age = fract(uTime / life + born.w);
    vAge = age; vSeed = born.x; vKind = kind;
    vec3 p = position;
    float swirl = born.x * 6.28 + age * (kind > 1.5 ? 9.0 : 2.4);
    p.y += age * born.z * (kind > 1.5 ? 1.9 : 2.3);
    p.x += (sin(swirl) * 0.22 + age * age * 0.75) * born.z; // the wind takes it
    p.z += cos(swirl * 0.8) * 0.2 * born.z;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float size = kind > 1.5 ? 0.05 * (1.0 - age) : (0.35 + age * 1.15) * born.z;
    gl_PointSize = min(uPx * size / -mv.z, 110.0);
  }
`;
const fragment = /* glsl */ `
  uniform float uTime;
  uniform vec3 uLit;
  uniform sampler2D uDetail;
  varying float vAge, vSeed, vKind;
  void main() {
    vec2 q = gl_PointCoord - 0.5;
    float r = length(q) * 2.0;
    if (vKind > 1.5) {
      gl_FragColor = vec4(vec3(3.2, 1.25, 0.3) * (1.0 - vAge), smoothstep(1.0, 0.1, r) * (1.0 - vAge));
    } else {
      // Noise carves the puff, so it curls and thins like real vapour
      float n = texture2D(uDetail, q * 0.34 + vec2(vSeed, vSeed * 1.7 - vAge * 0.35)).a;
      float body = smoothstep(1.0, 0.15, r) * smoothstep(0.12 + vAge * 0.35, 0.62, n + 0.3 * (1.0 - r));
      float a = body * smoothstep(0.0, 0.12, vAge) * (1.0 - vAge) * (vKind > 0.5 ? 0.6 : 0.72);
      gl_FragColor = vec4(uLit * (0.8 + n * 0.35) * (vKind > 0.5 ? 0.78 : 1.15), a);
    }
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;
const KIND = { steam: 0, smoke: 1, embers: 2 };

/** Steam, chimney smoke and embers: one draw call, moved by the GPU. */
export function Vapour({ vents, light, px, detail }: { vents: Vent[]; light: THREE.Color; px: number; detail: number }) {
  const geometry = useMemo(() => {
    const pos: number[] = [], born: number[] = [];
    vents.forEach((v, i) => {
      const n = Math.max(4, Math.round((v.kind === "embers" ? 12 : detail < 1 ? 5 : 9) * (v.kind === "embers" ? detail : 1)));
      for (let k = 0; k < n; k++) {
        const s = ((i * 7 + k) * 0.618) % 1, spread = v.kind === "embers" ? 0.12 : 0.22 * v.size;
        pos.push(v.x + Math.cos(s * 40) * spread, v.y, v.z + Math.sin(s * 40) * spread);
        born.push(s, KIND[v.kind], v.size, k / n + i * 0.13);
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("born", new THREE.Float32BufferAttribute(born, 4));
    return g;
  }, [vents, detail]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const { material, uniforms } = useShader(() => ({ uniforms: { uTime, uPx: { value: 1 }, uLit: { value: new THREE.Color() }, uDetail: { value: detailTexture() } }, vertexShader: vertex, fragmentShader: fragment, transparent: true, depthWrite: false }));
  uniforms.uPx.value = px;
  uniforms.uLit.value.copy(light);
  if (!vents.length) return null;
  return (
    <points geometry={geometry} material={material} frustumCulled={false} />
  );
}

const mistVertex = /* glsl */ `
  uniform float uTime;
  attribute float seed;
  varying vec2 vUv;
  varying float vSeed;
  void main() {
    vUv = uv; vSeed = seed;
    vec4 at = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    at.x += sin(uTime * 0.12 + seed * 9.0) * 1.2;
    at.xy += position.xy * vec2(9.0, 2.6) * (0.8 + seed * 0.5);
    gl_Position = projectionMatrix * at;
  }
`;
const mistFragment = /* glsl */ `
  uniform float uTime, uAmount;
  uniform vec3 uLit;
  uniform sampler2D uDetail;
  varying vec2 vUv;
  varying float vSeed;
  void main() {
    vec2 q = vUv - 0.5;
    float n = texture2D(uDetail, q * vec2(0.42, 0.16) + vec2(vSeed + uTime * 0.006, vSeed * 2.3)).a;
    float a = smoothstep(0.5, 0.05, length(q)) * smoothstep(0.25, 0.8, n) * uAmount;
    gl_FragColor = vec4(uLit, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** Low banks of mist drifting on the water around the shore. */
export function Mist({ radius, amount, light, count }: { radius: number; amount: number; light: THREE.Color; count: number }) {
  const mesh = useMemo(() => {
    const g = new THREE.PlaneGeometry(1, 1);
    const seeds = Float32Array.from({ length: count }, (_, i) => (i * 0.618) % 1);
    g.setAttribute("seed", new THREE.InstancedBufferAttribute(seeds, 1));
    const m = new THREE.ShaderMaterial({ uniforms: { uTime, uAmount: { value: 0 }, uLit: { value: new THREE.Color() }, uDetail: { value: detailTexture() } }, vertexShader: mistVertex, fragmentShader: mistFragment, transparent: true, depthWrite: false });
    const mesh = new THREE.InstancedMesh(g, m, count), o = new THREE.Object3D();
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + seeds[i], d = radius * (1.12 + seeds[i] * 0.45);
      o.position.set(Math.cos(a) * d, 0.7 + seeds[i] * 0.4, Math.sin(a) * d);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
    }
    mesh.frustumCulled = false;
    mesh.layers.set(NO_MIRROR);
    return mesh;
  }, [radius, count]);
  useEffect(() => () => (mesh.geometry.dispose(), (mesh.material as THREE.Material).dispose(), mesh.dispose()), [mesh]);
  const u = (mesh.material as THREE.ShaderMaterial).uniforms;
  u.uAmount.value = amount;
  u.uLit.value.copy(light);
  return <primitive object={mesh} />;
}
