"use client";

import { useEffect, useRef } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { useGame } from "../store";

const LONGEST = 12_000;

/**
 * Prepares every shader before the first picture. The browser does that in the
 * background and side by side, so the page stays awake while it waits. Drawing
 * straight away would build them one after another with the page frozen.
 */
export function WarmUp({ film }: { /** The world is drawn into a picture first, which needs other shaders than the screen */ film: boolean }) {
  const { gl, scene, camera } = useThree();
  const ready = useGame((s) => s.ready);
  const frames = useRef(0);
  useEffect(() => {
    const id = setTimeout(() => useGame.setState({ ready: true }), LONGEST); // never leave anyone waiting for good
    return () => {
      clearTimeout(id);
      useGame.setState({ ready: false });
    };
  }, []);
  // A positive priority keeps React Three Fiber from drawing meanwhile
  useFrame(() => {
    if (ready || ++frames.current !== 3) return; // by now light, sky and surroundings are in place
    const target = film ? new THREE.WebGLRenderTarget(4, 4) : null, done = () => (target?.dispose(), useGame.setState({ ready: true }));
    gl.setRenderTarget(target);
    const waiting = gl.compileAsync(scene, camera);
    gl.setRenderTarget(null);
    waiting.then(done, done);
  }, ready ? 0 : 2);
  return null;
}
