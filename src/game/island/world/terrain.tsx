"use client";

import { useEffect, useLayoutEffect, useMemo } from "react";
import * as THREE from "three";
import { islandHeight, noise2 } from "@/lib/island";
import type { SeasonLook } from "@/lib/season";
import { dress, SURFACE_PARS } from "../engine/surface";

/** 0-1: how worn the ground is here. Paths wind from the middle to every plant. */
export function pathAt(x: number, z: number, spots: [number, number][]): number {
  let best = 0;
  const wx = x + (noise2(x * 0.9, z * 0.9) - 0.5) * 0.9, wz = z + (noise2(x * 0.9 + 40, z * 0.9) - 0.5) * 0.9;
  for (const [sx, sz] of spots) {
    const len = sx * sx + sz * sz || 1;
    const t = Math.min(1, Math.max(0, (wx * sx + wz * sz) / len));
    const d = Math.hypot(wx - sx * t, wz - sz * t);
    best = Math.max(best, 1 - THREE.MathUtils.smoothstep(d, 0.12, 0.5));
  }
  return best;
}

/**
 * Texture splatting: every corner stores how much sand, grass, path and rock it
 * has, and the shader blends the four by the height of their own grain, so grass
 * creeps into sand and pebbles poke out of paths instead of fading softly.
 */
