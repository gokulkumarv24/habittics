import { getDecor } from "@/lib/island-decor";
import { MAX_LAMPS, uLampPower, uLamps } from "../engine/surface";
import type { Vent } from "../world/vapour";
import { ground, lanternSpots, lighthouseSpot } from "./landmarks";

export interface PropSpot {
  item: string;
  x: number;
  z: number;
  rot: number;
}

const turned = (p: PropSpot, dx: number, dz: number) => [p.x + Math.cos(p.rot) * dx + Math.sin(p.rot) * dz, p.z - Math.sin(p.rot) * dx + Math.cos(p.rot) * dz] as const;

/** Practical lights: everything on the island that would really shine, lights its surroundings. */
export function setLamps(o: { radius: number; props: PropSpot[]; lanterns: boolean; lighthouse: boolean; power: number }) {
  const list: [number, number, number, number][] = [];
  for (const p of o.props) {
    const y = ground(p.x, p.z, o.radius);
    if (p.item === "campfire") list.push([p.x, y + 0.5, p.z, 3.4]);
    if (p.item === "house") for (const dx of [-0.45, 0.45]) { const [x, z] = turned(p, dx, 1.2); list.push([x, y + 0.3, z, 1.35]); }
  }
  if (o.lanterns) for (const [x, z] of lanternSpots(o.radius)) list.push([x, ground(x, z, o.radius) + 0.8, z, 2.5]);
  if (o.lighthouse) { const [x, z] = lighthouseSpot(o.radius); list.push([x, ground(x, z, o.radius) + 2.4, z, 4]); }
  uLamps.value.forEach((v, i) => (list[i] ? v.set(...list[i]) : v.set(0, -99, 0, 1)));
  uLampPower.value = o.power;
  return Math.min(list.length, MAX_LAMPS);
}

/** Chimneys, fires and warm water let off smoke and steam. */
export function ventsOf(o: { radius: number; props: PropSpot[]; cold: boolean; warmWater: { x: number; z: number }[] }): Vent[] {
  const out: Vent[] = [];
  for (const p of o.props) {
    if (!getDecor(p.item)) continue;
    const y = ground(p.x, p.z, o.radius);
    if (p.item === "campfire") out.push({ x: p.x, y: y + 0.55, z: p.z, kind: "smoke", size: 0.55 }, { x: p.x, y: y + 0.3, z: p.z, kind: "embers", size: 0.9 }, { x: p.x, y: y + 0.24, z: p.z, kind: "flame", size: 0.95 });
    if (p.item === "house") { const [x, z] = turned(p, 0.4, -0.15); out.push({ x, y: y + 1.75, z, kind: "smoke", size: 0.6 }); }
    if (p.item === "fountain") out.push({ x: p.x, y: y + 0.8, z: p.z, kind: "steam", size: 0.4 });
    if (p.item === "pond" && o.cold) out.push({ x: p.x, y: y + 0.1, z: p.z, kind: "steam", size: 0.8 });
  }
  if (o.cold) for (const w of o.warmWater) out.push({ x: w.x, y: ground(w.x, w.z, o.radius) + 0.15, z: w.z, kind: "steam", size: 0.7 });
  return out;
}
