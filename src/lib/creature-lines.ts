/** Short, kind things the island's creatures say. Never guilt, never pressure. */

export type SpeechMoment = "hello" | "watered" | "allDone" | "quest" | "idle" | "night";

const LINES: Record<SpeechMoment, string[]> = {
  hello: ["You're back!", "Hello, gardener!", "Good to see you.", "Lovely day to grow."],
  watered: ["That's the way!", "It grew a little!", "One more for you.", "Nice work.", "I felt that one!"],
  allDone: ["Everything is watered!", "The whole island thanks you.", "Rest easy, you did it all."],
  quest: ["Quest finished!", "You did it! Look who's happy."],
  idle: ["Small steps still count.", "I like it here.", "One plant at a time.", "Your island looks good.", "Take a breath with me."],
  night: ["Mm… sleepy…", "Zzz… nice…"],
};

export const lineFor = (moment: SpeechMoment, n: number) => LINES[moment][Math.abs(Math.floor(n)) % LINES[moment].length];
