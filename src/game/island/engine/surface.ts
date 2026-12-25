import * as THREE from "three";
import { leafMask } from "../entities/fractal";
import { fernMask, needleMask, weedMask } from "../entities/masks";
import { detailTexture, turbulenceTexture } from "./textures";

/** One clock for all shaders, advanced by <Ticker>. */
export const uTime = { value: 0 };

export const MAX_LAMPS = 14;
/** Practical lights: lanterns, windows and fires, shared by every surface shader. */
export const uLamps = { value: Array.from({ length: MAX_LAMPS }, () => new THREE.Vector4(0, -99, 0, 1)) };
export const uLampPower = { value: 0 };
/** Softbox without reflections: colour and direction (world space) of a big soft key */
export const uKey = { value: new THREE.Color(0, 0, 0) };
export const uKeyDir = { value: new THREE.Vector3(-0.35, 0.45, 0.82).normalize() };
/** Strength of the cloud shadows drifting over the land */
export const uCloudShade = { value: 0 };
/** Light bounced between things, baked by world/gi.ts */
export const uGi = { value: null as THREE.Texture | null };
export const uGiSize = { value: 1e6 };
export const uGiLight = { value: new THREE.Color(0, 0, 0) };
export const uGround = { value: new THREE.Color(0, 0, 0) };
/** The sun, for light shining through leaves */
export const uSunDir = { value: new THREE.Vector3(0, 1, 0) };
export const uSunColor = { value: new THREE.Color(0, 0, 0) };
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
  uniform vec3 uKey, uKeyDir, uGround, uGiLight, uSunDir, uSunColor;
  uniform sampler2D uDetail, uTurbulence;
  varying vec3 vSpot;
  varying vec4 vGi;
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
  /** Subsurface scattering: how easily light passes through (0-1) */
  sss?: number;
  /** Lighter, worn edges; needs a unit box, or a unit cylinder/taper */
  wear?: "box" | "round";
  /** Dark cracks from the turbulence texture */
  veins?: boolean;
}

/**
 * Gives a standard material its finish: fine bumps, uneven roughness, light from
 * lamps and drifting cloud shadows. Models have no texture coordinates, so the
 * detail is projected from the side each face points to.
 */
