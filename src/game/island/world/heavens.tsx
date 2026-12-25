"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import { Html } from "@react-three/drei";
import { direction, type BodyId, type Vec } from "@/lib/ephemeris";
import type { Mood } from "@/lib/island-mood";
import { useShader } from "../engine/shader";
import { uTime } from "../engine/surface";
import { NO_MIRROR } from "../systems/mirror";
import { detailTexture, turbulenceTexture } from "../engine/textures";

const FAR = 175;

/** A body as seen through the lens; `light` points to the Sun as it shines on the disc. */
export interface SkyBody {
  id: BodyId;
  azimuth: number;
  elevation: number;
  light: Vec;
}
/** Apparent radius in degrees. True ones would be dots: these are what a telescope shows. */
const LOOKS: Record<Exclude<BodyId, "sun">, { kind: number; size: number; tint?: string }> = {
  moon: { kind: 0, size: 2.3 }, saturn: { kind: 1, size: 1.5 }, jupiter: { kind: 2, size: 1.8 }, mars: { kind: 3, size: 1.1 },
  uranus: { kind: 4, size: 0.95, tint: "#a5e6ea" }, neptune: { kind: 4, size: 0.9, tint: "#4a78f0" }, mercury: { kind: 5, size: 0.7 }, venus: { kind: 6, size: 1.2 },
};
export const NAMES: Record<BodyId, string> = { sun: "Sun", moon: "Moon", mercury: "Mercury", venus: "Venus", mars: "Mars", jupiter: "Jupiter", saturn: "Saturn", uranus: "Uranus", neptune: "Neptune" };
/** The galaxy's plane, tilted so its band rises behind the island. */
const POLE = new THREE.Vector3(0.82, 0.545, 0.177).normalize();

const galaxyFragment = /* glsl */ `
  varying vec2 vUv;
  float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  uniform vec3 uPole, uHeart;
  uniform vec2 uField[6]; // size and place of six cloud fields
  uniform int uCount; // unknown while compiling, or Windows unrolls the loop and takes seconds
  void main() {
    float lon = vUv.x * 6.2831853, lat = (vUv.y - 0.5) * 3.14159265;
    vec3 d = vec3(sin(lon) * cos(lat), sin(lat), -cos(lon) * cos(lat));
    vec3 A = vec3(0.0), B = vec3(0.0); // all six fields, summed in one loop
    for (int i = 0; i < uCount; i++) {
      int j = i % 6, octave = i / 6;
      float grow = pow(2.03, float(octave));
      vec3 p = (d * uField[j].x + uField[j].y) * grow + 7.1 * (grow - 1.0) / 1.03;
      float n = noise(p) * 0.5 * pow(0.52, float(octave));
      if (j == 3) n = (1.0 - abs(noise(p + 5.0) * 2.0 - 1.0)) * 0.5 * pow(0.52, float(octave)); // sharp ridges
      A += n * vec3(j == 0, j == 1, j == 2);
      B += n * vec3(j == 3, j == 4, j == 5);
    }
    float warp = A.x - 0.5;
    float off = dot(d, uPole) + warp * 0.2;
    float band = exp(-pow(off * 4.0, 2.0)), core = exp(-pow(off * 9.5, 2.0));
    // The heart of the galaxy glows warm on one side and fades along the band
    float heart = 0.35 + 0.65 * smoothstep(-0.6, 0.9, dot(d, uHeart));
    float cloud = smoothstep(0.3, 0.72, A.y), fine = A.z;
    vec3 col = vec3(0.16, 0.22, 0.5) * band * (0.2 + cloud * 0.8) * (0.25 + fine * 1.1);
    col += vec3(0.95, 0.66, 0.42) * core * heart * (0.2 + cloud * 0.9) * (0.1 + fine * fine * 1.7) * 0.62;
    // Dust: ridged lanes that branch like smoke and turn the light brown
    float lanes = smoothstep(0.6, 0.86, B.x * 1.25 + core * 0.16) * smoothstep(0.05, 0.6, band);
    col *= mix(vec3(1.0), vec3(0.16, 0.1, 0.09), lanes * 0.92);
    // Glowing gas, pink where stars are born, teal around it
    float gas = pow(max(B.y - 0.52, 0.0) * 4.6, 2.0), teal = pow(max(B.z - 0.5, 0.0) * 3.8, 2.0);
    col += vec3(0.9, 0.2, 0.38) * gas * (0.4 + fine) * band * 0.75;
    col += vec3(0.1, 0.42, 0.55) * teal * (0.4 + fine) * (band * 0.6 + 0.06);
    // Unresolved stars give the band its grain
    col += vec3(0.85, 0.9, 1.0) * pow(fine, 6.0) * (band * 3.0 + 0.2) * (1.0 - lanes * 0.8);
    gl_FragColor = vec4(sqrt(clamp(col, 0.0, 1.0)), 1.0);
  }
`;

