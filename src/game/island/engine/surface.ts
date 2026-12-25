import * as THREE from "three";
import { leafMask } from "../entities/fractal";
import { detailTexture } from "./textures";

/** One clock for all shaders, advanced by <Ticker>. */
export const uTime = { value: 0 };

export const MAX_LAMPS = 14;
/** Practical lights: lanterns, windows and fires, shared by every surface shader. */
export const uLamps = { value: Array.from({ length: MAX_LAMPS }, () => new THREE.Vector4(0, -99, 0, 1)) };
export const uLampPower = { value: 0 };
/** Softbox without reflections: colour and direction (world space) of a big soft key */
export const uKey = { value: new THREE.Color(0, 0, 0) };
export const uKeyDir = { value: new THREE.Vector3(-0.6, 0.6, 0.6).normalize() };
/** Strength of the cloud shadows drifting over the land */
export const uCloudShade = { value: 0 };
const uDetail = { get value() { return detailTexture(); } };

/** Rolling gusts: the same wind crosses trees, grass and flowers. */
const GUST = /* glsl */ `
  attribute float sway;
  float gust(vec2 w) {
    return sin(uTime * 1.5 + w.x * 0.5 + w.y * 0.35) * 0.55
         + sin(uTime * 2.9 + w.x * 1.3 - w.y * 0.9) * 0.2
         + max(0.0, sin(uTime * 0.4 + w.x * 0.12 + w.y * 0.05)) * 0.6;
  }
`;

/** Lamp light changes slowly, so it is worked out per corner and not per pixel. */
const LAMP_PARS = /* glsl */ `
  uniform float uLampPower;
  uniform vec4 uLamps[${MAX_LAMPS}];
  varying float vLampLight;
  /** Warm pools around lamps and fires, flickering a little */
  float lampLight(vec3 p) {
    float sum = 0.0;
    if (uLampPower > 0.0) for (int i = 0; i < ${MAX_LAMPS}; i++) {
      vec3 d = uLamps[i].xyz - p;
      float r = uLamps[i].w;
      float a = max(0.0, 1.0 - dot(d, d) / (r * r));
      sum += a * a * (0.92 + 0.08 * sin(uTime * 7.0 + float(i) * 2.3));
    }
    return min(sum, 1.4) * uLampPower;
  }
`;

export const SURFACE_PARS = /* glsl */ `
  uniform float uTime, uLampPower, uCloudShade;
  uniform vec3 uKey, uKeyDir;
  uniform sampler2D uDetail;
  varying vec3 vSpot;
  varying float vLampLight;
  float cloudShade(vec2 p) {
    return 1.0 - uCloudShade * smoothstep(0.5, 0.78, texture2D(uDetail, p * 0.011 + vec2(uTime * 0.0035, uTime * 0.0012)).a);
  }
`;
const LAMP_COLOR = "vec3(1.0, 0.56, 0.22)";

export interface Surface {
  /** Bends with the wind, using the `sway` attribute */
  wind?: boolean;
  /** Lit from above on both sides (grass) */
  flatLight?: boolean;
  /** Bump mapping strength; 0 skips the texture lookup */
  bump?: number;
  /** How much roughness varies across the surface */
  rough?: number;
  /** Texture repeats per unit */
  scale?: number;
}

/**
 * Gives a standard material its finish: fine bumps, uneven roughness, light from
 * lamps and drifting cloud shadows. Models have no texture coordinates, so the
 * detail is projected from the side each face points to.
 */
