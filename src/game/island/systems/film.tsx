"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { FullScreenQuad } from "three/examples/jsm/postprocessing/Pass.js";
import type { Mood } from "@/lib/island-mood";
import type { Season } from "@/lib/season";
import { useGame } from "../store";

const vertex = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/** Keeps what is brighter than paper: lamps, glints, crystals, fire. */
const brightFragment = /* glsl */ `
  uniform sampler2D uScene;
  uniform vec2 uTexel;
  varying vec2 vUv;
  void main() {
    vec3 sum = vec3(0.0);
    for (int i = 0; i < 4; i++) {
      vec2 o = (vec2(float(i & 1), float(i >> 1)) * 2.0 - 1.0) * uTexel;
      vec3 c = min(textureLod(uScene, vUv + o, 1.0).rgb, vec3(6.0));
      float l = max(c.r, max(c.g, c.b));
      sum += c * smoothstep(0.85, 1.7, l);
    }
    gl_FragColor = vec4(sum * 0.25, 1.0);
  }
`;

/**
 * GTAO: how much sky each point can see. Along two directions it finds the
 * horizon on both sides and integrates the opening between them.
 */
const aoFragment = /* glsl */ `
  uniform sampler2D uDepth;
  uniform mat4 uUnproject;
  uniform vec2 uTexel;
  uniform float uScale;
  varying vec2 vUv;
  const float PI = 3.14159265, RADIUS = 1.1;
  vec3 pointAt(vec2 uv) {
    vec4 p = uUnproject * vec4(uv * 2.0 - 1.0, textureLod(uDepth, uv, 0.0).r * 2.0 - 1.0, 1.0);
    return p.xyz / p.w;
  }
  void main() {
    vec3 P = pointAt(vUv);
    if (-P.z > 70.0) { gl_FragColor = vec4(1.0); return; }
    vec3 N = normalize(cross(dFdx(P), dFdy(P))), V = normalize(-P);
    float reach = clamp(RADIUS * uScale / -P.z, 2.0, 70.0);
    float noise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    float open_ = 0.0;
    for (int s = 0; s < 2; s++) {
      float phi = (float(s) + noise) * PI * 0.5;
      vec2 dir = vec2(cos(phi), sin(phi));
      vec3 D = vec3(dir, 0.0), side = normalize(cross(D, V)), T = cross(V, side);
      vec3 flat_ = N - side * dot(N, side);
      float len = max(length(flat_), 1e-4);
      float n = sign(dot(T, flat_)) * acos(clamp(dot(flat_, V) / len, -1.0, 1.0));
      vec2 top = vec2(-1.0);
      for (int j = 0; j < 4; j++) {
        float t = pow((float(j) + 0.3 + noise * 0.7) / 4.0, 1.5) * reach;
        vec2 o = dir * t * uTexel;
        vec3 a = pointAt(vUv - o) - P, b = pointAt(vUv + o) - P;
        vec2 d2 = vec2(dot(a, a), dot(b, b)) + 1e-5;
        vec2 seen = vec2(dot(a, V), dot(b, V)) * inversesqrt(d2);
        top = max(top, mix(vec2(-1.0), seen, clamp(1.0 - d2 / (RADIUS * RADIUS), 0.0, 1.0)));
      }
      float h0 = n + max(-acos(top.x) - n, -PI * 0.5), h1 = n + min(acos(top.y) - n, PI * 0.5);
      open_ += len * 0.25 * (2.0 * cos(n) - cos(2.0 * h0 - n) - cos(2.0 * h1 - n) + 2.0 * (h0 + h1) * sin(n));
    }
    gl_FragColor = vec4(vec3(clamp(open_ * 0.5, 0.0, 1.0)), 1.0);
  }
`;

