import * as THREE from "three";

/**
 * PCSS: shadows that are crisp where something touches the ground and melt away
 * with distance, like under a real softbox. It first looks for what blocks the
 * light, then blurs by how far away that is. Only used with the "basic" shadow
 * type (the high tier), so other tiers keep the cheap hardware filter.
 */
const PCSS = /* glsl */ `
  float spin = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  float blockers = 0.0, found = 0.0;
  const float SEARCH = 0.022;
  for (int i = 0; i < 10; i++) {
    float r = sqrt((float(i) + 0.5) / 10.0), a = float(i) * 2.3999632 + spin;
    float d = textureLod(shadowMap, shadowCoord.xy + vec2(cos(a), sin(a)) * r * SEARCH, 0.0).r;
    if (d < shadowCoord.z) { blockers += d; found += 1.0; }
  }
  if (found > 0.0) {
    // Both numbers are 0-1 across an 80 unit deep, 38 unit wide light
    float gap = (shadowCoord.z - blockers / found) * 80.0;
    float width = clamp(gap * 0.09 / 38.0, 0.0007, SEARCH);
    float lit = 0.0;
    for (int i = 0; i < 18; i++) {
      float r = sqrt((float(i) + 0.5) / 18.0), a = float(i) * 2.3999632 + spin;
      lit += step(shadowCoord.z, textureLod(shadowMap, shadowCoord.xy + vec2(cos(a), sin(a)) * r * width, 0.0).r);
    }
    shadow = lit / 18.0;
  }
`;

let done = false;
export function installSoftShadows() {
  if (done) return;
  done = true;
  const chunk = THREE.ShaderChunk.shadowmap_pars_fragment;
  const from = chunk.indexOf("float depth = textureLod( shadowMap, shadowCoord.xy, 0.0 ).r;", chunk.indexOf("#else // SHADOWMAP_TYPE_BASIC"));
  const to = chunk.indexOf("#endif", from) + "#endif".length;
  // If a library update changes this code, plain shadows are kept
  if (from < 0 || to <= from) return;
  THREE.ShaderChunk.shadowmap_pars_fragment = chunk.slice(0, from) + PCSS + chunk.slice(to);
}
