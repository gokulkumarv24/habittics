"use client";

import { useEffect, useState } from "react";
import { Plus } from "lucide-react";
import { usePathname } from "next/navigation";
import { Sheet } from "@/components/ui/sheet";
import { QuickAdd, QUICK_ADD_EVENT, QUICK_ADD_HELP } from "@/components/tasks/quick-add";
import { localDateKey } from "@/lib/dates";
import { haptic } from "@/lib/haptics";

/** Global quick-add: mobile floating button, `Q` shortcut, command palette. */
export function QuickAddDialog() {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  useEffect(() => {
    const onOpen = () => setOpen(true);
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName))) return;
      if (e.key.toLowerCase() === "q" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener(QUICK_ADD_EVENT, onOpen);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener(QUICK_ADD_EVENT, onOpen);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  const hideFab = pathname === "/focus" || pathname === "/island" || pathname.startsWith("/habits/new") || pathname.endsWith("/edit");

  return (
    <>
      {!hideFab && (
        <button
          type="button"
          onClick={() => {
            haptic("tap");
            setOpen(true);
          }}
          className="lg:hidden fixed z-40 right-4 w-14 h-14 rounded-2xl bg-gradient-to-br from-primary to-primary/80 text-primary-foreground shadow-lg shadow-primary/30 flex items-center justify-center active:scale-90 transition-transform"
          style={{ bottom: "calc(env(safe-area-inset-bottom) + 6.25rem)" }}
          aria-label="Quick add task"
        >
          <Plus className="w-6 h-6" strokeWidth={2.5} />
        </button>
      )}
      <Sheet open={open} onOpenChange={setOpen} title="Quick add" description="Type naturally — dates, priority, tags and goals are understood.">
        <QuickAdd autoFocus defaults={{ dueKey: localDateKey() }} placeholder="e.g. Draft proposal fri !high @Promotion" onCreated={() => setOpen(false)} />
        <div className="grid grid-cols-2 gap-x-4 gap-y-1 mt-4 text-[11px]">
          {QUICK_ADD_HELP.map(([s, m]) => (
            <div key={s} className="flex justify-between gap-2">
              <code className="font-mono text-primary truncate">{s}</code>
              <span className="text-muted-foreground">{m}</span>
            </div>
          ))}
        </div>
        <p className="text-[11px] text-muted-foreground mt-3">No date typed? It lands on today.</p>
      </Sheet>
    </>
  );
}
