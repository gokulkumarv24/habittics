"use client";

import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import type { skyFor } from "@/lib/island";

type SkyState = ReturnType<typeof skyFor>;

/**
 * Sun, sky fill and optimised shadows. The shadow map is only re-rendered for
 * a moment after something that casts shadows changes (`signature`), not every
 * frame — the plants barely move, so per-frame shadows would be wasted GPU work.
 * Moving things (characters, player) use cheap blob shadows instead.
 */
export function Lighting({ sky, shadowMapSize, signature }: { sky: SkyState; shadowMapSize: number; signature: string }) {
  const gl = useThree((s) => s.gl);
  const refreshUntil = useRef(0);
  const night = sky.phase === "night";

  useEffect(() => {
    gl.shadowMap.autoUpdate = false;
    refreshUntil.current = performance.now() + 1500; // let new meshes mount & grow in
    return () => {
      gl.shadowMap.autoUpdate = true;
    };
  }, [gl, signature, sky.phase, shadowMapSize]);

  useFrame(() => {
    if (performance.now() < refreshUntil.current) gl.shadowMap.needsUpdate = true;
  });

  return (
    <>
      <ambientLight intensity={sky.ambient} color={night ? "#93a5cf" : "#ffffff"} />
      <hemisphereLight args={[night ? "#7c93c9" : "#e0f2fe", night ? "#1e3a5f" : "#3f6212", night ? 0.9 : 0.45]} />
      <directionalLight
        position={sky.sun[1] > 0 ? sky.sun : [10, 18, 10]}
        intensity={sky.sunIntensity}
        color={sky.phase === "dawn" || sky.phase === "dusk" ? "#ffd1a1" : night ? "#9db4ff" : "#ffffff"}
        castShadow
        shadow-mapSize={[shadowMapSize, shadowMapSize]}
        shadow-camera-left={-20}
        shadow-camera-right={20}
        shadow-camera-top={20}
        shadow-camera-bottom={-20}
        shadow-camera-far={80}
        shadow-bias={-0.0006}
      />
    </>
  );
}
