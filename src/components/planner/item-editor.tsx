"use client";

import Link from "next/link";
import { useState } from "react";
import { BellRing, Lightbulb, Play, Repeat, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { readPrefs } from "@/lib/notify";
import { dayOfWeekOfKey } from "@/lib/dates";
import { toHHmm, toMinutes } from "@/lib/plan-parse";
import { sameTitle, type RealityItem } from "@/lib/plan-day";
import type { PlanItem } from "@/hooks/use-day-plan";

export const COLORS = ["#10b981", "#3b82f6", "#8b5cf6", "#f59e0b", "#ef4444", "#ec4899", "#14b8a6", "#64748b"];
const PRIORITY = ["Normal", "High", "Urgent"];
const DAYS = ["S", "M", "T", "W", "T", "F", "S"];
const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export interface ItemPatch {
  title: string;
  startTime: string | null;
  endTime: string | null;
  priority: number;
  color: string;
  future: boolean;
}

/** Days picked by hand, written as the shortest rule. */
const ruleFor = (days: number[]) => (days.length === 7 ? "daily" : days.join() === "1,2,3,4,5" ? "weekdays" : days.length ? `weekly:${days.join(",")}` : null);
const daysOf = (rule: string | null | undefined) => (!rule ? [] : rule === "daily" ? [0, 1, 2, 3, 4, 5, 6] : rule === "weekdays" ? [1, 2, 3, 4, 5] : rule.startsWith("weekly:") ? rule.slice(7).split(",").map(Number) : []);

export function ItemEditor({ item, day, rule, learned, onClose, onSave, onSaveRepeat, onFocus, onDelete }: {
  item: PlanItem | null;
  day: string;
  /** How this block repeats now */
  rule: string | null;
  learned: RealityItem[];
  onClose: () => void;
  onSave: (p: ItemPatch) => void;
  /** Save, and also change how it repeats */
  onSaveRepeat: (p: ItemPatch, rule: string | null) => void;
  onFocus: ((item: PlanItem) => void) | null;
  onDelete: () => void;
}) {
  const [f, setF] = useState({ title: "", startTime: "", endTime: "", priority: 0, color: COLORS[0] });
  const [days, setDays] = useState<number[] | null>(null); // null = not changed
  const [future, setFuture] = useState(false);
  const [forId, setForId] = useState<string | null>(null);
  if (item && item.id !== forId) {
    setForId(item.id);
    setDays(null);
    setFuture(false);
    setF({ title: item.title, startTime: item.startTime ?? "", endTime: item.endTime ?? "", priority: item.priority, color: item.color });
  }
  const picked = days ?? daysOf(rule);
  const shift = (mins: number) => {
    if (!f.startTime) return;
    const s = Math.max(0, Math.min(23 * 60, toMinutes(f.startTime) + mins));
    const len = f.endTime ? toMinutes(f.endTime) - toMinutes(f.startTime) : 60;
    setF({ ...f, startTime: toHHmm(s), endTime: toHHmm(Math.min(23 * 60 + 59, s + len)) });
  };
  const usual = learned.find((l) => l.suggest && sameTitle(l.title) === sameTitle(f.title));
  const length = f.startTime && f.endTime ? toMinutes(f.endTime) - toMinutes(f.startTime) : 0;
  const invalid = !!f.startTime && !!f.endTime && f.endTime <= f.startTime;
  const field = "w-full h-10 px-3 rounded-xl border bg-background text-sm text-foreground";
  const { data: settings } = trpc.user.getSettings.useQuery();
  const rings = (time: string) => {
    const p = readPrefs(settings?.notify);
    if (settings?.pushNotify === false || !p.planner) return "No reminder.";
    const before = toHHmm(Math.max(0, toMinutes(time) - p.lead));
    return p.lead && p.atStart ? `Reminds you at ${before} and ${time}.` : `Reminds you at ${p.lead ? before : time}.`;
  };
  const save = () => {
    const patch = { title: f.title.trim(), startTime: f.startTime || null, endTime: f.startTime ? f.endTime || null : null, priority: f.priority, color: f.color, future };
    if (days && ruleFor(days) !== rule) onSaveRepeat(patch, ruleFor(days));
    else onSave(patch);
  };
  return (
    <Sheet open={!!item} onOpenChange={(o) => !o && (setForId(null), onClose())} title="Plan block">
      <div className="space-y-3">
        <input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={200} aria-label="Title" className="w-full h-11 px-3 rounded-xl border bg-background font-medium" />
        <div className="grid grid-cols-2 gap-2">
          <label className="text-xs text-muted-foreground space-y-1">Start<input type="time" value={f.startTime} onChange={(e) => setF({ ...f, startTime: e.target.value })} className={field} /></label>
          <label className="text-xs text-muted-foreground space-y-1">End<input type="time" value={f.endTime} onChange={(e) => setF({ ...f, endTime: e.target.value })} className={field} /></label>
        </div>
        {usual?.suggest && f.startTime && length !== usual.suggest && (
          <button type="button" onClick={() => setF({ ...f, endTime: toHHmm(Math.min(23 * 60 + 59, toMinutes(f.startTime) + usual.suggest!)) })} className="w-full text-left text-xs rounded-xl bg-amber-500/10 px-3 py-2 flex items-center gap-2 hover:bg-amber-500/20">
            <Lightbulb className="w-4 h-4 text-amber-500 shrink-0" /> <span>This usually takes you about <b>{usual.focused} min</b>. Use {usual.suggest} min</span>
          </button>
        )}
        {f.startTime && (
          <div className="flex gap-1.5">
            {[-60, -15, 15, 60].map((m) => (
              <button key={m} type="button" onClick={() => shift(m)} className="flex-1 text-xs py-1.5 rounded-lg border hover:bg-muted">{m > 0 ? "+" : "−"}{Math.abs(m) >= 60 ? `${Math.abs(m) / 60}h` : `${Math.abs(m)}m`}</button>
            ))}
            <button type="button" onClick={() => setF({ ...f, startTime: "", endTime: "" })} className="flex-1 text-xs py-1.5 rounded-lg border hover:bg-muted">Anytime</button>
          </div>
        )}
        {f.startTime && <p className="text-xs text-muted-foreground flex items-center gap-1.5"><BellRing className="w-3.5 h-3.5 shrink-0" /> {rings(f.startTime)} <Link href="/settings#notifications" className="text-primary hover:underline">Change</Link></p>}
        <div className="rounded-xl border p-3 space-y-2">
          <p className="text-xs font-semibold flex items-center gap-1.5"><Repeat className="w-3.5 h-3.5" /> Repeat every week on</p>
          <div className="flex gap-1.5">
            {DAYS.map((d, i) => {
              const on = picked.includes(i);
              return (
                <button key={i} type="button" aria-pressed={on} aria-label={DAY_NAMES[i]} onClick={() => setDays(on ? picked.filter((x) => x !== i) : [...picked, i].sort())} className={cn("flex-1 h-9 rounded-lg text-xs font-semibold border", on ? "bg-primary text-primary-foreground border-primary" : "hover:bg-muted", i === dayOfWeekOfKey(day) && !on && "border-primary/60")}>{d}</button>
              );
            })}
          </div>
          {item?.repeatId && picked.length > 0 && (
            <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={future} onChange={(e) => setFuture(e.target.checked)} className="w-4 h-4 accent-[hsl(var(--primary))]" /> Also change it on later days</label>
          )}
          {rule && !picked.length && <p className="text-xs text-muted-foreground">It stops repeating after this day.</p>}
        </div>
        <div className="flex gap-1.5">
          {PRIORITY.map((label, i) => (
            <button key={label} type="button" onClick={() => setF({ ...f, priority: i })} className={cn("flex-1 text-xs py-2 rounded-lg border", f.priority === i ? "border-primary bg-primary/5" : "hover:bg-muted")}>{label}</button>
          ))}
        </div>
        <div className="flex gap-2">
          {COLORS.map((c) => (
            <button key={c} type="button" onClick={() => setF({ ...f, color: c })} aria-label={`Colour ${c}`} className={cn("w-7 h-7 rounded-full", f.color === c && "ring-2 ring-offset-2 ring-primary")} style={{ backgroundColor: c }} />
          ))}
        </div>
        <div className="flex gap-2 pt-1">
          <Button className="flex-1 rounded-xl" disabled={!f.title.trim() || invalid} onClick={save}>Save</Button>
          {onFocus && item && !item.completed && <Button variant="outline" className="rounded-xl" onClick={() => onFocus(item)}><Play className="w-4 h-4 mr-1" /> Focus</Button>}
          <Button variant="outline" className="rounded-xl hover:bg-destructive/10 hover:text-destructive" onClick={onDelete} aria-label="Delete"><Trash2 className="w-4 h-4" /></Button>
        </div>
        {invalid && <p className="text-xs text-destructive">End must be after start.</p>}
      </div>
    </Sheet>
  );
}
