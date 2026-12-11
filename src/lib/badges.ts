/**
 * Achievement badges with bronze/silver/gold tiers. Computed from real history,
 * so a badge, once earned, can never be lost.
 */
export type BadgeMetric =
  | "habitsCreated" | "bestStreak" | "completions" | "tasksDone" | "goalsCompleted" | "focusHours"
  | "ideasCaptured" | "ideasBloomed" | "checkIns" | "reviews" | "earlyBird" | "planDays"
  | "quitClean" | "partners" | "charactersCollected" | "gardenLevel";

export interface BadgeDef {
  id: string;
  name: string;
  description: string; // {n} is replaced with the next threshold
  icon: string;
  metric: BadgeMetric;
  tiers: [number, number, number];
}

export const BADGES: BadgeDef[] = [
  { id: "gardener", name: "Gardener", description: "Plant {n} habits", icon: "🌱", metric: "habitsCreated", tiers: [1, 5, 10] },
  { id: "unbroken", name: "Unbroken", description: "Reach a {n}-day streak", icon: "🔥", metric: "bestStreak", tiers: [7, 30, 100] },
  { id: "waterer", name: "Waterer", description: "Complete habits {n} times", icon: "💧", metric: "completions", tiers: [10, 100, 500] },
  { id: "finisher", name: "Finisher", description: "Complete {n} tasks", icon: "✅", metric: "tasksDone", tiers: [10, 50, 250] },
  { id: "goal-getter", name: "Goal Getter", description: "Achieve {n} goals", icon: "🎯", metric: "goalsCompleted", tiers: [1, 5, 15] },
  { id: "deep-diver", name: "Deep Diver", description: "Focus for {n} hours", icon: "🌊", metric: "focusHours", tiers: [5, 25, 100] },
  { id: "idea-machine", name: "Idea Machine", description: "Capture {n} ideas", icon: "💡", metric: "ideasCaptured", tiers: [10, 50, 150] },
  { id: "bloomer", name: "Bloomer", description: "Bloom {n} ideas into reality", icon: "🌸", metric: "ideasBloomed", tiers: [1, 5, 20] },
  { id: "self-aware", name: "Self-Aware", description: "Log {n} mood check-ins", icon: "🪞", metric: "checkIns", tiers: [7, 30, 100] },
  { id: "reflector", name: "Reflector", description: "Finish {n} weekly reviews", icon: "📓", metric: "reviews", tiers: [1, 4, 12] },
  { id: "early-bird", name: "Early Bird", description: "Water {n} habits before 8am", icon: "🌅", metric: "earlyBird", tiers: [5, 25, 100] },
  { id: "planner-pro", name: "Planner Pro", description: "Plan {n} days with 3+ blocks", icon: "🗓️", metric: "planDays", tiers: [3, 15, 60] },
  { id: "iron-will", name: "Iron Will", description: "Stay clean {n} days on a quit habit", icon: "🛡️", metric: "quitClean", tiers: [7, 30, 90] },
  { id: "better-together", name: "Better Together", description: "Team up with {n} partners", icon: "🤝", metric: "partners", tiers: [1, 3, 5] },
  { id: "hall-of-heroes", name: "Hall of Heroes", description: "Collect {n} master characters", icon: "🏆", metric: "charactersCollected", tiers: [1, 3, 7] },
  { id: "green-thumb", name: "Green Thumb", description: "Reach garden level {n}", icon: "🌿", metric: "gardenLevel", tiers: [5, 10, 20] },
];

export const TIER_NAMES = ["Locked", "Bronze", "Silver", "Gold"] as const;

export type BadgeMetrics = Record<BadgeMetric, number>;

/** "Achieve 1 goals" → "Achieve 1 goal", "Collect 1 master characters" → "…1 master character". */
function singular(text: string) {
  return text.replace(/\b1 (\w+ )?(\w+?)s\b/, "1 $1$2");
}

export function evaluateBadges(m: BadgeMetrics) {
  return BADGES.map((b) => {
    const value = m[b.metric] ?? 0;
    const tier = b.tiers.filter((t) => value >= t).length; // 0..3
    const next = b.tiers[tier] ?? null;
    const prev = tier > 0 ? b.tiers[tier - 1] : 0;
    return {
      ...b,
      value,
      tier,
      tierName: TIER_NAMES[tier],
      next,
      progress: next ? Math.min(100, Math.round(((value - prev) / (next - prev)) * 100)) : 100,
      label: singular(b.description.replace("{n}", String(next ?? b.tiers[2]))),
    };
  });
}

/** Stable keys for earned tiers, e.g. "unbroken:2" — used to detect new unlocks. */
export function earnedKeys(evaluated: ReturnType<typeof evaluateBadges>): string[] {
  return evaluated.flatMap((b) => Array.from({ length: b.tier }, (_, i) => `${b.id}:${i + 1}`));
}
