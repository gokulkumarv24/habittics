"use client";

import { useEffect, useLayoutEffect, useMemo } from "react";
import * as THREE from "three";
import { islandHeight } from "@/lib/island";
import type { Mood } from "@/lib/island-mood";
import { useShader } from "../engine/shader";
import { uTime } from "../engine/surface";
import { detailTexture } from "../engine/textures";
import { NO_MIRROR, uMirror, uMirrorMatrix, uMirrorOn } from "../systems/mirror";

const vertex = /* glsl */ `
  uniform float uTime, uSize;
  uniform sampler2D uShore, uDetail;
  uniform mat4 uMirrorMatrix;
  varying vec3 vWorld;
  varying vec4 vMirror;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    // Displacement mapping: slow swells offshore that flatten as they reach the beach
    float open_ = smoothstep(0.55, 0.05, texture2D(uShore, world.xz / uSize + 0.5).r);
    float swell = textureLod(uDetail, world.xz * 0.012 + vec2(uTime * 0.006, uTime * 0.004), 2.0).a - 0.5;
    world.y += (sin(world.x * 0.35 + uTime * 0.9) * 0.05 + cos(world.z * 0.42 - uTime * 1.1) * 0.04) * (0.4 + 0.6 * open_) + swell * 0.55 * open_;
    vWorld = world.xyz;
    vMirror = uMirrorMatrix * world;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;
const fragment = /* glsl */ `
  uniform float uTime, uSize, uSunPower, uDay, uMirrorOn;
  uniform vec3 uDeep, uShallow, uHorizon, uTop, uSun, uSunDir, uLight;
  uniform sampler2D uShore, uDetail, uMirror;
  varying vec3 vWorld;
  varying vec4 vMirror;
  /** Metres of water above the sea floor here */
  float depthAt(vec2 w) { return clamp(1.5 - texture2D(uShore, w / uSize + 0.5).r * 2.0, 0.0, 1.14) * 2.2; }
  void main() {
    vec2 w = vWorld.xz;
    float far = length(w), calm = 1.0 / (1.0 + far * 0.035);
    vec3 view = normalize(cameraPosition - vWorld);

    // Normal mapping: two ripple layers sliding across each other
    vec4 a = texture2D(uDetail, w * 0.085 + vec2(uTime * 0.011, uTime * 0.007));
    // Flow map: the small ripples run the way the current pushes them, towards the
    // beach and around the island. Two copies take turns, so they never stretch.
    vec2 flow = (texture2D(uShore, w / uSize + 0.5).gb * 2.0 - 1.0) * 0.55;
    float turn = uTime * 0.16, one = fract(turn), two = fract(turn + 0.5);
    vec4 b = mix(texture2D(uDetail, (w - flow * one * 3.0) * 0.19), texture2D(uDetail, (w - flow * two * 3.0) * 0.19 + 0.43), abs(one * 2.0 - 1.0));
    vec2 slope = (a.rg + b.rg - 1.0) * 0.62 * calm;
    vec3 normal = normalize(vec3(slope.x, 1.0, slope.y));

    // Refraction: the view ray bends at the surface and meets the floor further on
    float depth = depthAt(w);
    vec3 ray = refract(-view, normal, 0.75);
    vec2 bedAt = w + ray.xz / max(-ray.y, 0.35) * depth;
    float bent = depthAt(bedAt);
    vec4 bedGrain = texture2D(uDetail, bedAt * 0.31);
    vec3 bed = mix(vec3(0.80, 0.66, 0.40), vec3(0.42, 0.52, 0.38), smoothstep(0.5, 2.2, bent + bedGrain.a * 0.6)) * (0.72 + 0.5 * bedGrain.b);
    // Caustics: sunlight focused by the ripples, dancing on the sand
    float c1 = texture2D(uDetail, bedAt * 0.16 + vec2(uTime * 0.016, -uTime * 0.011)).a;
    float c2 = texture2D(uDetail, bedAt * 0.21 - vec2(uTime * 0.013, uTime * 0.019)).a;
    float caustic = pow(1.0 - abs(c1 - c2) * 1.9, 9.0) * uDay;
    bed *= uLight * (1.0 + caustic * 1.5 * exp(-bent * 0.7));

    // Depth absorption (Beer-Lambert): red fades first, blue travels furthest
    float path = bent * (1.0 + 1.0 / max(-ray.y, 0.35)) * 0.5;
    vec3 through = exp(-path * vec3(1.55, 0.46, 0.34));
    vec3 water = mix(uShallow, uDeep, smoothstep(0.3, 2.4, bent) * 0.72 + smoothstep(18.0, 70.0, far) * 0.28);
    vec3 col = bed * through + water * (1.0 - through);

    // Sky mirrored at shallow angles, sun glitter on the ripples
    float fresnel = 0.03 + 0.97 * pow(1.0 - max(dot(view, normal), 0.0), 5.0);
    vec3 up = reflect(-view, normal);
    vec3 mirrored = mix(uHorizon, uTop, smoothstep(0.0, 0.6, up.y));
    float shine = min(fresnel, 0.75);
    float near_ = uMirrorOn * (1.0 - smoothstep(38.0, 125.0, far)); // fades out with distance, never a hard edge
    if (near_ > 0.0) {
      // Planar reflection, broken up by the ripples
      vec3 image = texture2D(uMirror, clamp(vMirror.xy / vMirror.w + slope * vec2(0.05, 0.09), 0.001, 0.999)).rgb;
      mirrored = mix(mirrored, image, near_);
      shine = mix(shine, min(0.10 + fresnel * 1.6, 0.8) * smoothstep(0.05, 0.6, depth), near_);
    }
    col = mix(col, mirrored, shine);
    float glint = pow(max(dot(normal, normalize(view + uSunDir)), 0.0), 220.0);
    col += uSun * glint * uSunPower * 0.7;

    // Foam: a lapping edge on the sand and thin lines rolling in
    float lap = 0.1 + 0.09 * sin(uTime * 0.9 + a.a * 5.0);
    float foam = smoothstep(0.16, 0.0, abs(depth - lap)) * (0.55 + 0.45 * b.b);
    float line = sin(depth * 6.8 + uTime * 1.1 + a.a * 5.0);
    foam += smoothstep(0.84, 1.0, line) * smoothstep(1.35, 0.25, depth) * smoothstep(0.35, 0.62, b.b) * 0.75;
    foam = clamp(foam, 0.0, 1.0);
    col = mix(col, uLight * 1.05, foam * 0.85);
    // At night the breaking water glows faintly, as plankton does
    col += vec3(0.05, 0.75, 0.95) * foam * foam * (1.0 - uDay) * smoothstep(1.7, 1.1, uSunPower) * (0.35 + 0.9 * smoothstep(0.45, 0.75, b.a));

    col = mix(col, uHorizon, smoothstep(55.0, 145.0, far));
    gl_FragColor = vec4(col, max(smoothstep(0.0, 0.5, depth) * 0.6 + 0.4, foam));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** The coast as a small texture. R: height of the sea floor. G,B: which way the water runs. */
function shoreTexture(radius: number, size: number) {
  const n = 160, data = new Uint8Array(n * n * 4), at = (i: number) => ((i + 0.5) / n - 0.5) * size;
  const h = Float32Array.from({ length: n * n }, (_, k) => islandHeight(at(k % n), at(Math.floor(k / n)), radius));
  const get = (i: number, j: number) => h[Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i))];
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      // Uphill is towards the beach; across it is around the island
      let fx = get(i + 2, j) - get(i - 2, j), fz = get(i, j + 2) - get(i, j - 2);
      const len = Math.hypot(fx, fz) || 1, near = THREE.MathUtils.smoothstep(get(i, j), -1.2, -0.1);
      fx /= len;
      fz /= len;
      const x = fx * (0.35 + near * 0.65) - fz * (1 - near) * 0.7, z = fz * (0.35 + near * 0.65) + fx * (1 - near) * 0.7;
      const k = (j * n + i) * 4;
      data[k] = Math.round(THREE.MathUtils.clamp((get(i, j) + 1.5) / 2, 0, 1) * 255);
      data[k + 1] = Math.round((THREE.MathUtils.clamp(x, -1, 1) * 0.5 + 0.5) * 255);
      data[k + 2] = Math.round((THREE.MathUtils.clamp(z, -1, 1) * 0.5 + 0.5) * 255);
      data[k + 3] = 255;
    }
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** Sea with refraction, caustics, light absorbed by depth, foam and sun glitter; all on the GPU. */
export function Sea({ radius, mood, sun }: { radius: number; mood: Mood; sun: [number, number, number] }) {
  const size = radius * 3.2;
  const shore = useMemo(() => shoreTexture(radius, size), [radius, size]);
  useEffect(() => () => shore.dispose(), [shore]);
  const { material, uniforms: u } = useShader(() => {
    const color = () => ({ value: new THREE.Color() });
    return { uniforms: { uTime, uMirror, uMirrorOn, uMirrorMatrix, uSize: { value: 1 }, uSunPower: { value: 1 }, uDay: { value: 1 }, uShore: { value: null as THREE.Texture | null }, uDetail: { value: detailTexture() }, uDeep: color(), uShallow: color(), uHorizon: color(), uTop: color(), uSun: color(), uLight: color(), uSunDir: { value: new THREE.Vector3(0, 1, 0) } }, vertexShader: vertex, fragmentShader: fragment, transparent: true };
  });
  useLayoutEffect(() => {
    u.uShore.value = shore;
    u.uSize.value = size;
    u.uSunPower.value = mood.sunPower;
    u.uDay.value = THREE.MathUtils.smoothstep(mood.sunPower, 1.4, 2.8);
    u.uSunDir.value.set(...sun).normalize();
    u.uDeep.value.set(mood.deep);
    u.uShallow.value.set(mood.shallow);
    u.uHorizon.value.set(mood.horizon);
    u.uTop.value.set(mood.top);
    u.uSun.value.set(mood.sun);
    // What a white surface would look like under this sky
    u.uLight.value.set(mood.sun).multiplyScalar(mood.sunPower * 0.24).add(new THREE.Color(mood.fill).multiplyScalar(mood.fillPower * 0.22));
  }, [u, shore, size, mood, sun]);
  return (
    <mesh rotation-x={-Math.PI / 2} position-y={0.02} layers={NO_MIRROR} material={material}>
      <ringGeometry args={[0.01, 150, 56, 40]} />
    </mesh>
  );
}
