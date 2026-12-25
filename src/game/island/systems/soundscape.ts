"use client";

import { useEffect, useState } from "react";
import { noiseBuffer } from "@/lib/audio/noise";

export interface SoundScene {
  rain: boolean;
  night: boolean;
  winter: boolean;
}

const KEY = "habitflow:island-sound";

/**
 * Island audio, synthesised with the Web Audio API: no files to download, and it
 * works offline. Off until switched on; browsers also need a tap or key press
 * before any sound may start.
 */
class Soundscape {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private layers: Partial<Record<"sea" | "rain" | "crickets", GainNode>> = {};
  private short: AudioBuffer | null = null;
  private birds: ReturnType<typeof setTimeout> | undefined;
  private scene: SoundScene = { rain: false, night: false, winter: false };

  get running() {
    return this.ctx?.state === "running";
  }

  start() {
    if (this.ctx) return void this.ctx.resume();
    const ctx = (this.ctx = new AudioContext());
    this.master = new GainNode(ctx, { gain: 0 });
    this.master.connect(ctx.destination);
    this.master.gain.setTargetAtTime(0.55, ctx.currentTime, 0.6);

    const loop = (kind: "white" | "pink" | "brown", type: BiquadFilterType, frequency: number) => {
      const src = new AudioBufferSourceNode(ctx, { buffer: noiseBuffer(ctx, kind), loop: true });
      const out = new GainNode(ctx, { gain: 0 });
      src.connect(new BiquadFilterNode(ctx, { type, frequency })).connect(out).connect(this.master);
      src.start();
      return out;
    };
    // Sea: filtered noise swelling about every ten seconds
    const sea = (this.layers.sea = loop("pink", "lowpass", 700));
    const swell = new OscillatorNode(ctx, { frequency: 0.1 });
    swell.connect(new GainNode(ctx, { gain: 0.12 })).connect(sea.gain);
    swell.start();
    this.layers.rain = loop("pink", "highpass", 1200);
    // Crickets: a high tone chopped into quick chirps
    const crickets = (this.layers.crickets = new GainNode(ctx, { gain: 0 }));
    const chop = new GainNode(ctx, { gain: 0.5 });
    const tone = new OscillatorNode(ctx, { frequency: 4300 });
    const rate = new OscillatorNode(ctx, { type: "square", frequency: 14 });
    rate.connect(new GainNode(ctx, { gain: 0.5 })).connect(chop.gain);
    tone.connect(chop).connect(crickets).connect(this.master);
    tone.start();
    rate.start();
    this.short = noiseBuffer(ctx, "white");
    this.apply();
    this.scheduleBird();
  }

  /** Fades out, then releases the audio device. */
  stop() {
    clearTimeout(this.birds);
    const ctx = this.ctx;
    this.ctx = null;
    this.layers = {};
    if (!ctx) return;
    this.master.gain.setTargetAtTime(0, ctx.currentTime, 0.12);
    setTimeout(() => void ctx.close(), 500);
  }

  pause(hidden: boolean) {
    if (hidden) void this.ctx?.suspend();
    else void this.ctx?.resume();
  }

  setScene(scene: SoundScene) {
    this.scene = scene;
    this.apply();
  }

  private apply() {
    if (!this.ctx) return;
    const to = (k: keyof typeof this.layers, v: number) => this.layers[k]?.gain.setTargetAtTime(v, this.ctx!.currentTime, 1.2);
    to("sea", 0.3);
    to("rain", this.scene.rain ? 0.35 : 0);
    to("crickets", this.scene.night && !this.scene.rain && !this.scene.winter ? 0.012 : 0);
  }

  private scheduleBird() {
    this.birds = setTimeout(() => {
      if (this.running && !this.scene.night && !this.scene.rain && !this.scene.winter) {
        const base = 2200 + Math.random() * 1400;
        for (let i = 0, n = 2 + Math.floor(Math.random() * 3); i < n; i++) this.chirp(base * (1 + Math.random() * 0.15), i * 0.16);
      }
      this.scheduleBird();
    }, 2500 + Math.random() * 6000);
  }

  private chirp(freq: number, delay: number) {
    const ctx = this.ctx!, t = ctx.currentTime + delay;
    const osc = new OscillatorNode(ctx, { frequency: freq });
    const env = new GainNode(ctx, { gain: 0 });
    osc.frequency.exponentialRampToValueAtTime(freq * 1.35, t + 0.05);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.9, t + 0.12);
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(0.05, t + 0.02);
    env.gain.exponentialRampToValueAtTime(0.0005, t + 0.13);
    osc.connect(env).connect(this.master);
    osc.start(t);
    osc.stop(t + 0.15);
  }

  private burst(type: BiquadFilterType, from: number, to: number, seconds: number, volume: number) {
    const ctx = this.ctx!, t = ctx.currentTime;
    const src = new AudioBufferSourceNode(ctx, { buffer: this.short });
    const filter = new BiquadFilterNode(ctx, { type, frequency: from, Q: 1.2 });
    const env = new GainNode(ctx, { gain: volume });
    filter.frequency.exponentialRampToValueAtTime(to, t + seconds);
    env.gain.exponentialRampToValueAtTime(0.0008, t + seconds);
    src.connect(filter).connect(env).connect(this.master);
    src.start(t, Math.random() * 3, seconds);
  }

  splash() {
    if (!this.running) return;
    this.burst("bandpass", 2600, 500, 0.55, 0.5);
    [0.08, 0.17, 0.3].forEach((d, i) => this.chirp(700 + i * 260, d)); // droplets
  }

  step() {
    if (this.running) this.burst("lowpass", this.scene.winter ? 1400 : 700, 160, 0.09, 0.32);
  }
}

export const soundscape = new Soundscape();

/** On/off preference, tied to the page being open and visible. */
export function useSoundscape(scene: SoundScene) {
  const [on, setOn] = useState(() => localStorage.getItem(KEY) === "1");
  const { rain, night, winter } = scene;
  useEffect(() => soundscape.setScene({ rain, night, winter }), [rain, night, winter]);
  useEffect(() => {
    if (!on) return;
    soundscape.start();
    // A remembered "on" still needs one interaction before the browser allows audio
    const wake = () => soundscape.start();
    const vis = () => soundscape.pause(document.visibilityState === "hidden");
    window.addEventListener("pointerdown", wake);
    window.addEventListener("keydown", wake);
    document.addEventListener("visibilitychange", vis);
    return () => {
      window.removeEventListener("pointerdown", wake);
      window.removeEventListener("keydown", wake);
      document.removeEventListener("visibilitychange", vis);
      soundscape.stop();
    };
  }, [on]);
  const toggle = () => {
    localStorage.setItem(KEY, on ? "0" : "1");
    setOn(!on);
  };
  return [on, toggle] as const;
}