const filmFragment = /* glsl */ `
  uniform sampler2D uScene, uBright;
  uniform sampler2D uDepth, uAo;
  uniform vec2 uTexel, uGlowTexel, uPlane; // plane = near, far
  uniform float uBloom, uFocus, uSoft, uTime, uSaturation, uContrast;
  uniform vec3 uWarm, uCool;
  varying vec2 vUv;
  #ifdef LITE
    #define TAPS 4
  #else
    #define TAPS 6
  #endif
  float distanceAt(vec2 uv) {
    float z = texture2D(uDepth, uv).r * 2.0 - 1.0;
    return 2.0 * uPlane.x * uPlane.y / (uPlane.y + uPlane.x - z * (uPlane.y - uPlane.x));
  }
  /** Smooth lookup into a blurred level: hides the square pixels of small mips */
  vec3 glowAt(float lod) {
    vec2 o = uGlowTexel * exp2(lod) * 0.75;
    #ifdef LITE
      return (textureLod(uBright, vUv + o, lod).rgb + textureLod(uBright, vUv - o, lod).rgb) * 0.5;
    #endif
    return (textureLod(uBright, vUv + o, lod).rgb + textureLod(uBright, vUv - o, lod).rgb
          + textureLod(uBright, vUv + vec2(o.x, -o.y), lod).rgb + textureLod(uBright, vUv - vec2(o.x, -o.y), lod).rgb) * 0.25;
  }
  void main() {
    // Miniature depth of field: only a slice of the world is sharp
    float blur = uSoft * smoothstep(0.24, 0.0, vUv.y) * 0.9; // only in front, so the sky stays crisp
    #ifdef DEPTH
      float d = distanceAt(vUv);
      blur = max(blur * 0.6, uSoft * smoothstep(0.22, 0.85, abs(d - uFocus) / uFocus) * (d > uFocus ? 0.45 * step(d, 110.0) : 1.0));
    #endif
    vec3 col;
    #ifdef LITE
      // FXAA: finds jagged edges and slides along them. A fraction of the cost of multisampling
      if (blur < 0.03) {
        vec3 m = texture2D(uScene, vUv).rgb;
        const vec3 LUMA = vec3(0.299, 0.587, 0.114);
        float nw = dot(texture2D(uScene, vUv + vec2(-0.6, 0.6) * uTexel).rgb, LUMA), ne = dot(texture2D(uScene, vUv + vec2(0.6, 0.6) * uTexel).rgb, LUMA);
        float sw = dot(texture2D(uScene, vUv + vec2(-0.6, -0.6) * uTexel).rgb, LUMA), se = dot(texture2D(uScene, vUv + vec2(0.6, -0.6) * uTexel).rgb, LUMA), mm = dot(m, LUMA);
        float low = min(mm, min(min(nw, ne), min(sw, se))), high = max(mm, max(max(nw, ne), max(sw, se)));
        col = m;
        if (high - low > max(0.03, high * 0.12)) {
          vec2 dir = vec2(-((nw + ne) - (sw + se)), (nw + sw) - (ne + se));
          dir = clamp(dir / (min(abs(dir.x), abs(dir.y)) + max((nw + ne + sw + se) * 0.03, 0.008)), -6.0, 6.0) * uTexel;
          vec3 near_ = (texture2D(uScene, vUv - dir / 6.0).rgb + texture2D(uScene, vUv + dir / 6.0).rgb) * 0.5;
          vec3 wide = near_ * 0.5 + (texture2D(uScene, vUv - dir * 0.5).rgb + texture2D(uScene, vUv + dir * 0.5).rgb) * 0.25;
          float l = dot(wide, LUMA);
          col = l < low || l > high ? near_ : wide;
        }
      }
    #else
      if (blur < 0.03) col = texture2D(uScene, vUv).rgb;
    #endif
    if (blur >= 0.03) {
      float lod = blur * 2.2;
      vec2 r = uTexel * blur * 5.5;
      col = textureLod(uScene, vUv, lod * 0.6).rgb * 0.2;
      for (int i = 0; i < TAPS; i++) {
        float a = float(i) * 6.2831853 / float(TAPS) + 0.4;
        col += textureLod(uScene, vUv + vec2(cos(a), sin(a)) * r, lod).rgb * (0.8 / float(TAPS));
      }
    }

    #ifdef DEPTH
      // Ambient occlusion: corners and undersides sink into soft, slightly cool shade
      vec2 h = uTexel * 1.6;
      float ao = (texture2D(uAo, vUv + h).r + texture2D(uAo, vUv - h).r + texture2D(uAo, vUv + vec2(h.x, -h.y)).r + texture2D(uAo, vUv - vec2(h.x, -h.y)).r) * 0.25;
      ao = mix(1.0, ao, 0.85 * (1.0 - blur * 0.5));
      col *= mix(vec3(0.05, 0.07, 0.12) + ao, vec3(1.0), smoothstep(0.0, 1.0, ao));
    #endif

    // Bloom, wide and soft
    col += (glowAt(0.6) * 0.5 + glowAt(2.0) * 0.32 + glowAt(3.4) * 0.22 + glowAt(4.8) * 0.16) * uBloom;

    // Colour grade: cool shadows, warm highlights, a little more life
    float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
    col *= mix(uCool, uWarm, smoothstep(0.02, 0.75, l));
    col = max(mix(vec3(l), col, uSaturation), 0.0);
    col = 0.18 * pow(col / 0.18, vec3(uContrast));
    vec2 edge = vUv - 0.5;
    col *= 1.0 - dot(edge, edge) * 0.42;

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    // Fine film grain also hides banding in the sky
    gl_FragColor.rgb += (fract(sin(dot(gl_FragCoord.xy + fract(uTime) * 61.0, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.016;
  }
`;

