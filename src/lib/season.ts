export const SEASONS = ["spring", "summer", "autumn", "winter"] as const;
export type Season = (typeof SEASONS)[number];

/** Season by calendar month (northern hemisphere); players can pick another. */
export function seasonOf(dateKey: string): Season {
  const m = Number(dateKey.slice(5, 7));
  return m >= 3 && m <= 5 ? "spring" : m >= 6 && m <= 8 ? "summer" : m >= 9 && m <= 11 ? "autumn" : "winter";
}

export interface SeasonLook {
  grass: string;
  lush: string;
  hill: string;
  blade: string;
  /** Trodden ground between the plants */
  path: string;
  /** Snow lying on plants and pines, 0-1 */
  snow: number;
  /** Tint mixed into every plant's own leaf colour */
  leafTint: string;
  leafMix: number;
  flowers: number; // share of flowers shown
  particle: string[] | null;
}

export const SEASON_LOOK: Record<Season, SeasonLook> = {
  spring: { grass: "#86d15f", lush: "#55b24a", hill: "#3c9646", blade: "#7ed35f", path: "#c9b07c", snow: 0, leafTint: "#a3e635", leafMix: 0.18, flowers: 1, particle: ["#f9a8d4", "#fbcfe8", "#ffffff"] },
  summer: { grass: "#6cc04a", lush: "#3f9a3a", hill: "#2f7d3a", blade: "#5fb84c", path: "#c7a96f", snow: 0, leafTint: "#16a34a", leafMix: 0, flowers: 0.8, particle: null },
  autumn: { grass: "#c2ab4a", lush: "#9a8a35", hill: "#7d6c2c", blade: "#cda645", path: "#a98a58", snow: 0, leafTint: "#ea7317", leafMix: 0.62, flowers: 0.25, particle: ["#ea580c", "#f59e0b", "#b45309"] },
  winter: { grass: "#eaf2f7", lush: "#dbe7ef", hill: "#c8d8e4", blade: "#c3d3c6", path: "#c3cfdc", snow: 0.9, leafTint: "#5f8f86", leafMix: 0.25, flowers: 0, particle: ["#ffffff"] },
};
