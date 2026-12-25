/** Shared builds: two partners, one project, one piece per completed habit. */

export const BUILD_KINDS = [
  { id: "bridge", name: "Friendship bridge" },
  { id: "boat", name: "Sailboat" },
  { id: "balloon", name: "Hot-air balloon" },
  { id: "tower", name: "Stone beacon" },
] as const;
export type BuildKind = (typeof BUILD_KINDS)[number]["id"];

export const buildName = (id: string) => BUILD_KINDS.find((b) => b.id === id)?.name ?? "Project";
export const nextBuildKind = (finished: number): BuildKind => BUILD_KINDS[finished % BUILD_KINDS.length].id;

/** How often a habit comes up in a week. */
export function weeklyLoad(h: { frequency: string; customDays: number[]; weeklyTarget: number | null }): number {
  if (h.weeklyTarget) return h.weeklyTarget;
  return h.frequency === "WEEKDAYS" ? 5 : h.frequency === "WEEKENDS" ? 2 : h.frequency === "CUSTOM" ? h.customDays.length : 7;
}

/** About 60% of what both partners plan in a week, so a normal week finishes it. */
export const buildTarget = (weeklyTotal: number) => Math.min(60, Math.max(8, Math.round(weeklyTotal * 0.6)));

/** Combines several partners' projects into what stands on the island: the furthest one of each kind. */
export function buildsOnIsland(builds: { kind: string; fraction: number }[]): { kind: BuildKind; fraction: number }[] {
  return BUILD_KINDS.map(({ id }) => ({ kind: id, fraction: Math.max(0, ...builds.filter((b) => b.kind === id).map((b) => b.fraction)) })).filter((b) => b.fraction > 0);
}