const GRADE: Record<Season, { warm: string; cool: string; saturation: number }> = {
  spring: { warm: "#fffaf2", cool: "#f1f6ff", saturation: 1.09 },
  summer: { warm: "#fff8ea", cool: "#eef5ff", saturation: 1.08 },
  autumn: { warm: "#fff3dd", cool: "#efeffc", saturation: 1.12 },
  winter: { warm: "#fffaf4", cool: "#e6efff", saturation: 1.08 },
};

/**
 * The film stage. The world is drawn once into an HDR picture, then two small
 * passes add bloom, miniature focus, colour grade and grain; ACES filmic tone
 * mapping comes last. Blurs read the picture's own mip levels instead of
 * running long blur chains, which is what keeps it affordable.
 */
export function Film({ mood, season, night, soft, depth, samples, scale, onUnsupported }: { scale: number; /** This device can't draw into the HDR picture */ onUnsupported: () => void; mood: Mood; season: Season; night: boolean; soft: boolean; depth: boolean; samples: number }) {
  const { gl, scene, camera, size, viewport } = useThree();
  const controls = useThree((s) => s.controls) as { target?: THREE.Vector3 } | null;
  const current = useGame((s) => s.renderScale) ?? scale;
  useLayoutEffect(() => {
    useGame.setState({ renderScale: scale });
    return () => useGame.setState({ renderScale: null });
  }, [scale]);
  const fx = useMemo(() => {
    // 32-bit HDR: half the memory traffic of the usual 64-bit format
    const hdr = { format: THREE.RGBFormat, type: THREE.UnsignedInt101111Type, internalFormat: "R11F_G11F_B10F", generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter } as const;
    const picture = new THREE.WebGLRenderTarget(4, 4, { ...hdr, samples, depthTexture: depth ? new THREE.DepthTexture(4, 4) : null });
    const bright = new THREE.WebGLRenderTarget(4, 4, { ...hdr, depthBuffer: false });
    const shade = depth ? new THREE.WebGLRenderTarget(4, 4, { depthBuffer: false }) : null;
    const pass = (fragmentShader: string, uniforms: Record<string, THREE.IUniform>, defines = {}) => new FullScreenQuad(new THREE.ShaderMaterial({ vertexShader: vertex, fragmentShader, uniforms, defines, depthTest: false, depthWrite: false }));
    const extract = pass(brightFragment, { uScene: { value: picture.texture }, uTexel: { value: new THREE.Vector2() } });
    const film = pass(
      filmFragment,
      {
        uScene: { value: picture.texture }, uBright: { value: bright.texture }, uDepth: { value: picture.depthTexture }, uAo: { value: shade?.texture ?? null }, uTexel: { value: new THREE.Vector2() }, uGlowTexel: { value: new THREE.Vector2() },
        uPlane: { value: new THREE.Vector2() }, uBloom: { value: 1 }, uFocus: { value: 25 }, uSoft: { value: 1 }, uTime: { value: 0 }, uSaturation: { value: 1 }, uContrast: { value: 1.1 }, uWarm: { value: new THREE.Color() }, uCool: { value: new THREE.Color() },
      },
      depth ? { DEPTH: "" } : { LITE: "" }
    );
    const ao = shade ? pass(aoFragment, { uDepth: { value: picture.depthTexture }, uUnproject: { value: new THREE.Matrix4() }, uTexel: { value: new THREE.Vector2() }, uScale: { value: 1 } }) : null;
    return { ao, shade, a: (ao?.material as THREE.ShaderMaterial | undefined)?.uniforms, picture, bright, extract, film, u: (film.material as THREE.ShaderMaterial).uniforms, e: (extract.material as THREE.ShaderMaterial).uniforms };
  }, [samples, depth]);

  useEffect(() => () => {
    fx.picture.depthTexture?.dispose();
    fx.picture.dispose();
    fx.bright.dispose();
    fx.shade?.dispose();
    for (const q of [fx.extract, fx.film, fx.ao]) {
      if (!q) continue;
      (q.material as THREE.Material).dispose();
      q.dispose();
    }
  }, [fx]);
  useEffect(() => {
    const w = Math.max(2, Math.floor(size.width * viewport.dpr * current)), h = Math.max(2, Math.floor(size.height * viewport.dpr * current));
    fx.picture.setSize(w, h);
    fx.bright.setSize(Math.max(2, w >> 2), Math.max(2, h >> 2));
    fx.shade?.setSize(Math.max(2, w >> 1), Math.max(2, h >> 1));
    if (fx.a) {
      fx.a.uTexel.value.set(2 / w, 2 / h);
    }
    fx.u.uTexel.value.set(1 / w, 1 / h);
    fx.e.uTexel.value.set(1 / w, 1 / h);
    fx.u.uGlowTexel.value.set(4 / w, 4 / h);
  }, [fx, size, viewport.dpr, current, camera]);
  useEffect(() => {
    const g = GRADE[season];
    fx.u.uWarm.value.set(g.warm).lerp(new THREE.Color(mood.sun), 0.1);
    fx.u.uCool.value.set(g.cool).lerp(new THREE.Color(mood.fill), 0.08);
    fx.u.uSaturation.value = g.saturation;
    fx.u.uBloom.value = night ? 1.25 : 0.7;
  }, [fx, mood, season, night]);

  const checked = useRef(false);
  // A positive priority takes over drawing from React Three Fiber
  useFrame(({ clock }) => {
    if (!useGame.getState().ready) return;
    const { near, far } = camera as THREE.PerspectiveCamera;
    fx.u.uPlane.value.set(near, far);
    fx.u.uTime.value = clock.elapsedTime;
    fx.u.uSoft.value += ((soft ? 1 : 0) - fx.u.uSoft.value) * 0.08;
    if (controls?.target) fx.u.uFocus.value = camera.position.distanceTo(controls.target);
    gl.setRenderTarget(fx.picture);
    if (!checked.current) {
      checked.current = true;
      const raw = gl.getContext();
      if (raw.checkFramebufferStatus(raw.FRAMEBUFFER) !== raw.FRAMEBUFFER_COMPLETE) {
        gl.setRenderTarget(null);
        onUnsupported(); // simpler graphics beat a black screen
        return;
      }
    }
    gl.clear();
    gl.render(scene, camera);
    if (fx.ao && fx.a) {
      fx.a.uUnproject.value.copy(camera.projectionMatrixInverse);
      fx.a.uScale.value = (fx.shade!.height / 2) * camera.projectionMatrix.elements[5];
      gl.setRenderTarget(fx.shade);
      fx.ao.render(gl);
    }
    gl.setRenderTarget(fx.bright);
    fx.extract.render(gl);
    gl.setRenderTarget(null);
    fx.film.render(gl);
  }, 1);
  return null;
}
