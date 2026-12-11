"use client";

import { useEffect, useRef, useState } from "react";
import { CloudRain, Waves, Wind, Volume2, VolumeX, Radio } from "lucide-react";
import { cn } from "@/lib/utils";

type Sound = "rain" | "brown" | "ocean" | "white";

const SOUNDS: { id: Sound; label: string; icon: typeof Wind }[] = [
  { id: "rain", label: "Rain", icon: CloudRain },
  { id: "brown", label: "Brown noise", icon: Wind },
  { id: "ocean", label: "Ocean", icon: Waves },
  { id: "white", label: "White noise", icon: Radio },
];

/** Generates a looping noise buffer of the given colour. */
function noiseBuffer(ctx: AudioContext, kind: "white" | "brown" | "pink") {
  const len = ctx.sampleRate * 4;
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let last = 0, b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === "white") d[i] = w * 0.5;
      else if (kind === "brown") {
        last = (last + 0.02 * w) / 1.02;
        d[i] = last * 3.5;
      } else {
        b0 = 0.99765 * b0 + w * 0.099;
        b1 = 0.963 * b1 + w * 0.2965;
        b2 = 0.57 * b2 + w * 1.0526;
        d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.12;
      }
    }
  }
  return buf;
}

/**
 * Ambient soundscapes synthesised with the Web Audio API — no downloads, works
 * offline in the installed app, and keeps playing while the timer runs.
 */
export function AmbientSounds() {
  const [active, setActive] = useState<Sound | null>(null);
  const [volume, setVolume] = useState(0.5);
  const ctxRef = useRef<AudioContext | null>(null);
  const gainRef = useRef<GainNode | null>(null);
  const stopRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (gainRef.current && ctxRef.current) gainRef.current.gain.setTargetAtTime(volume, ctxRef.current.currentTime, 0.1);
  }, [volume]);

  useEffect(() => () => {
    stopRef.current?.();
    void ctxRef.current?.close();
  }, []);

  const play = (sound: Sound) => {
    stopRef.current?.();
    stopRef.current = null;
    if (active === sound) {
      setActive(null);
      return;
    }
    const ctx = ctxRef.current ?? new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    ctxRef.current = ctx;
    void ctx.resume();
    const master = ctx.createGain();
    master.gain.value = 0;
    master.gain.setTargetAtTime(volume, ctx.currentTime, 0.4); // fade in
    master.connect(ctx.destination);
    gainRef.current = master;

    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(ctx, sound === "white" ? "white" : sound === "brown" ? "brown" : "pink");
    src.loop = true;
    const nodes: AudioNode[] = [src];
    let lfo: OscillatorNode | null = null;

    if (sound === "rain") {
      const hp = ctx.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 800;
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 9000;
      src.connect(hp).connect(lp).connect(master);
      nodes.push(hp, lp);
    } else if (sound === "ocean") {
      const lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 1200;
      const swell = ctx.createGain();
      swell.gain.value = 0.55;
      lfo = ctx.createOscillator();
      lfo.frequency.value = 0.1; // one wave every ~10s
      const depth = ctx.createGain();
      depth.gain.value = 0.45;
      lfo.connect(depth).connect(swell.gain);
      src.connect(lp).connect(swell).connect(master);
      lfo.start();
      nodes.push(lp, swell, depth);
    } else {
      src.connect(master);
    }
    src.start();
    stopRef.current = () => {
      master.gain.setTargetAtTime(0, ctx.currentTime, 0.2);
      setTimeout(() => {
        try {
          src.stop();
          lfo?.stop();
        } catch {
          /* already stopped */
        }
        nodes.forEach((n) => n.disconnect());
        master.disconnect();
      }, 600);
    };
    setActive(sound);
  };

  return (
    <div className="rounded-2xl border bg-card p-4">
      <div className="flex items-center justify-between mb-3">
        <p className="text-sm font-semibold">Ambient sound</p>
        {active && (
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setVolume((v) => (v > 0 ? 0 : 0.5))} aria-label={volume > 0 ? "Mute" : "Unmute"} className="text-muted-foreground hover:text-foreground">
              {volume > 0 ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
            <input type="range" min={0} max={1} step={0.05} value={volume} onChange={(e) => setVolume(Number(e.target.value))} className="w-24 accent-[hsl(var(--primary))]" aria-label="Volume" />
          </div>
        )}
      </div>
      <div className="grid grid-cols-4 gap-2">
        {SOUNDS.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => play(s.id)}
            aria-pressed={active === s.id}
            className={cn(
              "relative flex flex-col items-center gap-1 py-2.5 rounded-xl border text-[11px] font-medium transition-all",
              active === s.id ? "border-primary bg-primary/10 text-primary" : "hover:bg-muted text-muted-foreground"
            )}
          >
            <s.icon className={cn("w-5 h-5", active === s.id && "animate-pulse-slow")} />
            {s.label}
            {active === s.id && <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-primary animate-pulse" />}
          </button>
        ))}
      </div>
      <p className="text-[11px] text-muted-foreground mt-2">Generated on your device — works offline. Brown noise is a favourite for deep work.</p>
    </div>
  );
}
