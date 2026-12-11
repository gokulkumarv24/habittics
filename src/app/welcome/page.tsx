"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { AnimatePresence, motion } from "framer-motion";
import { Toaster, toast } from "sonner";
import { ArrowLeft, ArrowRight, Check, Leaf, Plus, Sparkles, X } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { addDaysToKey, dateKeyToUtcDate, localDateKey } from "@/lib/dates";
import { celebrate } from "@/lib/celebrate";
import { Button } from "@/components/ui/button";
import { Plant } from "@/components/garden/plant";
import { PushSettings } from "@/components/settings/push-settings";

type Starter = {
  title: string;
  kind?: "BUILD" | "QUIT" | "TIMER";
  targetPerDay?: number;
  unit?: string;
  color: string;
  species: string;
  reminderTime?: string;
};

const AREAS: { id: string; label: string; emoji: string; habits: Starter[] }[] = [
  {
    id: "health", label: "Health", emoji: "💧",
    habits: [
      { title: "Drink water", targetPerDay: 8, unit: "glasses", color: "#3b82f6", species: "sprout" },
      { title: "Sleep by 11pm", color: "#6366f1", species: "sprout", reminderTime: "22:30" },
    ],
  },
  {
    id: "fitness", label: "Fitness", emoji: "🏃",
    habits: [
      { title: "Exercise", kind: "TIMER", targetPerDay: 30, unit: "min", color: "#ef4444", species: "sprout", reminderTime: "07:00" },
      { title: "10k steps", color: "#f97316", species: "sprout" },
    ],
  },
  {
    id: "mind", label: "Mindfulness", emoji: "🧘",
    habits: [
      { title: "Meditate", kind: "TIMER", targetPerDay: 10, unit: "min", color: "#8b5cf6", species: "sprout", reminderTime: "07:30" },
      { title: "Journal", color: "#10b981", species: "sprout", reminderTime: "21:30" },
    ],
  },
  {
    id: "learn", label: "Learning", emoji: "📚",
    habits: [
      { title: "Read 20 pages", targetPerDay: 20, unit: "pages", color: "#f59e0b", species: "sprout", reminderTime: "21:00" },
      { title: "Practice a skill", kind: "TIMER", targetPerDay: 25, unit: "min", color: "#14b8a6", species: "sprout" },
    ],
  },
  {
    id: "work", label: "Productivity", emoji: "🚀",
    habits: [
      { title: "Deep work", kind: "TIMER", targetPerDay: 90, unit: "min", color: "#0ea5e9", species: "sprout" },
      { title: "Plan tomorrow", color: "#64748b", species: "sprout", reminderTime: "20:00" },
    ],
  },
  {
    id: "quit", label: "Quit something", emoji: "🛡️",
    habits: [
      { title: "No doomscrolling", kind: "QUIT", color: "#14b8a6", species: "sprout" },
      { title: "No junk food", kind: "QUIT", color: "#f59e0b", species: "sprout" },
    ],
  },
];

const GOAL_TYPES = [
  { id: "WEEKLY", label: "This week", days: 7 },
  { id: "MONTHLY", label: "This month", days: 30 },
  { id: "YEARLY", label: "This year", days: 365 },
] as const;

