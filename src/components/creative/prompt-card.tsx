"use client";

import { useState } from "react";
import { Lightbulb, Shuffle, Plus } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { localDateKey } from "@/lib/dates";
import { PROMPTS, promptForDay } from "@/lib/prompts";
import { cn } from "@/lib/utils";

/** Today's creative prompt, with a reshuffle and "answer as an idea". */
export function PromptCard({ className, compact = false }: { className?: string; compact?: boolean }) {
  const [prompt, setPrompt] = useState(() => promptForDay(localDateKey()));
  const [answer, setAnswer] = useState("");
  const utils = trpc.useUtils();
  const create = trpc.idea.create.useMutation({
    onSuccess: () => {
      setAnswer("");
      void utils.idea.invalidate();
      toast.success("Planted in your Idea Garden 💡");
    },
    onError: (e) => toast.error("Couldn't save", { description: e.message }),
  });

  return (
    <div className={cn("relative overflow-hidden rounded-2xl border border-amber-300/40 bg-gradient-to-br from-amber-100/70 via-orange-50/50 to-rose-50/40 dark:from-amber-950/40 dark:via-orange-950/20 dark:to-rose-950/20 p-4", className)}>
      <div className="absolute -right-6 -top-6 w-24 h-24 rounded-full bg-amber-300/30 blur-2xl pointer-events-none" />
      <div className="relative flex items-start gap-3">
        <div className="w-9 h-9 rounded-xl bg-amber-400/20 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
          <Lightbulb className="w-5 h-5" />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[10px] font-semibold uppercase tracking-widest text-amber-700 dark:text-amber-400">Today&apos;s spark</p>
            <button
              type="button"
              onClick={() => setPrompt(PROMPTS[Math.floor(Math.random() * PROMPTS.length)])}
              className="p-1 rounded-md text-amber-700/70 hover:text-amber-700 hover:bg-amber-400/20"
              aria-label="Another prompt"
              title="Another prompt"
            >
              <Shuffle className="w-3.5 h-3.5" />
            </button>
          </div>
          <p className={cn("font-display italic leading-snug mt-1", compact ? "text-base" : "text-lg")}>{prompt}</p>
          {!compact && (
            <form
              className="mt-3 flex gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (answer.trim()) create.mutate({ title: answer.trim().slice(0, 200), body: `Prompt: ${prompt}`, tags: ["spark"], color: "#f59e0b" });
              }}
            >
              <input
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                placeholder="Jot the first thing that comes to mind…"
                maxLength={200}
                className="flex-1 min-w-0 h-9 px-3 rounded-lg border border-amber-300/50 bg-background/80 text-sm focus:outline-none focus:ring-2 focus:ring-amber-400/40"
              />
              <button
                type="submit"
                disabled={!answer.trim() || create.isPending}
                className="h-9 px-3 rounded-lg bg-amber-500 text-white text-sm font-medium flex items-center gap-1 disabled:opacity-50"
              >
                <Plus className="w-4 h-4" /> Save
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