export function dress<T extends THREE.MeshStandardMaterial>(m: T, s: Surface = {}): T {
  const { wind = false, flatLight = false, bump = 0, rough = 0, scale = 1.4, sss = 0, wear, veins = false } = s;
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { uTime, uLamps, uLampPower, uCloudShade, uKey, uKeyDir, uGi, uGiSize, uGiLight, uGround, uSunDir, uSunColor, uTurbulence: { value: turbulenceTexture() }, uDetail: { value: uDetail.value } });
    shader.vertexShader = `uniform float uTime, uGiSize;\nuniform sampler2D uGi;\nvarying vec4 vGi;\n${wear ? "varying vec3 vRim;\n" : ""}varying vec3 vSpot;\n${LAMP_PARS}\n${bump ? "varying vec3 vGrain, vFace;\n" : ""}${wind ? GUST : ""}` + shader.vertexShader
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
        vGi = textureLod(uGi, vSpot.xz / uGiSize + 0.5, 0.0);
        ${wear ? `
          // Distance to each face in real units, so a long plank wears as evenly as a post
          vec3 span = vec3(length(place[0].xyz), length(place[1].xyz), length(place[2].xyz));
          vRim = ${wear === "box" ? "(0.5 - abs(position)) * span" : "vec3((1.0 - length(position.xz)) * span.x, (0.5 - abs(position.y)) * span.y, 9.0)"};` : ""}
        `
      );
    shader.fragmentShader = `${SURFACE_PARS}\n${wear ? "varying vec3 vRim;\n" : ""}${bump ? "varying vec3 vGrain, vFace;\n" : ""}` + shader.fragmentShader
      .replace("#include <color_fragment>", `#include <color_fragment>\ndiffuseColor.rgb *= cloudShade(vSpot.xz) * mix(1.0, vGi.a, 0.75 / (1.0 + max(0.0, vSpot.y - 0.8) * 1.6));`)
      .replace("#include <roughnessmap_fragment>", `#include <roughnessmap_fragment>
        ${bump ? `
          vec3 side = abs(vFace);
          vec2 grainUv = (side.y > side.x && side.y > side.z ? vGrain.xz : side.x > side.z ? vGrain.zy : vGrain.xy) * ${scale.toFixed(2)};
          float grain = texture2D(uDetail, grainUv).b;
          roughnessFactor = clamp(roughnessFactor + (grain - 0.5) * ${rough.toFixed(2)}, 0.08, 1.0);
          diffuseColor.rgb *= 0.92 + grain * 0.16;
          ${wear ? `
            float corner = max(min(vRim.x, vRim.y), min(max(vRim.x, vRim.y), vRim.z)); // near two faces at once
            float worn = (1.0 - smoothstep(0.004, 0.034, corner + (grain - 0.55) * 0.05)) * 0.8;
            diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.3 + 0.075, worn);
            roughnessFactor = min(1.0, roughnessFactor + worn * 0.12);` : ""}
          ${veins ? `
            vec4 folds = texture2D(uTurbulence, grainUv * 0.6);
            diffuseColor.rgb *= (1.0 - 0.42 * smoothstep(0.62, 0.95, folds.g)) * (0.88 + 0.24 * folds.r);
            grain = grain * 0.7 - 0.3 * smoothstep(0.6, 0.95, folds.g);` : ""}` : ""}`)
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
        totalEmissiveRadiance += diffuseColor.rgb * uKey * wrap * wrap;
        // Global illumination: the ground lights undersides, neighbours lend their colour
        float below = 0.5 - 0.5 * inverseTransformDirection(normal, viewMatrix).y;
        float lowDown = 1.0 / (1.0 + max(0.0, vSpot.y - 0.6) * 0.9);
        totalEmissiveRadiance += diffuseColor.rgb * uGiLight * (uGround * below * 0.75 * lowDown + vGi.rgb * (0.4 + 0.6 * below) * lowDown);
        ${sss ? `
          // Subsurface scattering: sun behind a leaf comes through, tinted by it
          vec3 sunV = normalize((viewMatrix * vec4(uSunDir, 0.0)).xyz);
          float through = pow(clamp(dot(normalize(vViewPosition), -normalize(sunV + normal * 0.3)), 0.0, 1.0), 3.0);
          float soft_ = clamp(0.5 - 0.5 * dot(normal, sunV), 0.0, 1.0);
          totalEmissiveRadiance += diffuseColor.rgb * (0.45 + diffuseColor.rgb) * uSunColor * (through * 1.5 + soft_ * soft_ * 0.35) * ${sss.toFixed(2)};` : ""}`);
  };
  const key = `surface|${wind}|${flatLight}|${bump}|${rough}|${scale}|${sss}|${wear}|${veins}`;
  m.customProgramCacheKey = () => key;
  return m;
}

const once = <T>(make: () => T) => {
  let v: T | undefined;
  return () => (v ??= make());
};
const standard = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ vertexColors: true, ...o });

/** Shared materials for merged, vertex-coloured models. */
export const foliageMaterial = once(() => dress(standard({ roughness: 0.78 }), { wind: true, bump: 0.02, rough: 0.45, scale: 0.9, sss: 0.4 }));
/** Leaf cards: the mask cuts the outline, so there is no blending to sort. */
export const leafMaterial = once(() => dress(standard({ roughness: 0.7, map: leafMask(), alphaTest: 0.42, side: THREE.DoubleSide }), { wind: true, flatLight: true, sss: 0.8 }));
const cards = (mask: () => THREE.Texture, cut: number, sss: number) => once(() => dress(standard({ roughness: 0.8, map: mask(), alphaTest: cut, side: THREE.DoubleSide }), { wind: true, flatLight: true, sss }));
export const fernMaterial = cards(fernMask, 0.35, 0.7);
export const needleMaterial = cards(needleMask, 0.3, 0.35);
export const weedMaterial = cards(weedMask, 0.3, 0.7);
export const bladeMaterial = once(() => dress(standard({ roughness: 0.95, side: THREE.DoubleSide }), { wind: true, flatLight: true, sss: 0.6 }));
export const stoneMaterial = once(() => dress(standard({ roughness: 0.8 }), { bump: 0.05, rough: 0.6, scale: 0.4, veins: true }));
export const solidMaterial = once(() => dress(standard({ roughness: 0.62 }), { sss: 0.18 }));
