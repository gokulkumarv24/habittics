"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ArrowLeft } from "lucide-react";
import { EMPTY_HABIT, HabitForm, toHabitPayload, type HabitFormValues } from "@/components/habits/habit-form";
import { CardSkeleton } from "@/components/ui/skeleton";

export default function EditHabitPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const utils = trpc.useUtils();
  const { data: habit, isLoading } = trpc.habit.getById.useQuery({ id });
  const [form, setForm] = useState<HabitFormValues | null>(null);

  useEffect(() => {
    if (habit && !form) {
      setForm({
        ...EMPTY_HABIT,
        title: habit.title,
        description: habit.description ?? "",
        color: habit.color,
        kind: habit.kind,
        plantSpecies: habit.plantSpecies,
        stackAfterId: habit.stackAfterId ?? "",
        cue: habit.cue ?? "",
        archetype: habit.archetype ?? "",
        frequency: habit.frequency,
        weeklyTarget: habit.weeklyTarget ?? null,
        customDays: habit.customDays,
        targetPerDay: habit.targetPerDay,
        unit: habit.unit ?? "",
        reminderTime: habit.reminderTime ?? "",
        scheduledTime: habit.scheduledTime ?? "",
        categoryId: habit.categoryId ?? "",
      });
    }
  }, [habit, form]);

  const update = trpc.habit.update.useMutation({
    onSuccess: () => {
      void utils.habit.invalidate();
      toast.success("Habit updated");
      router.push(`/habits/${id}`);
    },
    onError: (e) => toast.error("Couldn't save", { description: e.message }),
  });

  return (
    <div className="max-w-2xl mx-auto space-y-6 animate-fade-in">
      <div className="flex items-center gap-3">
        <Link href={`/habits/${id}`}>
          <Button variant="ghost" size="icon" aria-label="Back">
            <ArrowLeft className="w-5 h-5" />
          </Button>
        </Link>
        <h1 className="text-2xl font-bold tracking-tight">Edit habit</h1>
      </div>
      {isLoading || !form ? (
        <CardSkeleton lines={8} />
      ) : (
        <Card>
          <CardContent className="pt-6">
            <HabitForm
              value={form}
              onChange={setForm}
              editingId={id}
              onSubmit={() => {
                const p = toHabitPayload(form);
                update.mutate({
                  id,
                  ...p,
                  description: p.description ?? "",
                  unit: p.unit ?? "",
                  reminderTime: p.reminderTime ?? null,
                  scheduledTime: p.scheduledTime ?? null,
                  categoryId: p.categoryId ?? null,
                  stackAfterId: p.stackAfterId ?? null,
                  cue: p.cue ?? null,
                  archetype: p.archetype ?? null,
                });
              }}
              submitLabel="Save changes"
              pending={update.isPending}
              cancelHref={`/habits/${id}`}
            />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
