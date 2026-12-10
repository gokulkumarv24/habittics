"use client";

import Link from "next/link";
import { NotebookPen, ArrowRight } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { addDaysToKey, localDateKey, weekStartKeyOf } from "@/lib/dates";

/**
 * Prompts a weekly review on the last day of the week, and for the first two
 * days of the next week if last week hasn't been reviewed yet.
 */
export function ReviewBanner() {
  const { data: settings } = trpc.user.getSettings.useQuery();
  const today = localDateKey();
  const thisWeek = weekStartKeyOf(today, settings?.weekStartDay ?? 1);
  const dayIndex = Math.round((Date.parse(today) - Date.parse(thisWeek)) / 86_400_000);
  const target = dayIndex === 6 ? thisWeek : dayIndex <= 1 ? addDaysToKey(thisWeek, -7) : null;

  const { data: reviewed } = trpc.review.hasReviewed.useQuery(
    { weekStartKey: target ?? thisWeek },
    { enabled: !!target && !!settings }
  );
  if (!target || reviewed !== false) return null;

  return (
    <Link
      href={`/review?week=${target}`}
      className="group flex items-center gap-3 p-3.5 rounded-2xl border border-violet-300/40 bg-gradient-to-r from-violet-500/10 via-fuchsia-500/5 to-transparent hover:border-violet-400/60 transition-colors animate-slide-up"
    >
      <div className="w-10 h-10 rounded-xl bg-violet-500/15 text-violet-600 dark:text-violet-400 flex items-center justify-center">
        <NotebookPen className="w-5 h-5" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold">Your weekly review is ready</p>
        <p className="text-xs text-muted-foreground">2 minutes to celebrate wins and plan next week · +25 XP</p>
      </div>
      <ArrowRight className="w-4 h-4 text-muted-foreground group-hover:translate-x-1 transition-transform" />
    </Link>
  );
}
