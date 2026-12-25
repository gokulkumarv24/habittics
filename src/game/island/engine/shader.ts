import { useEffect, useMemo } from "react";
import * as THREE from "three";

/**
 * A shader material built by hand. Always use this instead of <shaderMaterial>:
 * React Three Fiber copies the `uniforms` it is given, which cuts shared values
 * (the clock, the lamps, the mirror) loose and leaves the effect frozen.
 */
export function useShader<U extends Record<string, THREE.IUniform>>(make: () => { uniforms: U; vertexShader: string; fragmentShader: string } & Omit<THREE.ShaderMaterialParameters, "uniforms">, deps: React.DependencyList = []) {
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const material = useMemo(() => new THREE.ShaderMaterial(make()), deps);
  useEffect(() => () => material.dispose(), [material]);
  return { material, uniforms: material.uniforms as U };
}