export default function WelcomePage() {
  const router = useRouter();
  const { data: session } = useSession();
  const utils = trpc.useUtils();
  const [step, setStep] = useState(0);
  const [areas, setAreas] = useState<string[]>([]);
  const [picked, setPicked] = useState<string[]>([]);
  const [goal, setGoal] = useState({ title: "", type: "MONTHLY" as (typeof GOAL_TYPES)[number]["id"] });
  const [steps, setSteps] = useState<string[]>(["", "", ""]);
  const [busy, setBusy] = useState(false);

  const createHabit = trpc.habit.create.useMutation();
  const createGoal = trpc.goal.create.useMutation();
  const createTask = trpc.task.create.useMutation();
  const complete = trpc.user.completeOnboarding.useMutation();

  const firstName = session?.user?.name?.split(" ")[0] ?? "there";
  const suggestions = AREAS.filter((a) => areas.includes(a.id)).flatMap((a) => a.habits);

  const toggleArea = (id: string) => {
    const area = AREAS.find((a) => a.id === id)!;
    if (areas.includes(id)) {
      setAreas(areas.filter((a) => a !== id));
      setPicked(picked.filter((t) => !area.habits.some((h) => h.title === t)));
    } else {
      setAreas([...areas, id]);
      setPicked([...picked, area.habits[0].title]); // pre-pick the first idea of each area
    }
  };

  const markOnboarded = async () => {
    const s = await complete.mutateAsync();
    utils.user.getSettings.setData(undefined, s); // keep the cache in step before navigating
  };

  const skip = async () => {
    await markOnboarded().catch(() => {});
    router.replace("/dashboard");
  };

  const finish = async () => {
    setBusy(true);
    try {
      const all = AREAS.flatMap((a) => a.habits);
      for (const title of picked) {
        const h = all.find((x) => x.title === title)!;
        await createHabit.mutateAsync({
          title: h.title,
          kind: h.kind ?? "BUILD",
          targetPerDay: h.targetPerDay ?? 1,
          unit: h.unit,
          color: h.color,
          plantSpecies: h.species,
          reminderTime: h.reminderTime,
        });
      }
      if (goal.title.trim()) {
        const today = localDateKey();
        const type = GOAL_TYPES.find((t) => t.id === goal.type)!;
        const g = await createGoal.mutateAsync({
          title: goal.title.trim(),
          type: goal.type,
          startDate: dateKeyToUtcDate(today),
          endDate: dateKeyToUtcDate(addDaysToKey(today, type.days)),
          color: "#6366f1",
        });
        const firstSteps = steps.map((s) => s.trim()).filter(Boolean);
        for (const [i, title] of firstSteps.entries()) {
          await createTask.mutateAsync({
            title,
            goalId: g.id,
            dueKey: addDaysToKey(today, i),
            topKey: i === 0 ? today : undefined,
            important: true,
          });
        }
      }
      await markOnboarded();
      await utils.invalidate();
      void celebrate("levelup");
      toast.success("Your garden is planted 🌱");
      setTimeout(() => router.replace("/dashboard"), 900);
    } catch (e) {
      toast.error("Something went wrong", { description: (e as Error).message });
      setBusy(false);
    }
  };

  const canNext = step === 0 ? picked.length > 0 : true;

  return (
    <div className="min-h-screen bg-gradient-to-br from-emerald-50 via-background to-amber-50/60 dark:from-emerald-950/40 dark:via-background dark:to-amber-950/20 flex flex-col">
      <Toaster position="top-center" richColors />
      <header className="flex items-center justify-between px-5 py-4 max-w-3xl w-full mx-auto" style={{ paddingTop: "max(1rem, env(safe-area-inset-top))" }}>
        <div className="flex items-center gap-2.5">
          <div className="logo-mark w-9 h-9 rounded-xl flex items-center justify-center">
            <Leaf className="w-4.5 h-4.5 text-white" />
          </div>
          <span className="font-bold font-display">HabitFlow</span>
        </div>
        <button type="button" onClick={skip} className="text-sm text-muted-foreground hover:text-foreground">
          Skip for now
        </button>
      </header>

      <div className="max-w-3xl w-full mx-auto px-5">
        <div className="flex gap-1.5">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-1 flex-1 rounded-full bg-muted overflow-hidden">
              <motion.div className="h-full bg-primary" initial={false} animate={{ width: step >= i ? "100%" : "0%" }} transition={{ duration: 0.4 }} />
            </div>
          ))}
        </div>
      </div>

      <main className="flex-1 max-w-3xl w-full mx-auto px-5 py-8">
        <AnimatePresence mode="wait">
          {step === 0 && (
            <motion.section key="s0" initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -30 }} transition={{ duration: 0.3 }}>
              <div className="flex items-end gap-3">
                <div className="w-12 h-16"><Plant streak={1} /></div>
                <div>
                  <p className="text-sm text-muted-foreground">Welcome, {firstName} 👋</p>
                  <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">What do you want to grow?</h1>
                </div>
              </div>
              <p className="text-muted-foreground mt-2">Pick a few areas. Every habit becomes a plant that grows as you keep your streak.</p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 mt-6">
                {AREAS.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => toggleArea(a.id)}
                    className={cn(
                      "relative p-4 rounded-2xl border-2 text-left transition-all active:scale-95",
                      areas.includes(a.id) ? "border-primary bg-primary/5 shadow-glow-sm" : "border-border bg-card hover:border-primary/40"
                    )}
                  >
                    <span className="text-2xl">{a.emoji}</span>
                    <p className="font-semibold mt-1">{a.label}</p>
                    {areas.includes(a.id) && <Check className="absolute top-3 right-3 w-4 h-4 text-primary" />}
                  </button>
                ))}
              </div>
              {suggestions.length > 0 && (
                <div className="mt-6 animate-fade-in">
                  <p className="text-sm font-medium mb-2">Start with these habits <span className="text-muted-foreground font-normal">(fewer is better — you can add more later)</span></p>
                  <div className="flex flex-wrap gap-2">
                    {suggestions.map((h) => (
                      <button
                        key={h.title}
                        type="button"
                        onClick={() => setPicked(picked.includes(h.title) ? picked.filter((t) => t !== h.title) : [...picked, h.title])}
                        className={cn(
                          "flex items-center gap-1.5 px-3 py-2 rounded-full border text-sm transition-colors",
                          picked.includes(h.title) ? "bg-primary text-primary-foreground border-primary" : "bg-card hover:bg-muted"
                        )}
                      >
                        {picked.includes(h.title) ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                        {h.title}
                        {h.kind === "TIMER" && <span className="opacity-70">· {h.targetPerDay}m</span>}
                        {h.kind === "QUIT" && <span className="opacity-70">· quit</span>}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </motion.section>
          )}

          {step === 1 && (
            <motion.section key="s1" initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -30 }} transition={{ duration: 0.3 }}>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Set your first goal</h1>
              <p className="text-muted-foreground mt-2">Habits are the daily water; goals are what you&apos;re growing toward. Break it into first steps.</p>
              <input
                value={goal.title}
                onChange={(e) => setGoal({ ...goal, title: e.target.value })}
                placeholder="e.g. Run my first 5K, Launch my portfolio, Read 12 books"
                maxLength={200}
                className="mt-6 w-full h-12 px-4 rounded-xl border bg-card text-base focus:outline-none focus:ring-2 focus:ring-primary/30"
                autoFocus
              />
              <div className="flex gap-2 mt-3">
                {GOAL_TYPES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setGoal({ ...goal, type: t.id })}
                    className={cn("px-3 py-1.5 rounded-lg border text-sm", goal.type === t.id ? "bg-primary text-primary-foreground border-primary" : "bg-card hover:bg-muted")}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              {goal.title.trim() && (
                <div className="mt-6 space-y-2 animate-fade-in">
                  <p className="text-sm font-medium">First steps <span className="text-muted-foreground font-normal">— they become tasks, one a day starting today</span></p>
                  {steps.map((s, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <span className="w-6 h-6 rounded-full bg-primary/10 text-primary text-xs font-bold flex items-center justify-center shrink-0">{i + 1}</span>
                      <input
                        value={s}
                        onChange={(e) => setSteps(steps.map((x, j) => (j === i ? e.target.value : x)))}
                        placeholder={["e.g. Research a training plan", "e.g. Buy running shoes", "e.g. First 2km run"][i]}
                        maxLength={200}
                        className="flex-1 h-10 px-3 rounded-lg border bg-card text-sm"
                      />
                      {s && (
                        <button type="button" onClick={() => setSteps(steps.map((x, j) => (j === i ? "" : x)))} className="p-1 text-muted-foreground" aria-label="Clear">
                          <X className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
              <p className="text-xs text-muted-foreground mt-4">No goal in mind yet? Leave it empty and continue.</p>
            </motion.section>
          )}

          {step === 2 && (
            <motion.section key="s2" initial={{ opacity: 0, x: 30 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -30 }} transition={{ duration: 0.3 }}>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Stay on track</h1>
              <p className="text-muted-foreground mt-2">A gentle nudge at the right time is the difference between a habit and a wish.</p>
              <div className="mt-6">
                <PushSettings />
              </div>
              <div className="mt-6 grid sm:grid-cols-3 gap-3 text-sm">
                {[
                  ["💧", "Hold or swipe → to water a habit"],
                  ["⌨️", "Press Q anywhere to add a task in plain English"],
                  ["⭐", "Star your Top 3 tasks each morning"],
                ].map(([e, t]) => (
                  <div key={t} className="p-3 rounded-xl border bg-card">
                    <span className="text-lg">{e}</span>
                    <p className="mt-1 text-muted-foreground">{t}</p>
                  </div>
                ))}
              </div>
              <div className="mt-6 p-4 rounded-2xl border bg-card">
                <p className="text-sm font-semibold flex items-center gap-1.5"><Sparkles className="w-4 h-4 text-amber-500" /> Your garden</p>
                <p className="text-sm text-muted-foreground mt-1">
                  {picked.length} habit{picked.length === 1 ? "" : "s"}
                  {goal.title.trim() ? ` · goal “${goal.title.trim()}” with ${steps.filter((s) => s.trim()).length} first step${steps.filter((s) => s.trim()).length === 1 ? "" : "s"}` : ""}
                </p>
                <div className="flex gap-2 mt-3 overflow-x-auto">
                  {picked.map((t, i) => (
                    <div key={t} className="w-16 shrink-0 text-center">
                      <div className="w-10 h-12 mx-auto"><Plant streak={1} phaseOffset={i * 0.5} /></div>
                      <p className="text-[10px] truncate">{t}</p>
                    </div>
                  ))}
                </div>
              </div>
            </motion.section>
          )}
        </AnimatePresence>
      </main>

      <footer className="sticky bottom-0 border-t bg-background/80 backdrop-blur" style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}>
        <div className="max-w-3xl mx-auto px-5 pt-3 flex items-center justify-between gap-3">
          <Button variant="ghost" onClick={() => setStep((s) => Math.max(0, s - 1))} disabled={step === 0 || busy} className="rounded-xl">
            <ArrowLeft className="w-4 h-4 mr-1.5" /> Back
          </Button>
          {step < 2 ? (
            <Button onClick={() => setStep((s) => s + 1)} disabled={!canNext} className="rounded-xl px-6 btn-glow">
              Continue <ArrowRight className="w-4 h-4 ml-1.5" />
            </Button>
          ) : (
            <Button onClick={finish} disabled={busy} className="rounded-xl px-6 btn-glow">
              {busy ? "Planting…" : "Plant my garden 🌱"}
            </Button>
          )}
        </div>
      </footer>
    </div>
  );
}
