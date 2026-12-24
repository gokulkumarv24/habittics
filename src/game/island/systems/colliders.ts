/**
 * Cheap 2D circle collisions on the island ground plane (pure, tested).
 * A uniform grid keeps lookups O(1)-ish instead of checking every object.
 */
export interface Circle {
  id: string;
  x: number;
  z: number;
  r: number;
}

export class SpatialGrid {
  private cells = new Map<string, Circle[]>();
  constructor(private cell = 2) {}
  private key(cx: number, cz: number) {
    return `${cx},${cz}`;
  }
  insert(c: Circle) {
    const minX = Math.floor((c.x - c.r) / this.cell), maxX = Math.floor((c.x + c.r) / this.cell);
    const minZ = Math.floor((c.z - c.r) / this.cell), maxZ = Math.floor((c.z + c.r) / this.cell);
    for (let x = minX; x <= maxX; x++)
      for (let z = minZ; z <= maxZ; z++) {
        const k = this.key(x, z);
        const list = this.cells.get(k);
        if (list) list.push(c);
        else this.cells.set(k, [c]);
      }
  }
  /** Circles whose cells overlap a query circle (may contain duplicates' removed). */
  query(x: number, z: number, r: number): Circle[] {
    const out = new Set<Circle>();
    const minX = Math.floor((x - r) / this.cell), maxX = Math.floor((x + r) / this.cell);
    const minZ = Math.floor((z - r) / this.cell), maxZ = Math.floor((z + r) / this.cell);
    for (let cx = minX; cx <= maxX; cx++)
      for (let cz = minZ; cz <= maxZ; cz++) this.cells.get(this.key(cx, cz))?.forEach((c) => out.add(c));
    return [...out];
  }
}

/** Pushes a moving circle (the player) out of any obstacles it overlaps. */
export function resolveCollisions(x: number, z: number, r: number, grid: SpatialGrid): [number, number] {
  let px = x, pz = z;
  for (let iter = 0; iter < 3; iter++) {
    let moved = false;
    for (const c of grid.query(px, pz, r + 0.5)) {
      const dx = px - c.x, dz = pz - c.z;
      const dist = Math.hypot(dx, dz);
      const min = r + c.r;
      if (dist < min) {
        const nx = dist > 1e-6 ? dx / dist : 1, nz = dist > 1e-6 ? dz / dist : 0;
        px = c.x + nx * min;
        pz = c.z + nz * min;
        moved = true;
      }
    }
    if (!moved) break;
  }
  return [px, pz];
}

/** Nearest interactable within reach (for "press E / tap to water"). */
export function nearest(x: number, z: number, reach: number, items: Circle[]): Circle | null {
  let best: Circle | null = null, bestD = Infinity;
  for (const c of items) {
    const d = Math.hypot(x - c.x, z - c.z) - c.r;
    if (d < reach && d < bestD) {
      best = c;
      bestD = d;
    }
  }
  return best;
}