let galaxy: THREE.WebGLRenderTarget | null = null, painter: THREE.WebGLRenderer | null = null;
/** The Milky Way is painted once by the graphics chip, then only looked up. */
function galaxyTexture(gl: THREE.WebGLRenderer) {
  if (galaxy && painter === gl) return galaxy.texture;
  painter = gl;
  galaxy = new THREE.WebGLRenderTarget(2048, 1024, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping });
  const m = new THREE.ShaderMaterial({ uniforms: { uPole: { value: POLE }, uHeart: { value: new THREE.Vector3(...direction(16, 14)) }, uCount: { value: 36 }, uField: { value: [[3, 0], [5, 3], [17, 0], [6.5, 11], [4, 21], [3.2, 41]].map(([size, at]) => new THREE.Vector2(size, at)) } }, vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`, fragmentShader: galaxyFragment, depthTest: false });
  const quad = new FullScreenQuad(m), before = gl.getRenderTarget();
  gl.setRenderTarget(galaxy);
  quad.render(gl);
  gl.setRenderTarget(before);
  m.dispose();
  quad.dispose();
  return galaxy.texture;
}

const skyVertex = /* glsl */ `
  varying vec3 vDir;
  void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const skyFragment = /* glsl */ `
  uniform vec3 uTop, uHorizon, uSun, uSunAt;
  uniform float uDay, uNight, uTime;
  uniform sampler2D uGalaxy, uTurbulence, uDetail;
  uniform vec3 uGlow; // the light clouds catch
  uniform float uVeil;
  varying vec3 vDir;
  /** Feathered ice cloud, drawn out by the wind */
  float cirrus(vec2 p) {
    vec2 bend = texture2D(uTurbulence, p * 0.05 + 0.3).rg - 0.5;
    float wide = texture2D(uTurbulence, p * vec2(0.045, 0.1) + bend * 0.22 + uTime * 0.0004).r;
    float thread = texture2D(uTurbulence, p * vec2(0.16, 0.5) + bend * 0.5 + uTime * 0.0007).g;
    float grain = texture2D(uDetail, p * vec2(0.5, 0.95) + bend).a;
    return wide * 0.6 + thread * 0.28 + grain * 0.12;
  }
  /** Towers of cumulus along the horizon: x around, y up. Whole repeats around the circle, so there is no seam behind you */
  float bank(vec2 p) {
    float big = textureLod(uTurbulence, vec2(p.x * 0.4775, p.y * 0.8) + uTime * 0.00012, 0.0).r;
    float puff = textureLod(uDetail, p * vec2(2.2282, 3.2), 0.0).a, crumb = textureLod(uDetail, p * vec2(6.0479, 8.3) + 0.4, 0.0).a;
    return big * 0.36 + puff * 0.42 + crumb * 0.22;
  }
  void main() {
    vec3 d = normalize(vDir);
    float up = max(d.y, 0.0);
    // Thick bright air low down, deep colour above
    vec3 col = mix(uHorizon, uTop, 1.0 - exp(-up * 5.2));
    float s = max(dot(d, uSunAt), 0.0);
    if (uDay > 0.01) {
      // The sun: a soft disc, its corona, and air lit up around it
      float low = 1.0 - smoothstep(0.03, 0.25, uSunAt.y);
      col += uSun * uDay * (pow(s, 9.0) * (0.12 + low * 0.2) + pow(s, 90.0) * 0.4 + pow(s, 900.0) * 1.1);
      col += mix(vec3(1.0, 0.95, 0.84), uSun, 0.35) * smoothstep(0.99935, 0.99962, s) * 7.0 * uDay;
    }
    if (uNight > 0.01) {
      vec2 at = vec2(atan(d.x, -d.z) / 6.2831853, asin(clamp(d.y, -1.0, 1.0)) / 3.14159265 + 0.5);
      vec3 g = textureLod(uGalaxy, at, 0.0).rgb;
      col += g * g * uNight * 1.1 * smoothstep(0.0, 0.14, up);
    }
    // Clouds with the same light and relief as the land: a second look towards the sun tells lit from shaded
    float az = atan(d.x, -d.z);
    vec2 to = vec2(atan(uSunAt.x, -uSunAt.z) - az, max(uSunAt.y, 0.0) - d.y);
    to /= max(length(to), 0.001);
    vec3 shade = mix(uHorizon, uTop, 0.45) * mix(0.9, 0.72, uNight);
    if (d.y > 0.02) {
      vec2 p = d.xz / (d.y + 0.16) * 2.2;
      float c = cirrus(p), next = cirrus(p + vec2(to.x, -to.y) * 0.35);
      float a = smoothstep(0.64 - uVeil * 0.2, 0.94 - uVeil * 0.2, c) * smoothstep(0.02, 0.22, d.y);
      vec3 lit = mix(shade, uGlow, clamp(0.62 + (c - next) * 3.0, 0.0, 1.0)) + uSun * pow(s, 14.0) * 0.5 * uDay;
      col = mix(col, lit, a * mix(0.72, 0.3, uNight));
    }
    float skirt = textureLod(uTurbulence, vec2(az * 0.4775 + 0.1, 0.37), 0.0).r; // how tall the bank grows here
    float tall = 0.035 + smoothstep(0.3, 0.75, skirt) * 0.12;
    if (d.y > -0.02 && d.y < tall * 1.5) {
      vec2 p = vec2(az, d.y);
      float body = bank(p) - 0.36 - max(d.y, 0.0) / tall * 0.3, a = smoothstep(0.0, 0.11, body);
      if (a > 0.0) {
        float relief = bank(p) - bank(p + to * vec2(0.022, 0.016));
        vec3 lit = mix(shade, uGlow, clamp(0.34 + relief * 4.6 + d.y / tall * 0.42, 0.0, 1.0));
        // A bright rim where the edge is thin and the sun stands behind
        lit += uSun * (1.0 - smoothstep(0.0, 0.12, body)) * pow(s, 6.0) * 0.8 * uDay;
        lit = mix(lit, uHorizon, 0.62 - 0.45 * smoothstep(0.0, 0.08, d.y)); // the air in between
        col = mix(col, lit, a * mix(0.9, 0.3, uNight));
      }
    }
    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const starVertex = /* glsl */ `
  uniform float uTime, uPx;
  attribute vec3 tint;
  attribute vec2 glow; // brightness, phase
  varying vec3 vTint;
  varying float vBig;
  void main() {
    // Air makes low stars flicker more
    float air = 1.0 - clamp(normalize(position).y * 2.2, 0.0, 1.0);
    float twinkle = 1.0 - (0.18 + air * 0.4) * (0.5 + 0.5 * sin(uTime * (1.6 + glow.y * 3.0) + glow.y * 90.0));
    vBig = smoothstep(0.72, 1.0, glow.x);
    vTint = tint * (0.6 + glow.x * glow.x * 3.4) * twinkle * smoothstep(0.0, 0.07, normalize(position).y);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = uPx * (1.45 + glow.x * 1.3 + vBig * 5.5);
  }
`;
const starFragment = /* glsl */ `
  uniform float uNight;
  varying vec3 vTint;
  varying float vBig;
  void main() {
    vec2 q = gl_PointCoord * 2.0 - 1.0;
    float r = length(q);
    float core = smoothstep(1.0, 0.0, r * (1.0 + vBig * 2.6));
    // The brightest ones get fine rays, as through a camera lens
    float rays = vBig * (max(0.0, 1.0 - abs(q.x) * 14.0) * max(0.0, 1.0 - abs(q.y)) + max(0.0, 1.0 - abs(q.y) * 14.0) * max(0.0, 1.0 - abs(q.x))) * 0.5;
    gl_FragColor = vec4(vTint * (core + rays) * uNight, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function Stars({ night, count }: { night: number; count: number }) {
  const dpr = useThree((s) => s.viewport.dpr);
  const geometry = useMemo(() => {
    let s = 77;
    const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const pos: number[] = [], tint: number[] = [], glow: number[] = [], v = new THREE.Vector3(), flat = new THREE.Vector3();
    while (glow.length < count * 2) {
      v.set(rnd() * 2 - 1, rnd() * 1.02 - 0.02, rnd() * 2 - 1);
      if (v.lengthSq() > 1 || v.lengthSq() < 0.05) continue;
      v.normalize();
      // Four in ten gather along the galaxy
      if (rnd() < 0.4) {
        flat.copy(v).addScaledVector(POLE, -v.dot(POLE) * (0.75 + rnd() * 0.25)).normalize();
        if (flat.y < 0) continue;
        v.copy(flat);
      }
      const heat = rnd();
      tint.push(...(heat < 0.18 ? [1, 0.72, 0.5] : heat < 0.4 ? [1, 0.93, 0.8] : heat < 0.75 ? [0.95, 0.97, 1] : [0.68, 0.8, 1]));
      glow.push(Math.pow(rnd(), 4), rnd()); // many faint, few bright
      pos.push(v.x * FAR, v.y * FAR, v.z * FAR);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("tint", new THREE.Float32BufferAttribute(tint, 3));
    g.setAttribute("glow", new THREE.Float32BufferAttribute(glow, 2));
    return g;
  }, [count]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const { material, uniforms } = useShader(() => ({ uniforms: { uTime, uPx: { value: 1 }, uNight: { value: 1 } }, vertexShader: starVertex, fragmentShader: starFragment, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  uniforms.uPx.value = dpr;
  uniforms.uNight.value = night;
  return <points geometry={geometry} material={material} layers={NO_MIRROR} frustumCulled={false} renderOrder={-3} />; // mirrored points would turn into confetti
}

const bodyVertex = /* glsl */ `varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const bodyFragment = /* glsl */ `
  uniform sampler2D uDetail, uTurbulence;
  uniform float uTime, uDay;
  uniform vec3 uAir, uLight, uTint;
  varying vec2 vUv;
  #define SPAN ${"${SPAN}"}
  void main() {
    vec2 q = vUv * SPAN; // the disc itself has radius 1
    float r = length(q);
    vec3 col = vec3(0.0);
    float alpha = 0.0, edge = fwidth(r) * 1.2;
    if (r < 1.0 + edge) {
      vec3 n = vec3(q, sqrt(max(0.0, 1.0 - r * r)));
      vec2 ball = vec2(atan(n.x, n.z) * 0.318, asin(clamp(n.y, -1.0, 1.0)) * 0.636);
      #if KIND == 0
        // Moon: real phase, dark seas, craters
        float seas = smoothstep(0.4, 0.62, texture2D(uTurbulence, ball * 0.3 + 0.17).r * 0.6 + texture2D(uDetail, ball * 0.42 + 0.21).a * 0.4);
        vec4 rough = texture2D(uDetail, ball * 1.1), small = texture2D(uDetail, ball * 2.9 + 0.3);
        vec2 dent = (rough.rg - 0.5) * 1.2 + (small.rg - 0.5) * 0.8;
        // Craters: bowls with a raised rim, in two sizes
        float rim = 0.0;
        for (int k = 0; k < 2; k++) {
          vec2 g = ball * (k == 0 ? 4.5 : 10.0) + float(k) * 3.7, cell = floor(g), f = fract(g) - 0.5;
          vec2 h = fract(sin(vec2(dot(cell, vec2(127.1, 311.7)), dot(cell, vec2(269.5, 183.3)))) * 43758.5);
          vec2 to = f - (h - 0.5) * 0.45;
          float R = 0.1 + h.x * 0.17, x = length(to) / R;
          float bowl = smoothstep(1.25, 0.95, x) * step(0.35, h.y);
          dent += to / R * bowl * (x < 0.92 ? -0.75 : 0.9) * (1.0 - seas * 0.6);
          rim += bowl * smoothstep(0.75, 1.0, x);
        }
        vec3 bumped = normalize(n + vec3(dent, 0.0) * 0.55);
        vec3 ground = mix(vec3(0.86, 0.85, 0.81), vec3(0.36, 0.37, 0.41), seas * 0.85) * (0.7 + rough.b * 0.3 + small.a * 0.22) + rim * 0.1;
        float ray = smoothstep(0.75, 1.0, texture2D(uTurbulence, ball * 0.8 + 0.3).g);
        float lit = smoothstep(-0.02, 0.5, dot(bumped, uLight)) * smoothstep(-0.12, 0.1, dot(n, uLight));
        col = ground * (lit * 1.25 + 0.03) + ray * lit * 0.1;
      #else
        float lit = smoothstep(-0.1, 0.6, dot(n, uLight));
        vec4 fineT = texture2D(uTurbulence, ball * vec2(1.6, 4.2) + vec2(uTime * 0.0016, 0.0));
        #if KIND == 1
          float swirl = texture2D(uTurbulence, vec2(ball.x * 0.4 + uTime * 0.0012, ball.y * 1.2)).r;
          float y = ball.y + (swirl - 0.5) * 0.03;
          float band = texture2D(uDetail, vec2(0.31, y * 0.62)).a * 0.6 + (0.5 + 0.5 * sin(y * 30.0)) * 0.4;
          col = mix(vec3(0.9, 0.74, 0.48), vec3(0.58, 0.41, 0.25), smoothstep(0.25, 0.8, band)) * (0.82 + fineT.r * 0.34);
        #elif KIND == 2
          // Jupiter: belts torn into eddies, and the Great Red Spot
          vec2 eddy = texture2D(uTurbulence, vec2(ball.x * 0.9 + uTime * 0.002, ball.y * 2.4)).rg - 0.5;
          float y = ball.y + eddy.r * 0.075 + (fineT.g - 0.5) * 0.03;
          float band = 0.5 + 0.5 * sin(y * 21.0 + 0.6), thin = 0.5 + 0.5 * sin(y * 57.0);
          col = mix(vec3(0.92, 0.82, 0.66), vec3(0.55, 0.28, 0.16), smoothstep(0.35, 0.8, band * 0.8 + thin * 0.2));
          col *= 0.78 + fineT.r * 0.42;
          vec2 spot = (ball - vec2(0.12, -0.2)) * vec2(1.0, 1.9);
          float at = length(spot + eddy * 0.05);
          col = mix(col, vec3(0.95, 0.84, 0.7), smoothstep(0.17, 0.13, at));
          col = mix(col, vec3(0.7, 0.2, 0.1) * (0.8 + 0.3 * sin(at * 90.0)), smoothstep(0.125, 0.095, at));
        #elif KIND == 3
          vec4 t = texture2D(uDetail, ball * 0.6 + 0.4), u = texture2D(uDetail, ball * 2.1);
          float dark = smoothstep(0.42, 0.62, texture2D(uTurbulence, ball * vec2(0.35, 0.6) + 0.1).r * 0.65 + t.a * 0.35);
          lit *= clamp(1.0 + dot(u.rg - 0.5 + t.rg - 0.5, uLight.xy) * 2.4, 0.4, 1.5);
          col = mix(vec3(0.8, 0.36, 0.16), vec3(0.3, 0.12, 0.07), dark) * (0.68 + t.b * 0.3 + u.a * 0.3);
          col = mix(col, vec3(0.92), smoothstep(0.82, 0.9, abs(n.y) + (u.a - 0.5) * 0.12));
        #elif KIND == 4
          col = uTint * (0.72 + fineT.r * 0.34 + 0.1 * sin(ball.y * 26.0));
          col = mix(col, vec3(1.0), smoothstep(0.66, 0.86, fineT.g) * 0.35);
        #elif KIND == 5
          vec4 t = texture2D(uDetail, ball * 1.1 + 0.6), u = texture2D(uDetail, ball * 3.3);
          lit *= clamp(1.0 + dot(u.rg - 0.5 + t.rg - 0.5, uLight.xy) * 3.2, 0.3, 1.6);
          col = vec3(0.6, 0.55, 0.5) * (0.45 + t.b * 0.5 + u.a * 0.5);
        #else
          // Venus: creamy cloud drawn out into a sideways V
          float swirl = texture2D(uTurbulence, vec2(ball.x * 0.35 + uTime * 0.001 + abs(ball.y) * 0.5, ball.y * 1.1)).r;
          col = mix(vec3(1.0, 0.93, 0.76), vec3(0.76, 0.56, 0.32), smoothstep(0.3, 0.75, swirl)) * (0.88 + fineT.r * 0.24);
        #endif
        col *= 0.45 + 0.55 * n.z; // the rim is darker, which is what makes a ball round
        col = col * (lit * 1.35 + 0.02) + mix(vec3(0.45, 0.65, 1.0), col, 0.4) * pow(1.0 - n.z, 4.0) * lit * 0.35;
      #endif
      alpha = 1.0 - smoothstep(1.0 - edge, 1.0 + edge, r);
    }
    #if KIND == 1
      // Rings: hundreds of thin ones, with a gap, passing before and behind
      vec2 t = vec2(q.x * 0.956 + q.y * 0.292, -q.x * 0.292 + q.y * 0.956);
      float ring = length(vec2(t.x, t.y / 0.27));
      float fine = texture2D(uDetail, vec2(ring * 0.9, 0.37)).b * 0.6 + texture2D(uDetail, vec2(ring * 3.1, 0.71)).b * 0.4;
      float body_ = smoothstep(1.28, 1.34, ring) * smoothstep(2.32, 2.24, ring) * (1.0 - smoothstep(0.03, 0.0, abs(ring - 1.93)) * 0.9);
      float a = body_ * (0.35 + fine * 0.75);
      if (t.y > 0.0 && r < 1.0) a = 0.0;
      // The planet's shadow lies across the far side
      float shade = t.y > 0.0 ? mix(0.18, 1.0, smoothstep(0.75, 1.15, abs(t.x + 0.35))) : 1.0;
      vec3 rc = mix(vec3(0.95, 0.85, 0.68), vec3(0.68, 0.58, 0.48), fine) * 1.25 * shade;
      col = mix(col, rc, clamp(a, 0.0, 1.0));
      alpha = max(alpha, a);
    #endif
    // By night the unlit side melts into the sky instead of cutting a black hole in it
    alpha *= mix(mix(0.3, 1.0, smoothstep(0.015, 0.14, max(col.r, max(col.g, col.b)))), 1.0, uDay);
    // A soft halo, strongest around the moon
    float halo = pow(max(0.0, 1.0 - (r - 1.0) / (SPAN - 1.0)), 4.0) * step(1.0, r) * HALO * (1.0 - uDay);
    // By day the air in front washes everything out, like the moon at noon
    col = mix(col, uAir * 0.86 + col * 0.55, uDay);
    alpha *= mix(1.0, 0.8, uDay);
    gl_FragColor = vec4(mix(vec3(0.62, 0.74, 1.0), col, alpha > 0.0 ? 1.0 : 0.0), max(alpha, halo));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function Planet({ body, mood, day, named, above }: { body: SkyBody & { id: Exclude<BodyId, "sun"> }; mood: Mood; day: number; named: boolean; above: boolean }) {
  const look = LOOKS[body.id], span = body.id === "saturn" ? 2.5 : body.id === "moon" ? 3.4 : 1.6;
  const { material, uniforms } = useShader(
    () => ({
      uniforms: { uTime, uDetail: { value: detailTexture() }, uTurbulence: { value: turbulenceTexture() }, uDay: { value: 0 }, uLight: { value: new THREE.Vector3(0, 0, 1) }, uTint: { value: new THREE.Color(look.tint ?? "#ffffff") }, uAir: { value: new THREE.Color() } },
      vertexShader: bodyVertex, fragmentShader: bodyFragment.replace("${SPAN}", span.toFixed(2)), defines: { KIND: look.kind, HALO: body.id === "moon" ? "0.34" : "0.0" }, transparent: true, depthWrite: false,
    }),
    [body.id]
  );
  const mesh = useRef<THREE.Mesh>(null);
  const [x, y, z] = direction(body.azimuth, body.elevation), [lx, ly, lz] = body.light;
  useLayoutEffect(() => {
    uniforms.uDay.value = day;
    uniforms.uAir.value.set(mood.top).lerp(new THREE.Color(mood.horizon), 0.45);
    uniforms.uLight.value.set(lx, ly, lz);
    mesh.current?.lookAt(0, 0, 0);
  }, [uniforms, day, mood, x, y, z, lx, ly, lz]);
  const d = FAR * 0.96, width = Math.tan((look.size * Math.PI) / 180) * d * 2 * span;
  return (
    <>
      <mesh ref={mesh} position={[x * d, y * d, z * d]} scale={width} material={material} renderOrder={-2} frustumCulled={false}>
        <planeGeometry args={[1, 1]} />
      </mesh>
      {named && <Name at={[x * d, y * d - Math.tan((look.size * 1.25 * Math.PI) / 180) * d * (above ? -1 : 1), z * d]} above={above} text={NAMES[body.id]} />}
    </>
  );
}

function Name({ at, text, above }: { at: Vec; text: string; above?: boolean }) {
  return (
    <Html position={at} center zIndexRange={[0, 0]} style={{ pointerEvents: "none" }}>
      <span data-testid="sky-name" className={`block whitespace-nowrap ${above ? "mb-3" : "mt-2"} text-[11px] font-semibold text-white [text-shadow:0_1px_3px_rgb(0_0_0/0.8)]`}>{text}</span>
    </Html>
  );
}

/** A meteor every ten seconds or so. */
function ShootingStars() {
  const mesh = useRef<THREE.Mesh>(null);
  const { material, uniforms } = useShader(() => ({
    uniforms: { uFade: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float uFade; varying vec2 vUv; void main() { float w = 1.0 - abs(vUv.y - 0.5) * 2.0; float a = pow(vUv.x, 3.0) * w * w; gl_FragColor = vec4(vec3(0.8, 0.9, 1.0) * a * uFade * 3.0, 1.0); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  }));
  const o = useMemo(() => ({ a: new THREE.Vector3(), b: new THREE.Vector3(), x: new THREE.Vector3(), y: new THREE.Vector3(), z: new THREE.Vector3(), m: new THREE.Matrix4() }), []);
  useFrame(({ clock }) => {
    if (!mesh.current) return;
    const n = Math.floor(clock.elapsedTime / 9), t = (clock.elapsedTime % 9) / 1.1, az = ((n * 47) % 60) - 30, el = 13 + ((n * 31) % 14);
    mesh.current.visible = t < 1;
    if (t >= 1) return;
    o.a.set(...direction(az, el)).multiplyScalar(FAR * 0.94);
    o.b.set(...direction(az + (n % 2 ? 15 : -15), el - 9)).multiplyScalar(FAR * 0.94);
    o.x.copy(o.b).sub(o.a).normalize();
    o.z.copy(o.a).normalize().negate();
    o.y.crossVectors(o.z, o.x).normalize();
    mesh.current.position.lerpVectors(o.a, o.b, t);
    mesh.current.quaternion.setFromRotationMatrix(o.m.makeBasis(o.x, o.y, o.z));
    uniforms.uFade.value = Math.sin(Math.PI * t);
  });
  return (
    <mesh ref={mesh} material={material} scale={[24, 0.55, 1]} renderOrder={-2} frustumCulled={false} visible={false}>
      <planeGeometry args={[1, 1]} />
    </mesh>
  );
}

/** Sun, moon, planets, stars and galaxy. `night` runs from 0 (day) to 1 (deep night). */
export function Heavens({ mood, bodies, night, stars, still, cloudy, cover, named }: { /** Share of high cloud; 1 is a fair day */ cover: number; mood: Mood; bodies: SkyBody[]; night: number; stars: number; still: boolean; cloudy: boolean; /** Show what is what */ named: boolean }) {
  const sun = bodies.find((b) => b.id === "sun")!;
  const [sx, sy, sz] = direction(sun.azimuth, sun.elevation);
  const gl = useThree((s) => s.gl);
  const { material, uniforms: u } = useShader(() => ({
    uniforms: { uTime, uTop: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uSun: { value: new THREE.Color() }, uSunAt: { value: new THREE.Vector3(0, 1, 0) }, uDay: { value: 1 }, uNight: { value: 0 }, uGalaxy: { value: null as THREE.Texture | null }, uTurbulence: { value: turbulenceTexture() }, uDetail: { value: detailTexture() }, uGlow: { value: new THREE.Color() }, uVeil: { value: 1 } },
    vertexShader: skyVertex, fragmentShader: skyFragment, side: THREE.BackSide, depthWrite: false,
  }));
  const dim = cloudy ? 0.35 : 1;
  /** Two names close together: the higher body carries its name on top */
  const over = (b: SkyBody) => bodies.some((o) => o.id !== b.id && o.elevation <= b.elevation && b.elevation - o.elevation < 7 && Math.abs(o.azimuth - b.azimuth) < 6);
  useLayoutEffect(() => {
    if (night > 0.01) u.uGalaxy.value = galaxyTexture(gl);
    u.uTop.value.set(mood.top);
    u.uHorizon.value.set(mood.horizon);
    u.uSun.value.set(mood.sun);
    u.uSunAt.value.set(sx, sy, sz);
    u.uGlow.value.set(mood.sun).lerp(new THREE.Color("#ffffff"), 0.45 * (1 - night)).lerp(new THREE.Color(mood.horizon), night * 0.8).multiplyScalar(THREE.MathUtils.lerp(1.05, 0.5, night) * (cloudy ? 0.6 : 1));
    u.uVeil.value = cover;
    u.uDay.value = (1 - night) * (cloudy ? 0.4 : 1);
    u.uNight.value = night * dim;
  }, [u, gl, mood, sx, sy, sz, night, cloudy, cover, dim]);
  return (
    <>
      <mesh material={material} renderOrder={-4} frustumCulled={false}>
        <sphereGeometry args={[180, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.53]} />
      </mesh>
      {night > 0.01 && <Stars night={night * dim} count={stars} />}
      {(!cloudy || named) && bodies.map((b) => (b.id !== "sun" && b.elevation > -3 ? <Planet key={b.id} body={b as SkyBody & { id: Exclude<BodyId, "sun"> }} mood={mood} day={1 - night} named={named && b.elevation > 0} above={over(b)} /> : null))}
      {named && sun.elevation > 0 && <Name at={[sx * FAR, sy * FAR + (over(sun) ? 8 : -8), sz * FAR]} text="Sun" above={over(sun)} />}
      {night > 0.6 && !still && !cloudy && <ShootingStars />}
    </>
  );
}
