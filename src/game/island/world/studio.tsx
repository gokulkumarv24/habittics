"use client";

import { Environment, Lightformer } from "@react-three/drei";
import type { Mood } from "@/lib/island-mood";

/**
 * Softbox lighting. A big warm panel (the key), a cool sky panel and a thin rim
 * are photographed once into a tiny reflection map, so everything gets the soft
 * gradients and highlights of a studio set without any extra lights per frame.
 */
export function Studio({ mood, strength }: { mood: Mood; strength: number }) {
  return (
    <Environment key={`${mood.sun}${mood.fill}`} frames={1} resolution={64} environmentIntensity={strength}>
      <color attach="background" args={[mood.bounce]} />
      <Lightformer form="rect" color={mood.sun} intensity={mood.sunPower} scale={[14, 9, 1]} position={[-9, 9, 9]} target={[0, 0, 0]} />
      <Lightformer form="rect" color={mood.fill} intensity={mood.fillPower * 0.9} scale={[24, 24, 1]} position={[0, 13, 0]} target={[0, 0, 0]} />
      <Lightformer form="rect" color={mood.horizon} intensity={1.6} scale={[16, 3, 1]} position={[6, 3, -12]} target={[0, 0, 0]} />
    </Environment>
  );
}