export function dress<T extends THREE.MeshStandardMaterial>(m: T, s: Surface = {}): T {
  const { wind = false, flatLight = false, bump = 0, rough = 0, scale = 1.4 } = s;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uTime, uLamps, uLampPower, uCloudShade, uKey, uKeyDir, uDetail: { value: uDetail.value } });
    shader.vertexShader = `uniform float uTime;\nvarying vec3 vSpot;\n${LAMP_PARS}\n${bump ? "varying vec3 vGrain, vFace;\n" : ""}${wind ? GUST : ""}` + shader.vertexShader
      .replace(
        "#include <begin_vertex>",
        /* glsl */ `
        vec3 transformed = vec3(position);
        ${bump ? "vGrain = position; vFace = normal;" : ""}
        #ifdef USE_INSTANCING
          mat4 place = modelMatrix * instanceMatrix;
        #else
          mat4 place = modelMatrix;
        #endif
        ${wind ? `
          vec4 root = place * vec4(0.0, 0.0, 0.0, 1.0);
          float bend = gust(root.xz) * sway;
          transformed.x += bend;
          transformed.z += bend * 0.45;` : ""}
        vSpot = (place * vec4(transformed, 1.0)).xyz;
        vLampLight = lampLight(vSpot);
        `
      );
    shader.fragmentShader = `${SURFACE_PARS}\n${bump ? "varying vec3 vGrain, vFace;\n" : ""}` + shader.fragmentShader
      .replace("#include <color_fragment>", `#include <color_fragment>\ndiffuseColor.rgb *= cloudShade(vSpot.xz);`)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
        ${bump ? `
          vec3 side = abs(vFace);
          vec2 grainUv = (side.y > side.x && side.y > side.z ? vGrain.xz : side.x > side.z ? vGrain.zy : vGrain.xy) * ${scale.toFixed(2)};
          float grain = texture2D(uDetail, grainUv).b;
          roughnessFactor = clamp(roughnessFactor + (grain - 0.5) * ${rough.toFixed(2)}, 0.08, 1.0);
          diffuseColor.rgb *= 0.92 + grain * 0.16;` : ""}`)
      .replace("#include <normal_fragment_begin>", `#include <normal_fragment_begin>${flatLight ? "\nnormal = normalize(vNormal);" : ""}`)
      .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
        ${bump ? `
          // Bump mapping: tilt the surface along the slope of the grain
          vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
          vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
          float det = dot(sx, r1);
          // Fades out before the grain gets smaller than a pixel, which would sparkle
          vec2 dh = vec2(dFdx(grain), dFdy(grain)) * ${bump.toFixed(3)} * (1.0 - smoothstep(0.01, 0.05, length(fwidth(grainUv))));
          normal = normalize(abs(det) * normal - sign(det) * (dh.x * r1 + dh.y * r2));` : ""}`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * ${LAMP_COLOR} * vLampLight;
        // Light from a large panel wraps far around a shape
        float wrap = dot(normal, (viewMatrix * vec4(uKeyDir, 0.0)).xyz) * 0.5 + 0.5;
        totalEmissiveRadiance += diffuseColor.rgb * uKey * wrap * wrap;`);
  };
  const key = `surface|${wind}|${flatLight}|${bump}|${rough}|${scale}`;
  m.customProgramCacheKey = () => key;
  return m;
}

const once = <T>(make: () => T) => {
  let v: T | undefined;
  return () => (v ??= make());
};
const standard = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ vertexColors: true, ...o });

/** Shared materials for merged, vertex-coloured models. */
export const foliageMaterial = once(() => dress(standard({ roughness: 0.78 }), { wind: true, bump: 0.02, rough: 0.45, scale: 0.9 }));
/** Leaf cards: the mask cuts the outline, so there is no blending to sort. */
export const leafMaterial = once(() => dress(standard({ roughness: 0.7, map: leafMask(), alphaTest: 0.42, side: THREE.DoubleSide }), { wind: true, flatLight: true }));
export const bladeMaterial = once(() => dress(standard({ roughness: 0.95, side: THREE.DoubleSide }), { wind: true, flatLight: true }));
export const stoneMaterial = once(() => dress(standard({ roughness: 0.8 }), { bump: 0.05, rough: 0.6, scale: 0.4 }));
export const solidMaterial = once(() => dress(standard({ roughness: 0.62 }), {}));
