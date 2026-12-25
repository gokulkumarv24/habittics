"use client";

import { useEffect } from "react";
import { Canvas, useThree } from "@react-three/fiber";
import { PineTree } from "@/game/island/entities/pines";

/** Draws only when the growth changes, so a long session costs almost no battery. */
function Redraw({ growth }: { growth: number }) {
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => invalidate(), [growth, invalidate]);
  return null;
}

export default function FocusTree({ growth }: { growth: number }) {
  return (
    <Canvas frameloop="demand" dpr={[1, 1.5]} camera={{ position: [0, 1.25, 3.4], fov: 34 }} onCreated={({ camera }) => camera.lookAt(0, 0.72, 0)} aria-hidden="true">
      <ambientLight intensity={1.1} />
      <directionalLight position={[3, 5, 4]} intensity={2.2} />
      <PineTree growth={growth} />
      <Redraw growth={growth} />
    </Canvas>
  );
}
