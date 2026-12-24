"use client";

import { useEffect } from "react";
import { useGame } from "../store";

const KEYS: Record<string, [number, number]> = {
  KeyW: [0, -1], ArrowUp: [0, -1],
  KeyS: [0, 1], ArrowDown: [0, 1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0],
  KeyD: [1, 0], ArrowRight: [1, 0],
};

/** Keyboard → movement vector (WASD / arrows) and E/Space → interact. Ignores typing in inputs. */
export function useKeyboardInput(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const pressed = new Set<string>();
    const update = () => {
      let x = 0, z = 0;
      pressed.forEach((k) => {
        x += KEYS[k][0];
        z += KEYS[k][1];
      });
      const len = Math.hypot(x, z) || 1;
      useGame.getState().live.move = { x: x / len, z: z / len };
    };
    const typing = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      return !!t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));
    };
    const down = (e: KeyboardEvent) => {
      if (typing(e)) return;
      if (KEYS[e.code]) {
        e.preventDefault();
        pressed.add(e.code);
        update();
      } else if (e.code === "KeyE" || (e.code === "Space" && !(e.target as HTMLElement | null)?.closest?.("button, a"))) {
        // Space on a focused button must still press that button
        e.preventDefault();
        useGame.getState().live.interactRequested = true;
      }
    };
    const up = (e: KeyboardEvent) => {
      if (pressed.delete(e.code)) update();
    };
    const blur = () => {
      pressed.clear();
      update();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
      blur();
    };
  }, [enabled]);
}
