"use client";

import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";

/** Miniature look: the top and bottom edges fall softly out of focus. */
const SoftFocus = {
  uniforms: { tDiffuse: { value: null }, uStep: { value: 0 }, uAmount: { value: 1 } },
  vertexShader: /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uStep, uAmount;
    varying vec2 vUv;
    void main() {
      float edge = smoothstep(0.26, 0.5, abs(vUv.y - 0.47)) * uAmount;
      vec4 c = texture2D(tDiffuse, vUv) * 0.28;
      for (int i = 1; i <= 3; i++) {
        float o = float(i) * uStep * edge, w = 0.18 - float(i) * 0.03;
        c += (texture2D(tDiffuse, vUv + vec2(o * 0.6, o)) + texture2D(tDiffuse, vUv - vec2(o * 0.6, o))) * w;
      }
      gl_FragColor = c;
    }
  `,
};

/** Glow around bright things plus soft edges. Only mounted on the high tier. */
export function Glow({ night, soft }: { night: boolean; soft: boolean }) {
  const { gl, scene, camera, size, viewport } = useThree();
  const fx = useMemo(() => {
    const composer = new EffectComposer(gl, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 2 }));
    const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.4, 0.55, 1);
    const focus = new ShaderPass(SoftFocus);
    composer.addPass(new RenderPass(scene, camera));
    composer.addPass(bloom);
    composer.addPass(focus);
    composer.addPass(new OutputPass());
    return { composer, bloom, focus };
  }, [gl, scene, camera]);
  useEffect(() => () => (fx.composer.passes.forEach((p) => p.dispose()), fx.composer.dispose()), [fx]);
  useEffect(() => {
    fx.composer.setPixelRatio(viewport.dpr);
    fx.composer.setSize(size.width, size.height);
    fx.bloom.setSize((size.width * viewport.dpr) / 4, (size.height * viewport.dpr) / 4); // a quarter is plenty for a blur
    fx.focus.uniforms.uStep.value = 2.2 / size.height;
  }, [fx, size, viewport.dpr]);
  fx.bloom.strength = night ? 0.75 : 0.35;
  fx.focus.uniforms.uAmount.value = soft ? 1 : 0;
  // A positive priority takes over drawing from React Three Fiber
  useFrame((_, dt) => fx.composer.render(dt), 1);
  return null;
}
