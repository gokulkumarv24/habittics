"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { Command } from "cmdk";
import {
  BarChart3, BookHeart, CalendarDays, Droplet, Flower2, Keyboard, LayoutDashboard, Moon, NotebookPen,
  Plus, Search, Settings, Sprout, Target, Timer, Users, Coffee, CheckSquare, Columns3, Grid2x2, Rocket, Lightbulb, MoonStar, Swords, Palmtree,
} from "lucide-react";
import { trpc } from "@/lib/trpc";
import { localDateKey } from "@/lib/dates";
import { isScheduledOnKey, type Frequency } from "@/lib/streak";
import { useHabitActions, statusOf } from "@/hooks/use-habit-actions";
import { useFocusStore } from "@/components/focus/focus-store";
import { openQuickAdd } from "@/components/tasks/quick-add";

export const OPEN_PALETTE_EVENT = "habitflow:open-palette";
export const openCommandPalette = () => window.dispatchEvent(new Event(OPEN_PALETTE_EVENT));

const PAGES = [
  { name: "Garden", href: "/dashboard", icon: LayoutDashboard, keys: "g d" },
  { name: "Habits", href: "/habits", icon: Sprout, keys: "g h" },
  { name: "Tasks", href: "/tasks", icon: CheckSquare, keys: "g t" },
  { name: "Planner", href: "/planner", icon: CalendarDays, keys: "g p" },
  { name: "Goals", href: "/goals", icon: Target, keys: "g o" },
  { name: "Idea Garden", href: "/ideas", icon: Lightbulb, keys: "g i" },
  { name: "Daily shutdown", href: "/shutdown", icon: MoonStar, keys: "g x" },
  { name: "Focus timer", href: "/focus", icon: Timer, keys: "g f" },
  { name: "Journal & mood", href: "/journal", icon: BookHeart, keys: "g j" },
  { name: "Habit Island (3D)", href: "/island", icon: Palmtree, keys: "g l" },
  { name: "Character & badges", href: "/character", icon: Swords, keys: "g c" },
  { name: "Greenhouse", href: "/greenhouse", icon: Flower2, keys: "g g" },
  { name: "Weekly review", href: "/review", icon: NotebookPen, keys: "g r" },
  { name: "Partners", href: "/partners", icon: Users, keys: "g u" },
  { name: "Analytics", href: "/analytics", icon: BarChart3, keys: "g a" },
  { name: "Settings", href: "/settings", icon: Settings, keys: "g s" },
];

const GOTO: Record<string, string> = Object.fromEntries(PAGES.map((p) => [p.keys.split(" ")[1], p.href]));

function isTyping(e: KeyboardEvent) {
  const t = e.target as HTMLElement | null;
  return !!t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));
}

