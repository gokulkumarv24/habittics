"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { localDateKey } from "@/lib/dates";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export const MOODS = [
  { value: 1, emoji: "😞", label: "Awful", color: "bg-rose-500" },
  { value: 2, emoji: "😕", label: "Low", color: "bg-orange-400" },
  { value: 3, emoji: "😐", label: "Okay", color: "bg-amber-400" },
  { value: 4, emoji: "🙂", label: "Good", color: "bg-lime-500" },
  { value: 5, emoji: "😄", label: "Great", color: "bg-emerald-500" },
] as const;

export const MOOD_TAGS = ["work", "family", "friends", "exercise", "sleep", "health", "learning", "stress", "rest", "outdoors"];

/** Compact daily mood + one-line journal check-in. */
export function MoodCheckIn({ compact = false }: { compact?: boolean }) {
  const dateKey = localDateKey();
  const utils = trpc.useUtils();
  const { data: existing, isLoading } = trpc.checkIn.get.useQuery({ dateKey });
  const [mood, setMood] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (existing) {
      setMood(existing.mood);
      setNote(existing.note ?? "");
      setTags(existing.tags);
    }
  }, [existing]);

  const save = trpc.checkIn.upsert.useMutation({
    onSuccess: () => {
      void utils.checkIn.invalidate();
      void utils.garden.invalidate();
      setEditing(false);
      toast.success("Checked in 🌤️", { description: "+5 XP for your garden" });
    },
    onError: (e) => toast.error("Couldn't save check-in", { description: e.message }),
  });

  if (isLoading) return <div className="h-32 rounded-xl shimmer" />;

  const done = existing && !editing;
  const current = MOODS.find((m) => m.value === (existing?.mood ?? mood));

  return (
    <Card className="card-lift overflow-hidden">
      <CardContent className="p-4">
        <div className="flex items-center justify-between mb-3">
          <p className="text-sm font-semibold">{done ? "Today's check-in" : "How are you feeling?"}</p>
          {done ? (
            <button type="button" className="text-xs text-primary hover:underline" onClick={() => setEditing(true)}>
              Edit
            </button>
          ) : (
            !compact && <Link href="/journal" className="text-xs text-muted-foreground hover:text-primary">Journal →</Link>
          )}
        </div>

        {done && current ? (
          <div className="flex items-center gap-3">
            <span className="text-3xl animate-pop">{current.emoji}</span>
            <div className="min-w-0">
              <p className="text-sm font-medium">{current.label}</p>
              {existing.note && <p className="text-xs text-muted-foreground truncate">{existing.note}</p>}
              {existing.tags.length > 0 && (
                <p className="text-[11px] text-muted-foreground">{existing.tags.map((t) => `#${t}`).join(" ")}</p>
              )}
            </div>
          </div>
        ) : (
          <>
            <div className="flex justify-between gap-1">
              {MOODS.map((m) => (
                <button
                  key={m.value}
                  type="button"
                  onClick={() => {
                    haptic("tap");
                    setMood(m.value);
                  }}
                  aria-label={m.label}
                  aria-pressed={mood === m.value}
                  className={cn(
                    "flex-1 flex flex-col items-center gap-0.5 py-2 rounded-xl transition-all",
                    mood === m.value ? "bg-primary/10 scale-110" : "hover:bg-muted opacity-70 hover:opacity-100"
                  )}
                >
                  <span className="text-2xl">{m.emoji}</span>
                  <span className="text-[10px] text-muted-foreground">{m.label}</span>
                </button>
              ))}
            </div>
            <AnimatePresence>
              {mood !== null && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  className="overflow-hidden"
                >
                  <textarea
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="One line about today (optional)"
                    maxLength={2000}
                    rows={2}
                    className="mt-3 w-full rounded-xl border bg-background px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary/30"
                  />
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {MOOD_TAGS.map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setTags((cur) => (cur.includes(t) ? cur.filter((x) => x !== t) : cur.length < 8 ? [...cur, t] : cur))}
                        className={cn(
                          "text-[11px] px-2 py-0.5 rounded-full border transition-colors",
                          tags.includes(t) ? "bg-primary text-primary-foreground border-primary" : "hover:bg-muted"
                        )}
                      >
                        #{t}
                      </button>
                    ))}
                  </div>
                  <Button
                    size="sm"
                    className="mt-3 w-full rounded-xl"
                    disabled={save.isPending}
                    onClick={() => save.mutate({ dateKey, mood: mood!, note: note.trim() || null, tags })}
                  >
                    {save.isPending ? "Saving…" : "Save check-in"}
                  </Button>
                </motion.div>
              )}
            </AnimatePresence>
          </>
        )}
      </CardContent>
    </Card>
  );
}
