/**
 * Poisson-disk sampling: points that look random but never crowd each other,
 * the way plants really share a meadow. `gap(x, z)` is the space each point
 * wants (0 or less = nothing grows here), so dense and sparse areas blend.
 */
export function poissonDisk(o: { radius: number; count: number; gap: (x: number, z: number) => number; seed?: number }): { x: number; z: number; r: number }[] {
  let s = Math.max(1, Math.floor((o.seed ?? 1) * 7919) % 2147483647);
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const CELL = 0.5, cells = new Map<string, { x: number; z: number; g: number }[]>();
  const out: { x: number; z: number; r: number }[] = [];
  const free = (x: number, z: number, g: number) => {
    const n = Math.ceil(g / CELL), cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    for (let i = -n; i <= n; i++)
      for (let j = -n; j <= n; j++)
        for (const p of cells.get(`${cx + i},${cz + j}`) ?? []) if ((p.x - x) ** 2 + (p.z - z) ** 2 < Math.min(p.g, g) ** 2) return false;
    return true;
  };
  const add = (x: number, z: number, g: number) => {
    const k = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`, list = cells.get(k);
    if (list) list.push({ x, z, g });
    else cells.set(k, [{ x, z, g }]);
    out.push({ x, z, r: rnd() });
  };
  const inside = (x: number, z: number) => x * x + z * z < o.radius * o.radius;
  // Several starting points, then grow outwards from each (Bridson)
  const active: { x: number; z: number; g: number }[] = [];
  for (let i = 0; i < 400 && out.length < o.count; i++) {
    const a = rnd() * Math.PI * 2, d = Math.sqrt(rnd()) * o.radius, x = Math.cos(a) * d, z = Math.sin(a) * d, g = o.gap(x, z);
    if (g > 0 && free(x, z, g)) {
      add(x, z, g);
      active.push({ x, z, g });
    }
  }
  while (active.length && out.length < o.count) {
    const i = Math.floor(rnd() * active.length), p = active[i];
    let grown = false;
    for (let k = 0; k < 10; k++) {
      const a = rnd() * Math.PI * 2, d = p.g * (1 + rnd()), x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
      if (!inside(x, z)) continue;
      const g = o.gap(x, z);
      if (g <= 0 || !free(x, z, g)) continue;
      add(x, z, g);
      active.push({ x, z, g });
      grown = true;
      break;
    }
    if (!grown) active.splice(i, 1);
  }
  return out;
}
