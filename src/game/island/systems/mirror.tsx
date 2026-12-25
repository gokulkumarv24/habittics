"use client";

import { useEffect, useMemo } from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { useGame } from "../store";

const LEVEL = 0.02;
/** What the sea shader needs to look up its reflection. */
export const uMirror = { value: null as THREE.Texture | null };
export const uMirrorOn = { value: 0 };
export const uMirrorMatrix = { value: new THREE.Matrix4() };
/** Marks things the mirror should skip (the sea itself, mist, light beams). */
export const NO_MIRROR = 3;

/**
 * Planar reflection: the island is drawn once more, upside down, from a camera
 * mirrored below the waterline, at a third of the size. High tier only.
 */
export function Mirror() {
  const { gl, scene, size } = useThree();
  const o = useMemo(
    () => ({
      target: new THREE.WebGLRenderTarget(4, 4, { type: THREE.UnsignedInt101111Type, format: THREE.RGBFormat, internalFormat: "R11F_G11F_B10F", minFilter: THREE.LinearFilter }),
      camera: new THREE.PerspectiveCamera(), at: new THREE.Vector3(), look: new THREE.Vector3(), plane: new THREE.Plane(), clip: new THREE.Vector4(), q: new THREE.Vector4(), bias: new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1),
    }),
    []
  );
  useEffect(() => {
    o.target.setSize(Math.max(2, Math.round(size.width / 2.5)), Math.max(2, Math.round(size.height / 2.5)));
  }, [o, size]);
  useEffect(() => {
    uMirror.value = o.target.texture;
    uMirrorOn.value = 1;
    return () => {
      uMirrorOn.value = 0;
      uMirror.value = null;
      o.target.dispose();
    };
  }, [o]);
  useFrame(({ camera }) => {
    if (!useGame.getState().ready) return;
    const c = camera as THREE.PerspectiveCamera, m = o.camera;
    c.getWorldPosition(o.at);
    c.getWorldDirection(o.look);
    m.position.set(o.at.x, 2 * LEVEL - o.at.y, o.at.z);
    m.up.set(0, -1, 0);
    m.lookAt(o.at.x + o.look.x, 2 * LEVEL - o.at.y - o.look.y, o.at.z + o.look.z);
    m.layers.set(0);
    m.updateMatrixWorld();
    m.projectionMatrix.copy(c.projectionMatrix);
    uMirrorMatrix.value.copy(o.bias).multiply(m.projectionMatrix).multiply(m.matrixWorldInverse);
    // Bend the near plane onto the water, so nothing below the surface shows up
    o.plane.set(new THREE.Vector3(0, 1, 0), -LEVEL).applyMatrix4(m.matrixWorldInverse);
    o.clip.set(o.plane.normal.x, o.plane.normal.y, o.plane.normal.z, o.plane.constant);
    const e = m.projectionMatrix.elements;
    o.q.set((Math.sign(o.clip.x) + e[8]) / e[0], (Math.sign(o.clip.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]);
    o.clip.multiplyScalar(2 / o.clip.dot(o.q));
    e[2] = o.clip.x;
    e[6] = o.clip.y;
    e[10] = o.clip.z + 1;
    e[14] = o.clip.w;
    m.projectionMatrixInverse.copy(m.projectionMatrix).invert();
    gl.setRenderTarget(o.target);
    gl.clear();
    gl.render(scene, m);
    gl.setRenderTarget(null);
  }, 0.5); // after everything has moved, before the film stage draws
  return null;
}