export function CommandPalette() {
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const [open, setOpen] = useState(false);
  const [help, setHelp] = useState(false);
  const pendingG = useRef<number>(0);
  const todayKey = localDateKey();
  const { data: habits } = trpc.habit.getAll.useQuery({ dateKey: todayKey }, { enabled: open });
  const { setStatus } = useHabitActions();
  const startFocus = useFocusStore((s) => s.start);

  const go = useCallback(
    (href: string) => {
      setOpen(false);
      router.push(href);
    },
    [router]
  );

  useEffect(() => {
    const onOpen = () => setOpen(true);
    window.addEventListener(OPEN_PALETTE_EVENT, onOpen);

    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((o) => !o);
        return;
      }
      if (isTyping(e) || e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (Date.now() - pendingG.current < 900 && GOTO[k]) {
        e.preventDefault();
        pendingG.current = 0;
        router.push(GOTO[k]);
        return;
      }
      if (k === "g") pendingG.current = Date.now();
      else if (k === "n") {
        e.preventDefault();
        router.push("/habits/new");
      } else if (e.key === "?") {
        e.preventDefault();
        setHelp((h) => !h);
      } else if (k === "/") {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener(OPEN_PALETTE_EVENT, onOpen);
      window.removeEventListener("keydown", onKey);
    };
  }, [router]);

  const pending =
    habits?.filter(
      (h) =>
        h.kind !== "QUIT" &&
        isScheduledOnKey(h.frequency as Frequency, h.customDays, todayKey) &&
        statusOf(h) === "none"
    ) ?? [];

  const item =
    "flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm cursor-pointer aria-selected:bg-primary/10 aria-selected:text-primary";

  return (
    <>
      <Command.Dialog
        open={open}
        onOpenChange={setOpen}
        label="Command palette"
        overlayClassName="fixed inset-0 z-[70] bg-black/40 backdrop-blur-sm animate-fade-in"
        contentClassName="fixed z-[71] left-1/2 top-[12vh] -translate-x-1/2 w-[calc(100%-2rem)] max-w-xl rounded-2xl border bg-card shadow-float overflow-hidden animate-scale-in"
      >
        <div className="flex items-center gap-2 px-4 border-b">
          <Search className="w-4 h-4 text-muted-foreground" />
          <Command.Input
            placeholder="Search pages, water a habit, start focus…"
            className="flex-1 h-12 bg-transparent outline-none text-sm placeholder:text-muted-foreground"
          />
          <kbd className="hidden sm:inline text-[10px] px-1.5 py-0.5 rounded border text-muted-foreground">ESC</kbd>
        </div>
        <Command.List className="max-h-[60vh] overflow-y-auto p-2">
          <Command.Empty className="py-8 text-center text-sm text-muted-foreground">Nothing found.</Command.Empty>

          {pending.length > 0 && (
            <Command.Group heading="Water today" className="text-[11px] text-muted-foreground px-1 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5">
              {pending.map((h) => (
                <Command.Item
                  key={h.id}
                  value={`water ${h.title}`}
                  onSelect={() => {
                    setOpen(false);
                    void setStatus(h, "done");
                  }}
                  className={item}
                >
                  <Droplet className="w-4 h-4 text-primary" /> Water “{h.title}”
                </Command.Item>
              ))}
              {pending.map((h) => (
                <Command.Item
                  key={`rest-${h.id}`}
                  value={`rest skip ${h.title}`}
                  onSelect={() => {
                    setOpen(false);
                    void setStatus(h, "skipped");
                  }}
                  className={item}
                >
                  <Coffee className="w-4 h-4 text-amber-500" /> Rest “{h.title}” today
                </Command.Item>
              ))}
            </Command.Group>
          )}

          <Command.Group heading="Actions" className="text-[11px] text-muted-foreground px-1 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5">
            <Command.Item value="new task add todo quick" onSelect={() => { setOpen(false); openQuickAdd(); }} className={item}>
              <CheckSquare className="w-4 h-4" /> Add a task <Kbd>Q</Kbd>
            </Command.Item>
            <Command.Item value="task board kanban" onSelect={() => go("/tasks?view=board")} className={item}>
              <Columns3 className="w-4 h-4" /> Open task board
            </Command.Item>
            <Command.Item value="eisenhower matrix urgent important" onSelect={() => go("/tasks?view=matrix")} className={item}>
              <Grid2x2 className="w-4 h-4" /> Prioritise with the Eisenhower matrix
            </Command.Item>
            <Command.Item value="sprint burndown week agile" onSelect={() => go("/tasks?view=sprint")} className={item}>
              <Rocket className="w-4 h-4" /> This week&apos;s sprint
            </Command.Item>
            <Command.Item value="new habit plant" onSelect={() => go("/habits/new")} className={item}>
              <Plus className="w-4 h-4" /> Plant a new habit <Kbd>N</Kbd>
            </Command.Item>
            <Command.Item value="capture idea brainstorm creative" onSelect={() => go("/ideas")} className={item}>
              <Lightbulb className="w-4 h-4" /> Capture an idea
            </Command.Item>
            <Command.Item value="shutdown end of day plan tomorrow review" onSelect={() => go("/shutdown")} className={item}>
              <MoonStar className="w-4 h-4" /> Daily shutdown — plan tomorrow
            </Command.Item>
            <Command.Item value="new goal" onSelect={() => go("/goals/new")} className={item}>
              <Target className="w-4 h-4" /> Create a goal
            </Command.Item>
            <Command.Item
              value="start focus 25 pomodoro"
              onSelect={() => {
                startFocus({ minutes: 25, label: "Focus" });
                go("/focus");
              }}
              className={item}
            >
              <Timer className="w-4 h-4" /> Start a 25-minute focus session
            </Command.Item>
            <Command.Item value="mood check-in journal" onSelect={() => go("/journal")} className={item}>
              <BookHeart className="w-4 h-4" /> Log today&apos;s mood
            </Command.Item>
            <Command.Item
              value="toggle theme dark light"
              onSelect={() => {
                setTheme(theme === "dark" ? "light" : "dark");
                setOpen(false);
              }}
              className={item}
            >
              <Moon className="w-4 h-4" /> Toggle dark mode
            </Command.Item>
            <Command.Item value="keyboard shortcuts help" onSelect={() => { setOpen(false); setHelp(true); }} className={item}>
              <Keyboard className="w-4 h-4" /> Keyboard shortcuts <Kbd>?</Kbd>
            </Command.Item>
          </Command.Group>

          <Command.Group heading="Go to" className="text-[11px] text-muted-foreground px-1 [&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5">
            {PAGES.map((p) => (
              <Command.Item key={p.href} value={`go ${p.name}`} onSelect={() => go(p.href)} className={item}>
                <p.icon className="w-4 h-4" /> {p.name} <Kbd>{p.keys.toUpperCase()}</Kbd>
              </Command.Item>
            ))}
          </Command.Group>
        </Command.List>
      </Command.Dialog>

      {help && (
        <div className="fixed inset-0 z-[72] flex items-center justify-center p-4 bg-black/40 backdrop-blur-sm animate-fade-in" onClick={() => setHelp(false)}>
          <div className="w-full max-w-md rounded-2xl border bg-card p-5 shadow-float animate-scale-in" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Keyboard shortcuts">
            <h2 className="font-semibold mb-3 flex items-center gap-2"><Keyboard className="w-4 h-4" /> Keyboard shortcuts</h2>
            <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm">
              {[
                ["Command palette", "Ctrl K"],
                ["Search", "/"],
                ["New habit", "N"],
                ["Quick add task", "Q"],
                ["Collapse sidebar", "["],
                ["This help", "?"],
                ["Water focused habit", "Enter"],
                ["Rest focused habit", "S"],
                ...PAGES.map((p) => [p.name, p.keys.toUpperCase()]),
              ].map(([label, keys]) => (
                <div key={label} className="flex items-center justify-between gap-2">
                  <span className="text-muted-foreground truncate">{label}</span>
                  <Kbd>{keys}</Kbd>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="ml-auto text-[10px] font-mono px-1.5 py-0.5 rounded border bg-muted/50 text-muted-foreground whitespace-nowrap">
      {children}
    </kbd>
  );
}
