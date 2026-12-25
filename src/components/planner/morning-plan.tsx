"use client";

import { useState } from "react";
import { Check, CornerDownRight, Droplet, Star, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { spell } from "./now-card";

export interface MorningPlanProps {
  open: boolean;
  onClose: () => void;
  carry: { count: number; from: string; run: () => Promise<unknown> };
  tasks: { id: string; title: string; top: boolean; note?: string }[];
  onStar: (id: string, on: boolean) => void;
  /** Due habits without a time, each with a free spot */
  habits: { id: string; title: string; suggestion: string | null }[];
  onPlaceHabit: (id: string, time: string) => Promise<unknown>;
  intention: string;
  onIntention: (text: string) => void;
  plannedMinutes: number;
  freeMinutes: number;
  canAutoPlan: boolean;
  onAutoPlan: () => Promise<unknown>;
  onFinish: () => void;
}

/** Four small steps, about two minutes. Every step can be skipped. */
export function MorningPlan(p: MorningPlanProps) {
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [text, setText] = useState<string | null>(null);
  const run = async (f: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await f();
    } finally {
      setBusy(false);
    }
  };
  const close = () => (setStep(0), setText(null), p.onClose());
  const stars = p.tasks.filter((t) => t.top).length;
  const load = p.plannedMinutes + p.freeMinutes ? p.plannedMinutes / (p.plannedMinutes + p.freeMinutes) : 0;
  const titles = ["Anything left from before?", "What are today's Top 3?", "When will your habits happen?", "Does the day fit?"];

  return (
    <Sheet open={p.open} onOpenChange={(o) => !o && close()} title={titles[step]} description={`Step ${step + 1} of 4`}>
      <div className="min-h-[11rem] space-y-3">
        {step === 0 && (p.carry.count ? (
          <>
            <p className="text-sm">{p.carry.count} {p.carry.count === 1 ? "block" : "blocks"} from {p.carry.from} {p.carry.count === 1 ? "isn't" : "aren't"} done.</p>
            <Button variant="outline" className="w-full rounded-xl justify-start" disabled={busy} onClick={() => run(p.carry.run)}><CornerDownRight className="w-4 h-4 mr-2" /> Bring {p.carry.count === 1 ? "it" : "them"} to today</Button>
          </>
        ) : <p className="text-sm text-muted-foreground flex items-center gap-2"><Check className="w-4 h-4 text-primary" /> Nothing left over. A clean start.</p>)}

        {step === 1 && (p.tasks.length ? (
          <ul className="space-y-1.5">
            {p.tasks.map((t) => (
              <li key={t.id}>
                <button type="button" aria-pressed={t.top} disabled={!t.top && stars >= 3} onClick={() => p.onStar(t.id, !t.top)} className={cn("w-full text-left rounded-xl border px-3 py-2.5 flex items-center gap-2.5 text-sm disabled:opacity-50", t.top ? "border-amber-400 bg-amber-500/10" : "hover:bg-muted")}>
                  <Star className={cn("w-4 h-4 shrink-0", t.top ? "text-amber-500 fill-amber-500" : "text-muted-foreground")} /> <span className="flex-1 min-w-0 truncate">{t.title}</span>
                  {t.note && <span className="text-[11px] text-muted-foreground">{t.note}</span>}
                </button>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-muted-foreground">No open tasks. You can add blocks straight to the timeline.</p>)}

        {step === 2 && (p.habits.length ? (
          <ul className="space-y-1.5">
            {p.habits.map((h) => (
              <li key={h.id} className="rounded-xl border px-3 py-2 flex items-center gap-2 text-sm">
                <Droplet className="w-4 h-4 text-sky-500 shrink-0" /> <span className="flex-1 min-w-0 truncate">{h.title}</span>
                {h.suggestion ? <Button size="sm" variant="outline" className="rounded-lg h-8" disabled={busy} onClick={() => run(() => p.onPlaceHabit(h.id, h.suggestion!))}>Put at {h.suggestion}</Button> : <span className="text-xs text-muted-foreground">No free spot</span>}
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-muted-foreground flex items-center gap-2"><Check className="w-4 h-4 text-primary" /> Every habit due today has a time.</p>)}

        {step === 3 && (
          <>
            <div>
              <div className="flex justify-between text-sm"><span>{spell(p.plannedMinutes)} planned</span><span className="text-muted-foreground">{spell(p.freeMinutes)} free</span></div>
              <div className="mt-1.5 h-2 rounded-full bg-muted overflow-hidden"><div className={cn("h-full", load > 0.8 ? "bg-amber-500" : "bg-primary")} style={{ width: `${Math.round(load * 100)}%` }} /></div>
              <p className="mt-1.5 text-xs text-muted-foreground">{load > 0.8 ? "That's very full. Days rarely go exactly to plan, so consider moving something." : load < 0.15 ? "Plenty of room." : "Good. You've left room for surprises."}</p>
            </div>
            {p.canAutoPlan && <Button variant="outline" className="w-full rounded-xl justify-start" disabled={busy} onClick={() => run(p.onAutoPlan)}><Wand2 className="w-4 h-4 mr-2" /> Put my top tasks into free time</Button>}
            <label className="block text-xs text-muted-foreground space-y-1">Today will be a win if I…
              <input value={text ?? p.intention} onChange={(e) => setText(e.target.value)} maxLength={500} className="w-full h-10 px-3 rounded-xl border bg-background text-sm text-foreground" />
            </label>
          </>
        )}
      </div>
      <div className="mt-4 flex gap-2">
        {step > 0 && <Button variant="outline" className="rounded-xl" onClick={() => setStep(step - 1)}>Back</Button>}
        <Button
          className="flex-1 rounded-xl h-11"
          disabled={busy}
          onClick={() => {
            if (step < 3) return setStep(step + 1);
            if (text !== null && text !== p.intention) p.onIntention(text);
            p.onFinish();
            close();
          }}
        >
          {step < 3 ? "Next" : "Start my day"}
        </Button>
      </div>
    </Sheet>
  );
}
