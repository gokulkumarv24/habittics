"use client";

import { useEffect, useRef } from "react";
import { useGame } from "../store";

const R = 44;

/** Virtual joystick for touch screens; writes straight to the game's input vector. */
export function Joystick() {
  const base = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLDivElement>(null);
  const active = useRef<number | null>(null);

  const set = (dx: number, dy: number) => {
    const len = Math.hypot(dx, dy);
    const k = len > R ? R / len : 1;
    if (knob.current) knob.current.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
    useGame.getState().live.move = { x: (dx * k) / R, z: (dy * k) / R };
  };
  const track = (e: React.PointerEvent) => {
    const r = base.current!.getBoundingClientRect();
    set(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2);
  };
  const release = () => {
    active.current = null;
    set(0, 0);
  };
  useEffect(() => () => void (useGame.getState().live.move = { x: 0, z: 0 }), []);

  return (
    <div
      ref={base}
      data-testid="joystick"
      aria-hidden="true"
      onPointerDown={(e) => {
        active.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        track(e);
      }}
      onPointerMove={(e) => active.current === e.pointerId && track(e)}
      onPointerUp={release}
      onPointerCancel={release}
      className="pointer-events-auto w-28 h-28 rounded-full bg-black/20 border-2 border-white/40 backdrop-blur-sm flex items-center justify-center"
      style={{ touchAction: "none" }}
    >
      <div ref={knob} className="w-12 h-12 rounded-full bg-white/85 shadow-lg pointer-events-none" />
    </div>
  );
}
