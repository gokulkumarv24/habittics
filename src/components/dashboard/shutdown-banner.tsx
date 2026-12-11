"use client";

import Link from "next/link";
import { Moon, ArrowRight } from "lucide-react";

/** Evening nudge (after 5pm) to close the day with the shutdown ritual. */
export function ShutdownBanner() {
  const hour = new Date().getHours();
  if (hour < 17) return null;
  return (
    <Link
      href="/shutdown"
      className="group flex items-center gap-3 p-3.5 rounded-2xl border border-indigo-300/40 bg-gradient-to-r from-indigo-500/10 via-violet-500/5 to-transparent hover:border-indigo-400/60 transition-colors animate-slide-up"
    >
      <div className="w-10 h-10 rounded-xl bg-indigo-500/15 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
        <Moon className="w-5 h-5" />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-semibold">Ready to close the day?</p>
        <p className="text-xs text-muted-foreground">Move leftovers, pick tomorrow&apos;s Top 3 and reflect — 2 minutes.</p>
      </div>
      <ArrowRight className="w-4 h-4 text-muted-foreground group-hover:translate-x-1 transition-transform" />
    </Link>
  );
}
