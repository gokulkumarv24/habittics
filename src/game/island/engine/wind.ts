import * as THREE from "three";

/** One clock for all shaders, advanced by <Ticker>. */
export const uTime = { value: 0 };

/** Rolling gusts: the same wind crosses trees, grass and flowers. */
const GUST = /* glsl */ `
  uniform float uTime;
  attribute float sway;
  float gust(vec2 w) {
    return sin(uTime * 1.5 + w.x * 0.5 + w.y * 0.35) * 0.55
         + sin(uTime * 2.9 + w.x * 1.3 - w.y * 0.9) * 0.2
         + max(0.0, sin(uTime * 0.4 + w.x * 0.12 + w.y * 0.05)) * 0.6;
  }
`;

/** Makes a material bend with the wind, using each vertex's `sway` weight. */
function windy<T extends THREE.Material>(m: T, flatLight = false): T {
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uTime;
    shader.vertexShader = GUST + shader.vertexShader.replace(
      "#include <begin_vertex>",
      /* glsl */ `
      vec3 transformed = vec3(position);
      #ifdef USE_INSTANCING
        vec4 root = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
      #else
        vec4 root = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
      #endif
      float bend = gust(root.xz) * sway;
      transformed.x += bend;
      transformed.z += bend * 0.45;
      `
    );
    // Both sides of a grass blade take the light of the ground, or half of them turn black
    if (flatLight) shader.fragmentShader = shader.fragmentShader.replace("#include <normal_fragment_begin>", "#include <normal_fragment_begin>\nnormal = normalize(vNormal);");
  };
  m.customProgramCacheKey = () => `windy${flatLight}`;
  return m;
}

let foliage: THREE.MeshStandardMaterial | undefined;
let blades: THREE.MeshStandardMaterial | undefined;
let solid: THREE.MeshStandardMaterial | undefined;
/** Shared materials for merged, vertex-coloured models. */
export const foliageMaterial = () => (foliage ??= windy(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 })));
export const bladeMaterial = () => (blades ??= windy(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }), true));
export const solidMaterial = () => (solid ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }));
