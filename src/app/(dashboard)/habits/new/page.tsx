"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { ArrowLeft, Sparkles, ShieldCheck, Timer, Zap } from "lucide-react";
import { EMPTY_HABIT, HabitForm, toHabitPayload, type HabitFormValues } from "@/components/habits/habit-form";

const TEMPLATES: (Partial<HabitFormValues> & { title: string; category: string })[] = [
  { title: "Morning Meditation", description: "Start the day with mindfulness", color: "#8b5cf6", kind: "TIMER", targetPerDay: 10, reminderTime: "06:30", category: "Mindfulness" },
  { title: "Drink Water", description: "Stay hydrated throughout the day", color: "#3b82f6", targetPerDay: 8, unit: "glasses", category: "Health" },
  { title: "Exercise", description: "Move your body daily", color: "#ef4444", kind: "TIMER", targetPerDay: 30, reminderTime: "07:00", category: "Fitness" },
  { title: "Read", description: "Read something every day", color: "#f59e0b", targetPerDay: 20, unit: "pages", reminderTime: "21:00", category: "Learning" },
  { title: "Journal", description: "Reflect on your day", color: "#10b981", targetPerDay: 1, unit: "entry", reminderTime: "22:00", category: "Mindfulness" },
  { title: "Deep Work", description: "Protected, distraction-free focus", color: "#14b8a6", kind: "TIMER", targetPerDay: 90, category: "Learning" },
  { title: "No Phone Before Bed", description: "Better sleep hygiene", color: "#6366f1", reminderTime: "21:30", category: "Health" },
  { title: "Quit Smoking", description: "Every smoke-free day counts", color: "#ef4444", kind: "QUIT", category: "Health" },
  { title: "No Junk Food", description: "Fuel your body well", color: "#f59e0b", kind: "QUIT", category: "Health" },
];

export default function NewHabitPage() {
  const router = useRouter();
  const utils = trpc.useUtils();
  const { data: categories } = trpc.category.getAll.useQuery();
  const [showTemplates, setShowTemplates] = useState(true);
  const [form, setForm] = useState<HabitFormValues>(EMPTY_HABIT);

  const create = trpc.habit.create.useMutation({
    onSuccess: (habit) => {
      void utils.habit.invalidate();
      toast.success(`Planted “${habit.title}” 🌱`);
      router.push("/habits");
    },
    onError: (e) => toast.error("Couldn't create habit", { description: e.message }),
  });

  const applyTemplate = (t: (typeof TEMPLATES)[number]) => {
    const { category, ...rest } = t;
    setForm({
      ...EMPTY_HABIT,
      ...rest,
      unit: rest.kind === "TIMER" ? "min" : rest.unit ?? "",
      scheduledTime: rest.reminderTime ?? "",
      categoryId: categories?.find((c) => c.name === category)?.id ?? "",
    });
    setShowTemplates(false);
  };

  return (
    <div className="max-w-2xl mx-auto space-y-6 animate-fade-in">
      <div className="flex items-center gap-3">
        <Link href="/habits">
          <Button variant="ghost" size="icon" aria-label="Back to habits">
            <ArrowLeft className="w-5 h-5" />
          </Button>
        </Link>
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Plant a new habit</h1>
          <p className="text-muted-foreground">Every habit is a seed.</p>
        </div>
      </div>

      {showTemplates && (
        <Card className="border-dashed">
          <CardHeader className="pb-3">
            <div className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-primary" />
              <CardTitle className="text-lg">Quick start</CardTitle>
            </div>
            <CardDescription>Pick a template or start from scratch</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
              {TEMPLATES.map((t) => {
                const Icon = t.kind === "QUIT" ? ShieldCheck : t.kind === "TIMER" ? Timer : Zap;
                return (
                  <button
                    key={t.title}
                    type="button"
                    onClick={() => applyTemplate(t)}
                    className="p-3 rounded-xl border text-left hover:bg-muted hover:border-primary/50 transition-all group"
                  >
                    <div className="w-6 h-6 rounded-md mb-2 flex items-center justify-center" style={{ backgroundColor: t.color + "20" }}>
                      <Icon className="w-3.5 h-3.5" style={{ color: t.color }} />
                    </div>
                    <p className="text-sm font-medium group-hover:text-primary transition-colors">{t.title}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {t.kind === "QUIT" ? "Quit habit" : t.kind === "TIMER" ? `${t.targetPerDay} min/day` : `${t.targetPerDay ?? 1} ${t.unit ?? ""}/day`}
                    </p>
                  </button>
                );
              })}
            </div>
            <Button variant="ghost" size="sm" className="mt-3 w-full" onClick={() => setShowTemplates(false)}>
              Start from scratch
            </Button>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Habit details</CardTitle>
        </CardHeader>
        <CardContent>
          <HabitForm
            value={form}
            onChange={setForm}
            onSubmit={() => create.mutate(toHabitPayload(form))}
            submitLabel="Plant habit"
            pending={create.isPending}
            cancelHref="/habits"
          />
        </CardContent>
      </Card>
    </div>
  );
}
