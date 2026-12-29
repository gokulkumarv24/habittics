"use client";

import { useState } from "react";
import Link from "next/link";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PushPrompt } from "@/components/settings/push-prompt";
import { Clock, Lock, Link2, Sprout, ShieldCheck, Timer, MapPin } from "lucide-react";
import { cn } from "@/lib/utils";
import { SPECIES } from "@/lib/garden";
import { ARCHETYPES, suggestArchetype } from "@/lib/characters";
import { CharacterAvatar } from "@/components/character/character-avatar";
import { Plant } from "@/components/garden/plant";
import { localDateKey } from "@/lib/dates";

export const HABIT_COLORS = ["#10b981", "#6366f1", "#f59e0b", "#ef4444", "#8b5cf6", "#3b82f6", "#ec4899", "#14b8a6"];

export type HabitKind = "BUILD" | "QUIT" | "TIMER";
export type Frequency = "DAILY" | "WEEKDAYS" | "WEEKENDS" | "CUSTOM";

export interface HabitFormValues {
  title: string;
  description: string;
  color: string;
  kind: HabitKind;
  plantSpecies: string;
  stackAfterId: string;
  cue: string;
  archetype: string;
  frequency: Frequency;
  /** Flexible "N× per week" target — null means day-scheduled. */
  weeklyTarget: number | null;
  customDays: number[];
  targetPerDay: number;
  unit: string;
  reminderTime: string;
  scheduledTime: string;
  categoryId: string;
}

export const EMPTY_HABIT: HabitFormValues = {
  title: "",
  description: "",
  color: "#10b981",
  kind: "BUILD",
  plantSpecies: "sprout",
  stackAfterId: "",
  cue: "",
  archetype: "",
  frequency: "DAILY",
  weeklyTarget: null,
  customDays: [],
  targetPerDay: 1,
  unit: "",
  reminderTime: "",
  scheduledTime: "",
  categoryId: "",
};

const KINDS: { id: HabitKind; label: string; desc: string; icon: typeof Sprout }[] = [
  { id: "BUILD", label: "Build", desc: "Do something regularly", icon: Sprout },
  { id: "QUIT", label: "Quit", desc: "Track days since you last did it", icon: ShieldCheck },
  { id: "TIMER", label: "Timer", desc: "Spend minutes with the focus timer", icon: Timer },
];

const DAYS = [
  { value: 1, label: "Mon" },
  { value: 2, label: "Tue" },
  { value: 3, label: "Wed" },
  { value: 4, label: "Thu" },
  { value: 5, label: "Fri" },
  { value: 6, label: "Sat" },
  { value: 0, label: "Sun" },
];

const selectCls = "w-full h-10 px-3 rounded-xl border bg-background text-sm";

