"use client";

import { useEffect, useRef } from "react";
import { useFrame, useThree } from "@react-three/fiber";
import type { Mood } from "@/lib/island-mood";

/**
 * Warm sun, cool fill (which is what turns shadows blue) and light bounced off
 * the ground. The shadow map is only redrawn for a moment after something that
 * casts shadows changes (`signature`), not every frame. Moving things use cheap
 * blob shadows instead.
 */
export function Lighting({ mood, sun, shadowMapSize, signature, studio }: { mood: Mood; studio: boolean; sun: [number, number, number]; shadowMapSize: number; signature: string }) {
  const gl = useThree((s) => s.gl);
  const refreshUntil = useRef(0);

  useEffect(() => {
    gl.shadowMap.autoUpdate = false;
    refreshUntil.current = performance.now() + 3000; // let new models mount and spring open
    return () => {
      gl.shadowMap.autoUpdate = true;
    };
  }, [gl, signature, sun, shadowMapSize]);

  useFrame(() => {
    if (performance.now() < refreshUntil.current) gl.shadowMap.needsUpdate = true;
  });

  return (
    <>
      <hemisphereLight args={[mood.fill, mood.bounce, mood.fillPower * (studio ? 0.62 : 0.95)]} />
      <directionalLight
        key={shadowMapSize}
        // Never lower than this, or shadows would stretch across the whole island
        position={sun[1] > 0 ? [sun[0], Math.max(sun[1], 9), sun[2]] : [10, 18, 10]}
        intensity={mood.sunPower}
        color={mood.sun}
        castShadow
        shadow-mapSize={[shadowMapSize, shadowMapSize]}
        shadow-camera-left={-19}
        shadow-camera-right={19}
        shadow-camera-top={19}
        shadow-camera-bottom={-19}
        shadow-camera-far={80}
        shadow-bias={-0.0004}
        shadow-normalBias={0.03}
        shadow-radius={5}
      />
    </>
  );
}
