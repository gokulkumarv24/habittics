"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  LayoutDashboard, Sprout, Target, BarChart3, CalendarDays, Grid2x2, Timer, BookHeart,
  Flower2, NotebookPen, Users, Settings, Search, X, CheckSquare, Lightbulb, Moon, Swords, Palmtree,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { haptic } from "@/lib/haptics";
import { openCommandPalette } from "@/components/layout/command-palette";

const mobileNav = [
  { name: "Garden", href: "/dashboard", icon: LayoutDashboard },
  { name: "Habits", href: "/habits", icon: Sprout },
  { name: "Tasks", href: "/tasks", icon: CheckSquare },
  { name: "Planner", href: "/planner", icon: CalendarDays },
];

const more = [
  { name: "Island", href: "/island", icon: Palmtree, color: "text-teal-500 bg-teal-500/10" },
  { name: "Character", href: "/character", icon: Swords, color: "text-violet-500 bg-violet-500/10" },
  { name: "Focus", href: "/focus", icon: Timer, color: "text-cyan-500 bg-cyan-500/10" },
  { name: "Goals", href: "/goals", icon: Target, color: "text-amber-500 bg-amber-500/10" },
  { name: "Ideas", href: "/ideas", icon: Lightbulb, color: "text-yellow-500 bg-yellow-500/10" },
  { name: "Shutdown", href: "/shutdown", icon: Moon, color: "text-indigo-500 bg-indigo-500/10" },
  { name: "Journal", href: "/journal", icon: BookHeart, color: "text-rose-500 bg-rose-500/10" },
  { name: "Greenhouse", href: "/greenhouse", icon: Flower2, color: "text-emerald-500 bg-emerald-500/10" },
  { name: "Review", href: "/review", icon: NotebookPen, color: "text-violet-500 bg-violet-500/10" },
  { name: "Partners", href: "/partners", icon: Users, color: "text-sky-500 bg-sky-500/10" },
  { name: "Stats", href: "/analytics", icon: BarChart3, color: "text-teal-500 bg-teal-500/10" },
  { name: "Settings", href: "/settings", icon: Settings, color: "text-stone-500 bg-stone-500/10" },
];

const isActivePath = (pathname: string, href: string) =>
  pathname === href || (href !== "/dashboard" && pathname.startsWith(href + "/"));

export function BottomNav() {
  const pathname = usePathname();
  const [sheet, setSheet] = useState(false);
  const moreActive = more.some((m) => isActivePath(pathname, m.href));

  return (
    <>
      <AnimatePresence>
        {sheet && (
          <>
            <motion.div
              className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm lg:hidden"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSheet(false)}
            />
            <motion.div
              className="fixed inset-x-3 z-50 lg:hidden rounded-3xl bg-card border shadow-float p-4"
              style={{ bottom: "calc(env(safe-area-inset-bottom) + 5.5rem)" }}
              initial={{ y: 40, opacity: 0, scale: 0.96 }}
              animate={{ y: 0, opacity: 1, scale: 1 }}
              exit={{ y: 40, opacity: 0, scale: 0.96 }}
              transition={{ type: "spring", stiffness: 420, damping: 32 }}
              drag="y"
              dragConstraints={{ top: 0, bottom: 0 }}
              dragElastic={{ top: 0, bottom: 0.6 }}
              onDragEnd={(_, info) => info.offset.y > 60 && setSheet(false)}
            >
              <div className="mx-auto w-10 h-1 rounded-full bg-muted mb-3" />
              <div className="grid grid-cols-4 gap-2">
                {more.map((m, i) => (
                  <motion.div key={m.href} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.03 }}>
                    <Link
                      href={m.href}
                      onClick={() => setSheet(false)}
                      className={cn(
                        "flex flex-col items-center gap-1.5 p-2 rounded-2xl active:scale-95 transition-transform",
                        isActivePath(pathname, m.href) && "bg-muted"
                      )}
                    >
                      <span className={cn("w-11 h-11 rounded-2xl flex items-center justify-center", m.color)}>
                        <m.icon className="w-5 h-5" />
                      </span>
                      <span className="text-[11px] font-medium">{m.name}</span>
                    </Link>
                  </motion.div>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setSheet(false);
                    openCommandPalette();
                  }}
                  className="flex flex-col items-center gap-1.5 p-2 rounded-2xl active:scale-95 transition-transform"
                >
                  <span className="w-11 h-11 rounded-2xl flex items-center justify-center text-primary bg-primary/10">
                    <Search className="w-5 h-5" />
                  </span>
                  <span className="text-[11px] font-medium">Search</span>
                </button>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <nav className="fixed bottom-0 left-0 right-0 z-40 lg:hidden safe-area-bottom">
        <div className="mx-3 mb-3 rounded-2xl bg-card/90 dark:bg-card/95 backdrop-blur-2xl border border-border/60 shadow-float">
          <div className="flex items-center justify-around h-16 px-1">
            {mobileNav.map((item) => {
              const isActive = isActivePath(pathname, item.href);
              return (
                <Link
                  key={item.name}
                  href={item.href}
                  onClick={() => haptic("tap")}
                  className={cn(
                    "relative flex flex-col items-center justify-center gap-1 px-3 py-1.5 rounded-xl transition-colors duration-200 min-w-[56px]",
                    isActive ? "text-primary" : "text-muted-foreground active:scale-95"
                  )}
                >
                  {isActive && (
                    <motion.span
                      layoutId="bottom-nav-pill"
                      className="absolute inset-0 rounded-xl bg-primary/10"
                      transition={{ type: "spring", stiffness: 500, damping: 35 }}
                    />
                  )}
                  <item.icon className={cn("relative w-5 h-5 transition-transform duration-200", isActive && "scale-110")} strokeWidth={isActive ? 2.5 : 1.75} />
                  <span className="relative text-[10px] font-semibold">{item.name}</span>
                </Link>
              );
            })}
            <button
              type="button"
              onClick={() => {
                haptic("tap");
                setSheet((s) => !s);
              }}
              aria-expanded={sheet}
              aria-label="More pages"
              className={cn(
                "relative flex flex-col items-center justify-center gap-1 px-3 py-1.5 rounded-xl min-w-[56px]",
                moreActive || sheet ? "text-primary" : "text-muted-foreground"
              )}
            >
              {moreActive && !sheet && (
                <motion.span layoutId="bottom-nav-pill" className="absolute inset-0 rounded-xl bg-primary/10" />
              )}
              {sheet ? <X className="relative w-5 h-5" /> : <Grid2x2 className="relative w-5 h-5" strokeWidth={moreActive ? 2.5 : 1.75} />}
              <span className="relative text-[10px] font-semibold">More</span>
            </button>
          </div>
        </div>
      </nav>
    </>
  );
}
