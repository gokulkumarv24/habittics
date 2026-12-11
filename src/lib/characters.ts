/**
 * Identity-based characters: "every action is a vote for who you're becoming".
 * You choose who to grow (autonomy), linked habits/goals feed it (competence),
 * and finished characters are collected forever (no loss).
 */
export type ArchetypeId = "athlete" | "scholar" | "creator" | "sage" | "builder" | "guardian" | "connector";

export interface Archetype {
  id: ArchetypeId;
  name: string;
  tagline: string;
  color: string;
  accent: string;
  feeds: string; // what feeds it besides linked habits/goals
  keywords: string[];
}

export const ARCHETYPES: Archetype[] = [
  { id: "athlete", name: "The Athlete", tagline: "Strong body, steady energy", color: "#ef4444", accent: "#fecaca", feeds: "Linked movement habits & fitness goals", keywords: ["run", "gym", "workout", "exercise", "walk", "steps", "yoga", "swim", "bike", "cycle", "sport", "stretch", "fitness", "push", "lift", "5k", "10k", "marathon"] },
  { id: "scholar", name: "The Scholar", tagline: "Curious mind, always learning", color: "#3b82f6", accent: "#bfdbfe", feeds: "Linked learning habits & study goals", keywords: ["read", "study", "learn", "course", "book", "language", "practice", "research", "lesson", "duolingo", "class", "pages"] },
  { id: "creator", name: "The Creator", tagline: "Makes ideas real", color: "#f59e0b", accent: "#fde68a", feeds: "Ideas captured (+3) and bloomed (+25)", keywords: ["draw", "write", "paint", "music", "design", "sketch", "create", "blog", "guitar", "piano", "photo", "film", "craft", "art", "podcast"] },
  { id: "sage", name: "The Sage", tagline: "Calm, grounded, self-aware", color: "#8b5cf6", accent: "#ddd6fe", feeds: "Mood check-ins (+5) and weekly reviews (+20)", keywords: ["meditat", "mindful", "journal", "gratitude", "breath", "pray", "sleep", "reflect", "calm", "therapy"] },
  { id: "builder", name: "The Builder", tagline: "Ships what matters", color: "#0ea5e9", accent: "#bae6fd", feeds: "Every task done (+5) and focus time (+1 per 5 min)", keywords: ["work ", "deep work", "project", "plan ", "planning", "code", "email", "ship", "build", "business", "focus", "inbox"] },
  { id: "guardian", name: "The Guardian", tagline: "Unshakeable discipline", color: "#14b8a6", accent: "#99f6e4", feeds: "Clean days on quit habits (+10 each)", keywords: ["no ", "quit", "stop", "avoid", "without", "less", "limit"] },
  { id: "connector", name: "The Connector", tagline: "Lifts the people around them", color: "#ec4899", accent: "#fbcfe8", feeds: "Accountability partners (+50 each)", keywords: ["call", "friend", "family", "mom", "dad", "network", "kind", "volunteer", "date", "partner", "text", "visit"] },
];

export const STAGES = [
  { name: "Novice", xp: 0 },
  { name: "Apprentice", xp: 100 },
  { name: "Adept", xp: 300 },
  { name: "Expert", xp: 700 },
  { name: "Master", xp: 1500 },
] as const;

export const MASTER_XP = STAGES[STAGES.length - 1].xp;

export function getArchetype(id: string | null | undefined): Archetype | undefined {
  return ARCHETYPES.find((a) => a.id === id);
}

export function stageFor(xp: number) {
  let i = 0;
  while (i + 1 < STAGES.length && xp >= STAGES[i + 1].xp) i++;
  const cur = STAGES[i];
  const next = STAGES[i + 1];
  return {
    index: i, // 0..4
    name: cur.name,
    next: next?.name ?? null,
    pct: next ? Math.round(((xp - cur.xp) / (next.xp - cur.xp)) * 100) : 100,
    toNext: next ? next.xp - xp : 0,
    isMaster: !next,
  };
}

/** Best-guess archetype for a habit/goal title (used to suggest links). */
export function suggestArchetype(title: string, kind?: string): ArchetypeId | null {
  if (kind === "QUIT") return "guardian";
  const t = ` ${title.toLowerCase()} `;
  let best: { id: ArchetypeId; score: number } | null = null;
  for (const a of ARCHETYPES) {
    if (a.id === "guardian") continue;
    const score = a.keywords.filter((k) => t.includes(k)).length;
    if (score > 0 && (!best || score > best.score)) best = { id: a.id, score };
  }
  return best?.id ?? null;
}

export interface CharacterXpInputs {
  linkedCompletions: number;
  linkedTasksDone: number;
  linkedGoalsCompleted: number;
  ideasCaptured?: number;
  ideasBloomed?: number;
  checkIns?: number;
  reviews?: number;
  tasksDone?: number;
  focusMinutes?: number;
  quitCleanDays?: number;
  partners?: number;
}

export function characterXp(id: ArchetypeId, i: CharacterXpInputs): number {
  let xp = i.linkedCompletions * 10 + i.linkedTasksDone * 5 + i.linkedGoalsCompleted * 100;
  if (id === "creator") xp += (i.ideasCaptured ?? 0) * 3 + (i.ideasBloomed ?? 0) * 25;
  if (id === "sage") xp += (i.checkIns ?? 0) * 5 + (i.reviews ?? 0) * 20;
  if (id === "builder") xp += (i.tasksDone ?? 0) * 5 + Math.floor((i.focusMinutes ?? 0) / 5);
  if (id === "guardian") xp += (i.quitCleanDays ?? 0) * 10;
  if (id === "connector") xp += (i.partners ?? 0) * 50;
  return xp;
}