function splatMaterial() {
  const m = dress(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
  const uniforms = { uSand: { value: new THREE.Color() }, uPath: { value: new THREE.Color() }, uRock: { value: new THREE.Color() }, uSnow: { value: 0 } };
  const base = m.onBeforeCompile;
  m.onBeforeCompile = (shader, gl) => {
    base.call(m, shader, gl);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = `attribute vec4 splat;\nvarying vec4 vSplat;\nuniform sampler2D uDetail;\n${shader.vertexShader}`
      .replace("void main() {", "void main() {\n  vSplat = splat;")
      .replace("vec3 transformed = vec3(position);", /* glsl */ `
        vec3 transformed = vec3(position);
        // Displacement mapping: wind ripples in the sand, sunken paths, rock pushing up.
        // Kept under 6 cm, so everything standing on the ground still touches it.
        float relief = textureLod(uDetail, position.xz * 0.07, 1.0).b - 0.5;
        float dunes = sin(position.x * 2.1 + position.z * 1.3 + relief * 9.0) * 0.022 * smoothstep(0.03, 0.12, position.y);
        transformed.y += dot(splat, vec4(dunes, relief * 0.05, -0.05 + relief * 0.04, 0.05 + relief * 0.12));`);
    shader.fragmentShader = shader.fragmentShader
      .replace(SURFACE_PARS, `${SURFACE_PARS}\nuniform vec3 uSand, uPath, uRock;\nuniform float uSnow;\nvarying vec4 vSplat;\nvec4 near4, blend4;`)
      .replace("#include <color_fragment>", /* glsl */ `
        #include <color_fragment>
        vec4 fine = texture2D(uDetail, vSpot.xz * 0.31);
        vec4 wide = texture2D(uDetail, vSpot.xz * 0.083 + 0.37);
        near4 = texture2D(uDetail, vSpot.zx * 0.74 + 0.11);
        // Height blending: the layer whose grain stands highest wins
        vec4 grainOf = vec4(fine.b * 0.6, near4.b, 1.0 - fine.b, wide.b);
        blend4 = vSplat * (0.25 + grainOf);
        blend4 = max(blend4 - (max(max(blend4.x, blend4.y), max(blend4.z, blend4.w)) - 0.22), 0.0) * step(0.001, vSplat);
        blend4 /= dot(blend4, vec4(1.0)) + 1e-5;
        vec3 sandy = uSand * (0.86 + 0.2 * fine.b + 0.1 * wide.a);
        vec3 grassy = diffuseColor.rgb * mix(0.7 + 0.42 * near4.b + 0.22 * wide.a, 0.93 + 0.09 * wide.a, uSnow);
        vec4 folds = texture2D(uTurbulence, vSpot.xz * 0.24);
        vec3 worn = uPath * (0.7 + 0.42 * fine.b + 0.16 * folds.r);
        vec3 rocky = uRock * (0.62 + 0.7 * wide.b) * (1.0 - 0.45 * smoothstep(0.6, 0.95, folds.g));
        diffuseColor.rgb = sandy * blend4.x + grassy * blend4.y + worn * blend4.z + rocky * blend4.w;
        // Wet sand along the waterline is darker (and shinier, below)
        float wet = 1.0 - smoothstep(0.0, 0.2, vSpot.y + (fine.b - 0.5) * 0.08);
        diffuseColor.rgb *= 1.0 - wet * 0.32;`)
      .replace("#include <roughnessmap_fragment>", /* glsl */ `
        #include <roughnessmap_fragment>
        roughnessFactor = clamp(dot(blend4, vec4(0.9, 0.97 - 0.4 * uSnow, 0.88, 0.62)) + (fine.b - 0.5) * 0.35 - wet * 0.55, 0.12, 1.0);`)
      .replace("#include <normal_fragment_maps>", /* glsl */ `
        #include <normal_fragment_maps>
        // Normal mapping: slopes from two scales, stronger on rock and paths
        vec2 tilt = (fine.rg + near4.gr - 1.0) * dot(blend4, vec4(0.45, 0.42 - 0.15 * uSnow, 0.8, 1.3));
        normal = normalize(normal + (viewMatrix * vec4(tilt.x, 0.0, tilt.y, 0.0)).xyz);`)
      .replace("#include <emissivemap_fragment>", /* glsl */ `
        #include <emissivemap_fragment>
        // Snow crystals catching the light as you move
        if (uSnow > 0.0) {
          float spark = texture2D(uDetail, vSpot.xz * 2.9 + vViewPosition.xy * 0.012).b * near4.b;
          totalEmissiveRadiance += vec3(0.75, 0.88, 1.0) * smoothstep(0.8, 0.92, spark) * blend4.y * uSnow * 1.2 * (1.0 - uLampPower * 0.6);
        }`);
  };
  m.customProgramCacheKey = () => "splat";
  return { m, uniforms };
}

export function Terrain({ radius, look, spots }: { radius: number; look: SeasonLook; spots: [number, number][] }) {
  const { m, uniforms } = useMemo(splatMaterial, []);
  useEffect(() => () => m.dispose(), [m]);
  useLayoutEffect(() => {
    uniforms.uSand.value.set("#f0d9a4");
    uniforms.uPath.value.set(look.path);
    uniforms.uRock.value.set(look.snow ? "#c3cfdc" : "#8f8f86");
    uniforms.uSnow.value = look.snow ? 1 : 0;
  }, [look, uniforms]);

  const geometry = useMemo(() => {
    const size = radius * 2.6, seg = 100;
    const g = new THREE.PlaneGeometry(size, size, seg, seg);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(pos.count * 3), splat = new Float32Array(pos.count * 4);
    const [grass, lush, hill] = [look.grass, look.lush, look.hill].map((c) => new THREE.Color(c));
    const c = new THREE.Color(), smooth = THREE.MathUtils.smoothstep;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const h = islandHeight(x, z, radius), y = h > 0 ? h : Math.max(-2.5, h * 2.2);
      pos.setY(i, y);
      const patch = noise2(x * 0.55 + 9, z * 0.55 - 4); // broad meadow patches
      c.copy(grass).lerp(lush, smooth(patch, 0.3, 0.75)).lerp(hill, smooth(y, 1.1, 1.7) * 0.6).toArray(colors, i * 3);
      const inland = smooth(y - (patch - 0.5) * 0.14, 0.2, 0.44);
      const path = pathAt(x, z, spots) * inland;
      const rock = smooth(noise2(x * 0.6 + z * 0.35 - 20 + patch * 1.6, z * 0.6 - x * 0.35 + 13 + patch), 0.8, 0.9) * smooth(y, 0.25, 0.5) * (1 - path);
      splat.set([1 - inland, inland * (1 - path * 0.92) * (1 - rock * 0.85), path * 0.92, rock * 0.85], i * 4);
    }
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    g.setAttribute("splat", new THREE.BufferAttribute(splat, 4));
    g.computeVertexNormals();
    // The deep sea floor can't be seen: leave it out
    const index = g.index!, keep: number[] = [];
    for (let i = 0; i < index.count; i += 3) {
      const t = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
      if (t.some((v) => pos.getY(v) > -1.7)) keep.push(...t);
    }
    g.setIndex(keep);
    return g;
  }, [radius, look, spots]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  return <mesh geometry={geometry} material={m} receiveShadow />;
}
