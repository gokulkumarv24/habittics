"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { Moon, Check, ArrowRight, Star, Droplet, CheckSquare, Timer, CalendarArrowUp } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { addDaysToKey, localDateKey } from "@/lib/dates";
import { isScheduledOnKey, type Frequency } from "@/lib/streak";
import { dueKeyOf } from "@/lib/task-ui";
import { statusOf } from "@/hooks/use-habit-actions";
import { celebrate } from "@/lib/celebrate";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { MOODS } from "@/components/dashboard/mood-checkin";

/**
 * End-of-day shutdown ritual: review → move leftovers to tomorrow → pick
 * tomorrow's Top 3 → one-line reflection. Closing the loop each evening
 * makes the next morning start with a plan instead of a pile.
 */
export default function ShutdownPage() {
  const router = useRouter();
  const utils = trpc.useUtils();
  const today = localDateKey();
  const tomorrow = addDaysToKey(today, 1);
  const { data: habits } = trpc.habit.getAll.useQuery({ dateKey: today });
  const { data: todayTasks } = trpc.task.today.useQuery({ dateKey: today });
  const { data: allTasks } = trpc.task.list.useQuery();
  const { data: focus } = trpc.focus.today.useQuery({ dateKey: today });
  const { data: checkIn } = trpc.checkIn.get.useQuery({ dateKey: today });
  const reschedule = trpc.task.reschedule.useMutation();
  const setTop = trpc.task.setTop.useMutation();
  const saveCheckIn = trpc.checkIn.upsert.useMutation();

  const scheduled = (habits ?? []).filter((h) => h.kind !== "QUIT" && isScheduledOnKey(h.frequency as Frequency, h.customDays, today) && statusOf(h) !== "skipped");
  const watered = scheduled.filter((h) => statusOf(h) === "done").length;
  const done = (todayTasks ?? []).filter((t) => t.status === "DONE");
  const leftovers = (todayTasks ?? []).filter((t) => t.status !== "DONE" && dueKeyOf(t.dueDate) && dueKeyOf(t.dueDate)! <= today);

  const [moved, setMoved] = useState(false);
  const [movedCount, setMovedCount] = useState(0);
  const [picks, setPicks] = useState<string[]>([]);
  const [mood, setMood] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const candidates = useMemo(
    () =>
      (allTasks ?? [])
        .filter((t) => t.status !== "DONE")
        .sort((a, b) => (b.important ? 1 : 0) - (a.important ? 1 : 0) || b.priority - a.priority)
        .slice(0, 12),
    [allTasks]
  );

  const moveLeftovers = async () => {
    if (!leftovers.length) return;
    const r = await reschedule.mutateAsync({ ids: leftovers.map((t) => t.id), toKey: tomorrow });
    setMoved(true);
    setMovedCount(r.moved);
    void utils.task.invalidate();
    toast.success(`Moved ${r.moved} task${r.moved === 1 ? "" : "s"} to tomorrow`);
  };

  const finish = async () => {
    setBusy(true);
    try {
      for (const id of picks) await setTop.mutateAsync({ id, dateKey: tomorrow, on: true }).catch(() => {});
      if (mood) {
        await saveCheckIn.mutateAsync({
          dateKey: today,
          mood,
          note: [checkIn?.note, note.trim()].filter(Boolean).join("\n") || null,
          tags: checkIn?.tags ?? [],
        });
      }
      void utils.invalidate();
      void celebrate("small");
      toast.success("Shutdown complete. Rest well 🌙", { description: picks.length ? `Tomorrow's Top ${picks.length} is ready.` : undefined });
      router.push("/dashboard");
    } finally {
      setBusy(false);
    }
  };

  const Step = ({ n, title, children, doneState }: { n: number; title: string; children: React.ReactNode; doneState?: boolean }) => (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: n * 0.08 }}>
      <Card>
        <CardContent className="p-5">
          <div className="flex items-center gap-3 mb-3">
            <span className={cn("w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold", doneState ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>
              {doneState ? <Check className="w-4 h-4" /> : n}
            </span>
            <p className="font-semibold">{title}</p>
          </div>
          {children}
        </CardContent>
      </Card>
    </motion.div>
  );

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      <div className="relative overflow-hidden rounded-3xl border bg-gradient-to-br from-indigo-500/15 via-violet-500/10 to-slate-500/10 p-6">
        <Moon className="absolute right-5 top-5 w-16 h-16 text-indigo-400/30" />
        <p className="text-xs font-semibold uppercase tracking-widest text-indigo-600 dark:text-indigo-400">Daily shutdown</p>
        <h1 className="text-2xl font-bold tracking-tight mt-1">Close today, open tomorrow</h1>
        <p className="text-sm text-muted-foreground mt-1">Two minutes now means waking up with a plan instead of a pile.</p>
      </div>

      <Step n={1} title="Today in review" doneState>
        <div className="grid grid-cols-3 gap-3 text-center">
          <div className="rounded-xl bg-muted/50 p-3"><Droplet className="w-4 h-4 mx-auto text-emerald-500" /><p className="text-xl font-bold font-mono mt-1">{watered}/{scheduled.length}</p><p className="text-[11px] text-muted-foreground">habits</p></div>
          <div className="rounded-xl bg-muted/50 p-3"><CheckSquare className="w-4 h-4 mx-auto text-indigo-500" /><p className="text-xl font-bold font-mono mt-1">{done.length}</p><p className="text-[11px] text-muted-foreground">tasks done</p></div>
          <div className="rounded-xl bg-muted/50 p-3"><Timer className="w-4 h-4 mx-auto text-sky-500" /><p className="text-xl font-bold font-mono mt-1">{focus?.totalMinutes ?? 0}m</p><p className="text-[11px] text-muted-foreground">focused</p></div>
        </div>
        {done.length > 0 && <p className="text-xs text-muted-foreground mt-3">Wins: {done.slice(0, 4).map((t) => t.title).join(" · ")}{done.length > 4 ? "…" : ""}</p>}
      </Step>

      <Step n={2} title="Move what's left to tomorrow" doneState={moved || leftovers.length === 0}>
        {moved ? (
          <p className="text-sm text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
            <Check className="w-4 h-4" /> Moved {movedCount} task{movedCount === 1 ? "" : "s"} to tomorrow
          </p>
        ) : leftovers.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing left over — clean slate. 🎉</p>
        ) : (
          <>
            <ul className="space-y-1 mb-3">
              {leftovers.map((t) => <li key={t.id} className={cn("text-sm flex items-center gap-2", moved && "text-muted-foreground line-through")}><span className="w-1.5 h-1.5 rounded-full bg-amber-500" /> {t.title}</li>)}
            </ul>
            <Button size="sm" variant="outline" className="rounded-xl" disabled={moved || reschedule.isPending} onClick={moveLeftovers}>
              <CalendarArrowUp className="w-4 h-4 mr-1.5" /> {moved ? "Moved to tomorrow" : `Move ${leftovers.length} to tomorrow`}
            </Button>
          </>
        )}
      </Step>

      <Step n={3} title="Pick tomorrow's Top 3" doneState={picks.length > 0}>
        {candidates.length === 0 ? (
          <p className="text-sm text-muted-foreground">No open tasks. Add some with <kbd className="px-1 rounded border text-[10px]">Q</kbd>.</p>
        ) : (
          <div className="space-y-1">
            {candidates.map((t) => {
              const on = picks.includes(t.id);
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setPicks(on ? picks.filter((p) => p !== t.id) : picks.length < 3 ? [...picks, t.id] : picks)}
                  className={cn("w-full flex items-center gap-3 px-3 py-2 rounded-xl text-left text-sm transition-colors", on ? "bg-amber-500/10" : "hover:bg-muted")}
                >
                  <Star className={cn("w-4 h-4 shrink-0", on ? "text-amber-500" : "text-muted-foreground/40")} fill={on ? "currentColor" : "none"} />
                  <span className="flex-1">{t.title}</span>
                  {t.goal && <span className="text-[10px]" style={{ color: t.goal.color }}>{t.goal.title}</span>}
                </button>
              );
            })}
            <p className="text-[11px] text-muted-foreground pt-1">{picks.length}/3 picked</p>
          </div>
        )}
      </Step>

      <Step n={4} title="How did today feel?" doneState={!!mood}>
        <div className="flex justify-between gap-1">
          {MOODS.map((m) => (
            <button key={m.value} type="button" onClick={() => setMood(m.value)} aria-label={m.label} className={cn("flex-1 py-2 rounded-xl text-2xl transition-all", mood === m.value ? "bg-primary/10 scale-110" : "opacity-60 hover:opacity-100")}>
              {m.emoji}
            </button>
          ))}
        </div>
        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="One thing I'm grateful for / learned today…" className="mt-3 w-full h-10 px-3 rounded-xl border bg-background text-sm" />
      </Step>

      <Button className="w-full h-12 rounded-xl btn-glow" disabled={busy} onClick={finish}>
        {busy ? "Closing the day…" : <>Shut down for today <ArrowRight className="w-4 h-4 ml-2" /></>}
      </Button>
    </div>
  );
}
