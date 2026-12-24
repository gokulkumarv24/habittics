"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "framer-motion";
import {
  LayoutDashboard, Sprout, Target, BarChart3, Settings, Calendar, TrendingUp, Flower2, CalendarDays, X,
  Leaf, Timer, BookHeart, NotebookPen, Users, Search, CheckSquare, PanelLeftClose, PanelLeftOpen, Plus, Lightbulb, Swords, Palmtree,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { trpc } from "@/lib/trpc";
import { localDateKey } from "@/lib/dates";
import { openCommandPalette } from "@/components/layout/command-palette";
import { openQuickAdd } from "@/components/tasks/quick-add";

type NavItem = { name: string; href: string; icon: typeof Sprout; color: string; bg: string };

const SECTIONS: { title: string; items: NavItem[] }[] = [
  {
    title: "Today",
    items: [
      { name: "Garden", href: "/dashboard", icon: LayoutDashboard, color: "text-emerald-500", bg: "bg-emerald-500/10" },
      { name: "Tasks", href: "/tasks", icon: CheckSquare, color: "text-indigo-500", bg: "bg-indigo-500/10" },
      { name: "Planner", href: "/planner", icon: CalendarDays, color: "text-sky-500", bg: "bg-sky-500/10" },
      { name: "Focus", href: "/focus", icon: Timer, color: "text-cyan-500", bg: "bg-cyan-500/10" },
    ],
  },
  {
    title: "Grow",
    items: [
      { name: "Habits", href: "/habits", icon: Sprout, color: "text-green-500", bg: "bg-green-500/10" },
      { name: "Goals", href: "/goals", icon: Target, color: "text-amber-500", bg: "bg-amber-500/10" },
      { name: "Ideas", href: "/ideas", icon: Lightbulb, color: "text-yellow-500", bg: "bg-yellow-500/10" },
      { name: "Journal", href: "/journal", icon: BookHeart, color: "text-rose-500", bg: "bg-rose-500/10" },
      { name: "Review", href: "/review", icon: NotebookPen, color: "text-violet-500", bg: "bg-violet-500/10" },
    ],
  },
  {
    title: "You",
    items: [
      { name: "Island", href: "/island", icon: Palmtree, color: "text-teal-500", bg: "bg-teal-500/10" },
      { name: "Character", href: "/character", icon: Swords, color: "text-violet-500", bg: "bg-violet-500/10" },
      { name: "Greenhouse", href: "/greenhouse", icon: Flower2, color: "text-emerald-600", bg: "bg-emerald-600/10" },
      { name: "Partners", href: "/partners", icon: Users, color: "text-sky-600", bg: "bg-sky-600/10" },
      { name: "Analytics", href: "/analytics", icon: BarChart3, color: "text-teal-500", bg: "bg-teal-500/10" },
      { name: "Settings", href: "/settings", icon: Settings, color: "text-stone-500", bg: "bg-stone-500/10" },
    ],
  },
];

const goalSubNav = [
  { name: "Weekly", href: "/goals/weekly", icon: Calendar },
  { name: "Monthly", href: "/goals/monthly", icon: TrendingUp },
  { name: "Yearly", href: "/goals/yearly", icon: Flower2 },
];

export function Sidebar({
  open,
  onClose,
  collapsed = false,
  onToggleCollapsed,
}: {
  open?: boolean;
  onClose?: () => void;
  collapsed?: boolean;
  onToggleCollapsed?: () => void;
}) {
  const pathname = usePathname();
  const { data: garden } = trpc.garden.stats.useQuery(undefined, { staleTime: 60_000 });
  const { data: today } = trpc.task.today.useQuery({ dateKey: localDateKey() }, { staleTime: 30_000 });
  const openTasks = today?.filter((t) => t.status !== "DONE").length ?? 0;
  // The rail is desktop-only; the mobile drawer always shows labels.
  const rail = collapsed;

  return (
    <>
      {open && <div className="fixed inset-0 z-40 bg-black/40 backdrop-blur-sm lg:hidden" onClick={onClose} />}

      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex flex-col min-h-screen transition-[transform,width] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] lg:sticky lg:top-0 lg:h-screen lg:translate-x-0",
          "glass-sidebar w-72",
          rail ? "lg:w-[76px]" : "lg:w-64",
          open ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        )}
        style={{ paddingTop: "env(safe-area-inset-top)" }}
      >
        {/* Brand */}
        <div className={cn("flex items-center justify-between py-4 border-b border-border/50", rail ? "lg:px-4 px-5" : "px-5")}>
          <Link href="/dashboard" className="flex items-center gap-3 min-w-0" onClick={onClose}>
            <div className="logo-mark w-9 h-9 rounded-xl flex items-center justify-center shrink-0">
              <Leaf className="w-4.5 h-4.5 text-white" />
            </div>
            <div className={cn("min-w-0", rail && "lg:hidden")}>
              <span className="text-[15px] font-bold tracking-tight font-display">HabitFlow</span>
              <p className="text-[10px] text-muted-foreground font-medium leading-none mt-0.5">Grow your garden</p>
            </div>
          </Link>
          <button type="button" onClick={onClose} className="lg:hidden p-1.5 rounded-lg hover:bg-accent" aria-label="Close navigation menu">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Actions */}
        <div className={cn("pt-4 space-y-2", rail ? "lg:px-3 px-3" : "px-3")}>
          <button
            type="button"
            onClick={() => {
              onClose?.();
              openQuickAdd();
            }}
            className={cn(
              "w-full flex items-center gap-2 rounded-xl bg-gradient-to-r from-primary to-primary/80 text-primary-foreground text-sm font-semibold shadow-md shadow-primary/25 hover:shadow-primary/40 hover:-translate-y-px transition-all",
              rail ? "lg:justify-center lg:h-10 px-3 py-2.5" : "px-3 py-2.5"
            )}
            title="Quick add task (Q)"
          >
            <Plus className="w-4 h-4 shrink-0" strokeWidth={2.5} />
            <span className={cn("flex-1 text-left", rail && "lg:hidden")}>New task</span>
            <kbd className={cn("text-[10px] font-mono px-1.5 py-0.5 rounded bg-white/20", rail && "lg:hidden")}>Q</kbd>
          </button>
          <button
            type="button"
            onClick={() => {
              onClose?.();
              openCommandPalette();
            }}
            className={cn(
              "w-full flex items-center gap-2 rounded-xl border border-border/60 bg-background/50 text-sm text-muted-foreground hover:text-foreground hover:border-primary/30 transition-colors",
              rail ? "lg:justify-center lg:h-10 px-3 py-2" : "px-3 py-2"
            )}
            title="Search (Ctrl K)"
          >
            <Search className="w-4 h-4 shrink-0" />
            <span className={cn("flex-1 text-left", rail && "lg:hidden")}>Search…</span>
            <kbd className={cn("text-[10px] font-mono px-1.5 py-0.5 rounded border", rail && "lg:hidden")}>Ctrl K</kbd>
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 px-3 py-3 overflow-y-auto overflow-x-hidden">
          {SECTIONS.map((section) => (
            <div key={section.title} className="mb-2">
              <p className={cn("px-3 mb-1 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/60", rail && "lg:text-center lg:px-0")}>
                <span className={cn(rail && "lg:hidden")}>{section.title}</span>
                {rail && <span className="hidden lg:inline">·</span>}
              </p>
              {section.items.map((item) => {
                const isActive = pathname === item.href || (item.href !== "/dashboard" && pathname.startsWith(item.href + "/"));
                const badge = item.href === "/tasks" && openTasks > 0 ? openTasks : null;
                return (
                  <div key={item.name}>
                    <Link
                      href={item.href}
                      onClick={onClose}
                      title={rail ? item.name : undefined}
                      className={cn(
                        "group relative flex items-center gap-3 px-2.5 py-1.5 rounded-xl text-sm font-medium transition-colors duration-200",
                        rail && "lg:justify-center lg:px-0",
                        isActive ? "text-primary" : "text-muted-foreground hover:bg-accent hover:text-foreground"
                      )}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="sidebar-active"
                          className="absolute inset-0 rounded-xl bg-primary/10 shadow-sm"
                          transition={{ type: "spring", stiffness: 500, damping: 38 }}
                        />
                      )}
                      <div
                        className={cn(
                          "relative flex-shrink-0 w-7 h-7 rounded-lg flex items-center justify-center transition-all duration-200",
                          isActive ? `${item.bg} ${item.color}` : "bg-muted/60 group-hover:bg-muted group-hover:scale-105"
                        )}
                      >
                        <item.icon className="w-4 h-4" />
                        {badge && rail && (
                          <span className="hidden lg:flex absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-primary text-primary-foreground text-[9px] font-bold items-center justify-center">{badge}</span>
                        )}
                      </div>
                      <span className={cn("relative flex-1", rail && "lg:hidden")}>{item.name}</span>
                      {badge && (
                        <span className={cn("relative text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-primary/15 text-primary", rail && "lg:hidden")}>{badge}</span>
                      )}
                    </Link>
                    {item.name === "Goals" && pathname.startsWith("/goals") && !rail && (
                      <div className="ml-6 mt-1 mb-1 pl-4 border-l border-border/60 space-y-0.5">
                        {goalSubNav.map((sub) => (
                          <Link
                            key={sub.name}
                            href={sub.href}
                            className={cn(
                              "flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors",
                              pathname === sub.href ? "text-primary bg-primary/8" : "text-muted-foreground hover:text-foreground hover:bg-accent"
                            )}
                          >
                            <sub.icon className="w-3.5 h-3.5" />
                            {sub.name}
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </nav>

        {/* Footer — level + collapse */}
        <div className={cn("py-3 border-t border-border/50 space-y-2", rail ? "lg:px-3 px-4" : "px-4")}>
          <Link
            href="/greenhouse"
            onClick={onClose}
            title={rail ? `Garden level ${garden?.level ?? 1}` : undefined}
            className={cn(
              "block rounded-xl bg-gradient-to-r from-primary/8 to-emerald-500/6 border border-primary/15 hover:border-primary/30 transition-colors",
              rail ? "lg:p-2 px-3 py-2.5" : "px-3 py-2.5"
            )}
          >
            <div className={cn("flex items-center gap-2.5", rail && "lg:justify-center")}>
              <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-primary/20 to-emerald-500/20 flex items-center justify-center shrink-0 text-[11px] font-bold text-primary">
                {rail ? <span className="hidden lg:inline">{garden?.level ?? 1}</span> : null}
                <Sprout className={cn("w-3.5 h-3.5", rail && "lg:hidden")} />
              </div>
              <div className={cn("flex-1 min-w-0", rail && "lg:hidden")}>
                <p className="text-[11px] font-semibold">Garden level {garden?.level ?? 1}</p>
                <p className="text-[10px] text-muted-foreground">{garden ? `${garden.intoLevel}/${garden.levelSize} XP` : "Plant. Water. Bloom."}</p>
              </div>
            </div>
            <div className={cn("mt-2 h-1 rounded-full bg-muted overflow-hidden", rail && "lg:hidden")}>
              <div className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-lime-400 transition-all duration-700" style={{ width: `${garden?.pct ?? 0}%` }} />
            </div>
          </Link>
          {onToggleCollapsed && (
            <button
              type="button"
              onClick={onToggleCollapsed}
              className={cn("hidden lg:flex w-full items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs text-muted-foreground hover:bg-accent hover:text-foreground", rail && "justify-center px-0")}
              aria-label={rail ? "Expand sidebar" : "Collapse sidebar"}
              title={rail ? "Expand sidebar ([)" : "Collapse sidebar ([)"}
            >
              {rail ? <PanelLeftOpen className="w-4 h-4" /> : <><PanelLeftClose className="w-4 h-4" /> Collapse</>}
            </button>
          )}
        </div>
      </aside>
    </>
  );
}