export function HabitForm({
  value,
  onChange,
  onSubmit,
  submitLabel,
  pending,
  cancelHref,
  editingId,
}: {
  value: HabitFormValues;
  onChange: (v: HabitFormValues) => void;
  onSubmit: () => void;
  submitLabel: string;
  pending: boolean;
  cancelHref: string;
  editingId?: string;
}) {
  const form = value;
  const set = (patch: Partial<HabitFormValues>) => onChange({ ...form, ...patch });
  const { data: categories } = trpc.category.getAll.useQuery();
  const { data: habits } = trpc.habit.getAll.useQuery({ dateKey: localDateKey() });
  const { data: garden } = trpc.garden.stats.useQuery();
  const level = garden?.level ?? 1;
  const [showAllSpecies, setShowAllSpecies] = useState(false);

  const invalid = !form.title.trim() || (form.frequency === "CUSTOM" && form.customDays.length === 0);
  const stackOptions = habits?.filter((h) => h.id !== editingId && h.kind !== "QUIT") ?? [];

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!invalid) onSubmit();
      }}
      className="space-y-6"
    >
      {/* Type */}
      <div className="space-y-2">
        <Label>Type of habit</Label>
        <div className="grid grid-cols-3 gap-2">
          {KINDS.map((k) => (
            <button
              key={k.id}
              type="button"
              onClick={() =>
                set({
                  kind: k.id,
                  ...(k.id === "TIMER" ? { unit: "min", targetPerDay: form.targetPerDay > 1 ? form.targetPerDay : 25 } : {}),
                  ...(k.id === "QUIT" ? { frequency: "DAILY" as const, targetPerDay: 1, unit: "", weeklyTarget: null } : {}),
                })
              }
              className={cn(
                "p-3 rounded-xl border text-left transition-all",
                form.kind === k.id ? "border-primary bg-primary/5 ring-1 ring-primary/30" : "hover:bg-muted"
              )}
            >
              <k.icon className={cn("w-4 h-4 mb-1.5", form.kind === k.id ? "text-primary" : "text-muted-foreground")} />
              <p className="text-sm font-semibold">{k.label}</p>
              <p className="text-[11px] text-muted-foreground leading-snug">{k.desc}</p>
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="title">{form.kind === "QUIT" ? "What are you quitting? *" : "Habit name *"}</Label>
        <Input
          id="title"
          placeholder={form.kind === "QUIT" ? "e.g., Smoking, Doomscrolling" : "e.g., Morning Meditation"}
          value={form.title}
          onChange={(e) => set({ title: e.target.value })}
          required
          maxLength={100}
          className="h-11 rounded-xl"
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="description">Why does this matter to you?</Label>
        <Input
          id="description"
          placeholder="Your reason keeps you going on hard days"
          value={form.description}
          onChange={(e) => set({ description: e.target.value })}
          maxLength={500}
          className="h-11 rounded-xl"
        />
      </div>

      {/* Implementation intention — the best-evidenced way to make a habit stick */}
      <div className="space-y-2 rounded-xl border border-primary/20 bg-primary/[0.03] p-3">
        <Label htmlFor="cue" className="flex items-center gap-2">
          <MapPin className="w-4 h-4 text-primary" />
          {form.kind === "QUIT" ? "When the urge hits, I will…" : "When & where will you do it?"}
        </Label>
        <Input
          id="cue"
          placeholder={form.kind === "QUIT" ? "e.g. take 5 deep breaths and drink water" : "e.g. after my morning coffee, at the kitchen table"}
          value={form.cue}
          onChange={(e) => set({ cue: e.target.value })}
          maxLength={120}
          className="h-11 rounded-xl bg-background"
        />
        <p className="text-[11px] text-muted-foreground">
          People who plan exactly when and where are far more likely to follow through. We&apos;ll show this on the habit.
        </p>
      </div>

      {form.kind !== "QUIT" && (
        <>
          <div className="space-y-2">
            <Label>Frequency</Label>
            <div className="flex gap-2 flex-wrap">
              {(["DAILY", "WEEKDAYS", "WEEKENDS", "CUSTOM"] as const).map((freq) => (
                <button
                  key={freq}
                  type="button"
                  onClick={() => set({ frequency: freq, weeklyTarget: null })}
                  className={cn(
                    "px-3 py-1.5 text-sm rounded-lg border transition-colors",
                    form.weeklyTarget === null && form.frequency === freq
                      ? "bg-primary text-primary-foreground border-primary"
                      : "hover:bg-muted"
                  )}
                >
                  {freq.charAt(0) + freq.slice(1).toLowerCase()}
                </button>
              ))}
              <button
                type="button"
                onClick={() => set({ weeklyTarget: form.weeklyTarget ?? 3, frequency: "DAILY", customDays: [] })}
                className={cn(
                  "px-3 py-1.5 text-sm rounded-lg border transition-colors",
                  form.weeklyTarget !== null ? "bg-primary text-primary-foreground border-primary" : "hover:bg-muted"
                )}
              >
                Flexible
              </button>
            </div>
            {form.weeklyTarget !== null ? (
              <div className="flex items-center gap-3 pt-1">
                <Input
                  type="number"
                  min={1}
                  max={7}
                  value={form.weeklyTarget}
                  onChange={(e) => set({ weeklyTarget: Math.min(7, Math.max(1, parseInt(e.target.value) || 1)) })}
                  className="w-20 h-10 rounded-xl"
                />
                <span className="text-sm text-muted-foreground">× per week — do it on any days you like</span>
              </div>
            ) : form.frequency === "CUSTOM" && (
              <div className="flex gap-2 flex-wrap pt-1">
                {DAYS.map((day) => (
                  <button
                    key={day.value}
                    type="button"
                    onClick={() =>
                      set({
                        customDays: form.customDays.includes(day.value)
                          ? form.customDays.filter((d) => d !== day.value)
                          : [...form.customDays, day.value],
                      })
                    }
                    className={cn(
                      "w-11 h-10 text-sm rounded-lg border transition-colors",
                      form.customDays.includes(day.value) ? "bg-primary text-primary-foreground border-primary" : "hover:bg-muted"
                    )}
                  >
                    {day.label}
                  </button>
                ))}
                {form.customDays.length === 0 && <p className="text-xs text-destructive w-full">Select at least one day</p>}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="target">
                {form.kind === "TIMER" ? "Minutes per day" : form.weeklyTarget !== null ? "Amount each time" : "Daily target"}
              </Label>
              <Input
                id="target"
                type="number"
                min={1}
                max={form.kind === "TIMER" ? 600 : 10000}
                value={form.targetPerDay}
                onChange={(e) => set({ targetPerDay: parseInt(e.target.value) || 1 })}
                className="h-11 rounded-xl"
              />
            </div>
            {form.kind !== "TIMER" && (
              <div className="space-y-2">
                <Label htmlFor="unit">Unit (optional)</Label>
                <Input
                  id="unit"
                  placeholder="pages, glasses…"
                  value={form.unit}
                  onChange={(e) => set({ unit: e.target.value })}
                  className="h-11 rounded-xl"
                />
              </div>
            )}
          </div>

          {/* Habit stacking */}
          <div className="space-y-2">
            <Label htmlFor="stack" className="flex items-center gap-2">
              <Link2 className="w-4 h-4 text-muted-foreground" />
              Stack it (optional)
            </Label>
            <select id="stack" className={selectCls} value={form.stackAfterId} onChange={(e) => set({ stackAfterId: e.target.value })}>
              <option value="">Not stacked</option>
              {stackOptions.map((h) => (
                <option key={h.id} value={h.id}>
                  After “{h.title}”, I will do this
                </option>
              ))}
            </select>
            <p className="text-[11px] text-muted-foreground">
              Chaining a new habit to one you already do makes it far easier to remember.
            </p>
          </div>
        </>
      )}

      <div className="grid sm:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="reminderTime" className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-muted-foreground" />
            Reminder
          </Label>
          <Input
            id="reminderTime"
            type="time"
            value={form.reminderTime}
            onChange={(e) => set({ reminderTime: e.target.value })}
            className="h-11 rounded-xl"
          />
          <p className="text-[11px] text-muted-foreground">
            {form.reminderTime ? `Rings at ${form.reminderTime}` : "No reminder at a fixed time"}
          </p>
        </div>
        {form.kind !== "QUIT" && (
          <div className="space-y-2">
            <Label htmlFor="scheduledTime" className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-primary" />
              Scheduled time
            </Label>
            <Input
              id="scheduledTime"
              type="time"
              value={form.scheduledTime}
              onChange={(e) => set({ scheduledTime: e.target.value })}
              className="h-11 rounded-xl"
            />
            <p className="text-[11px] text-muted-foreground">Shows in the day planner. You get a reminder shortly before.</p>
          </div>
        )}
      </div>

      {(form.reminderTime || form.scheduledTime) && <PushPrompt always why="Notifications are off on this device, so this reminder can't reach you." />}

      {/* Character link */}
      <div className="space-y-2">
        <Label>This habit builds…</Label>
        <div className="flex gap-2 overflow-x-auto pb-1">
          {[{ id: "", name: "No character" }, ...ARCHETYPES].map((a) => {
            const suggested = a.id && !form.archetype && suggestArchetype(form.title, form.kind) === a.id;
            return (
              <button
                key={a.id || "none"}
                type="button"
                onClick={() => set({ archetype: a.id })}
                className={cn(
                  "relative shrink-0 w-20 p-1.5 rounded-xl border flex flex-col items-center transition-all",
                  form.archetype === a.id ? "border-primary bg-primary/5 ring-1 ring-primary/30" : "hover:bg-muted",
                  suggested && "border-dashed border-primary/60"
                )}
                title={suggested ? "Suggested from the title" : undefined}
              >
                <div className="w-10 h-10">{a.id ? <CharacterAvatar archetype={a.id} stage={2} animated={false} /> : <span className="flex items-center justify-center h-full text-lg text-muted-foreground">—</span>}</div>
                <span className="text-[10px] font-medium truncate w-full text-center">{a.name.replace("The ", "")}</span>
                {suggested && <span className="absolute -top-1.5 -right-1 text-[9px] px-1 rounded bg-primary text-primary-foreground">tip</span>}
              </button>
            );
          })}
        </div>
        <p className="text-[11px] text-muted-foreground">Completing it gives that character XP on the Character page.</p>
      </div>

      {/* Species */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label>Plant species</Label>
          <span className="text-[11px] text-muted-foreground">Garden level {level}</span>
        </div>
        <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
          {SPECIES.filter((s) => showAllSpecies || s.unlockLevel <= level + 3).map((s) => {
            const locked = level < s.unlockLevel;
            return (
              <button
                key={s.id}
                type="button"
                disabled={locked}
                onClick={() => set({ plantSpecies: s.id })}
                title={locked ? `Unlocks at level ${s.unlockLevel}` : s.blurb}
                className={cn(
                  "relative p-1.5 rounded-xl border flex flex-col items-center transition-all",
                  form.plantSpecies === s.id ? "border-primary bg-primary/5 ring-1 ring-primary/30" : "hover:bg-muted",
                  locked && "opacity-50 cursor-not-allowed"
                )}
              >
                <div className={cn("w-9 h-11", locked && "grayscale")}>
                  <Plant streak={30} species={s.id} animated={false} />
                </div>
                <span className="text-[10px] font-medium truncate w-full text-center">{s.name}</span>
                {locked && (
                  <span className="absolute top-1 right-1 flex items-center text-[9px] text-muted-foreground">
                    <Lock className="w-2.5 h-2.5" />
                    {s.unlockLevel}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        {!showAllSpecies && SPECIES.some((s) => s.unlockLevel > level + 3) && (
          <button type="button" onClick={() => setShowAllSpecies(true)} className="text-xs text-primary hover:underline">
            See all species
          </button>
        )}
      </div>

      <div className="space-y-2">
        <Label>Colour</Label>
        <div className="flex gap-2 flex-wrap">
          {HABIT_COLORS.map((color) => (
            <button
              key={color}
              type="button"
              aria-label={`Colour ${color}`}
              onClick={() => set({ color })}
              className={cn("w-8 h-8 rounded-full transition-transform", form.color === color && "scale-125 ring-2 ring-offset-2 ring-primary")}
              style={{ backgroundColor: color }}
            />
          ))}
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="category">Category</Label>
        <select id="category" className={selectCls} value={form.categoryId} onChange={(e) => set({ categoryId: e.target.value })}>
          <option value="">No category</option>
          {categories?.map((cat) => (
            <option key={cat.id} value={cat.id}>
              {cat.name}
            </option>
          ))}
        </select>
      </div>

      <div className="flex gap-3 pt-2">
        <Button type="submit" disabled={invalid || pending} className="rounded-xl h-11 px-6 btn-glow">
          {pending ? "Saving…" : submitLabel}
        </Button>
        <Link href={cancelHref}>
          <Button type="button" variant="outline" className="rounded-xl h-11">
            Cancel
          </Button>
        </Link>
      </div>
    </form>
  );
}

/** Converts form values to the API's create/update payload. */
export function toHabitPayload(form: HabitFormValues) {
  const flexible = form.kind !== "QUIT" && form.weeklyTarget !== null;
  return {
    title: form.title.trim(),
    description: form.description || undefined,
    color: form.color,
    kind: form.kind,
    plantSpecies: form.plantSpecies,
    frequency: form.kind === "QUIT" ? ("DAILY" as const) : flexible ? ("DAILY" as const) : form.frequency,
    // Flexible habits streak by the week, not by specific days.
    weeklyTarget: form.kind === "QUIT" ? null : form.weeklyTarget,
    customDays: !flexible && form.frequency === "CUSTOM" && form.kind !== "QUIT" ? form.customDays : [],
    targetPerDay: form.targetPerDay,
    unit: form.kind === "TIMER" ? "min" : form.unit || undefined,
    reminderTime: form.reminderTime || undefined,
    scheduledTime: form.kind === "QUIT" ? undefined : form.scheduledTime || undefined,
    categoryId: form.categoryId || undefined,
    stackAfterId: form.kind === "QUIT" ? undefined : form.stackAfterId || undefined,
    cue: form.cue.trim() || undefined,
    archetype: form.archetype || undefined,
  };
}
