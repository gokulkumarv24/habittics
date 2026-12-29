"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { cn } from "@/lib/utils";
import { LEADS, MAX_EXTRAS, readPrefs, type NotifyKind, type NotifyPrefs } from "@/lib/notify";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PushSettings } from "./push-settings";

const REMINDERS: [NotifyKind, string, string][] = [
  ["habits", "Habits", "At the reminder time, and before the planned time"],
  ["planner", "Day planner", "Before each block in your plan starts"],
  ["focus", "Focus timer", "When a session or break ends, even with the app closed"],
];
const EXTRAS: [NotifyKind, string, string][] = [
  ["morning", "Morning overview", "Today's habits, tasks and first plan"],
  ["evening", "Streak saver", "In the evening, only if a habit is still open"],
  ["comeback", "Come back", "One kind message after a few missed days"],
  ["goals", "Goal deadlines", "Three days and one day before a goal ends"],
  ["review", "Weekly review", "Sunday at 18:00"],
  ["island", "Island quest", "If you play: today's small quest, at 13:00"],
  ["partner", "Partner", "Cheers, invites and finished projects"],
];

function Switch({ on, onChange, label, hint, id }: { on: boolean; onChange: (v: boolean) => void; label: string; hint?: string; id: string }) {
  return (
    <div className="flex items-center gap-3 py-2">
      <label htmlFor={id} className="flex-1 min-w-0 cursor-pointer">
        <span className="block text-sm font-medium">{label}</span>
        {hint && <span id={`${id}-hint`} className="block text-xs text-muted-foreground">{hint}</span>}
      </label>
      <button id={id} type="button" role="switch" aria-checked={on} aria-describedby={hint ? `${id}-hint` : undefined} aria-label={label} onClick={() => onChange(!on)} className={cn("relative w-11 h-6 rounded-full transition-colors shrink-0 after:absolute after:-inset-2.5 after:content-['']", on ? "bg-primary" : "bg-muted-foreground/30")}>
        <span className={cn("absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform", on && "translate-x-5")} />
      </button>
    </div>
  );
}

/** Every notification the app can send, each with its own switch. Choices are saved at once. */
export function NotificationSettings() {
  const utils = trpc.useUtils();
  const { data: settings } = trpc.user.getSettings.useQuery();
  const update = trpc.user.updateSettings.useMutation();
  const [prefs, setPrefs] = useState<NotifyPrefs | null>(null);
  const [morning, setMorning] = useState("08:00");
  useEffect(() => {
    if (!settings) return;
    setPrefs(readPrefs(settings.notify));
    setMorning(settings.reminderTime);
  }, [settings]);
  if (!settings || !prefs) return null;

  const save = ({ notify, ...rest }: { pushNotify?: boolean; reminderTime?: string; notify?: NotifyPrefs }) =>
    update.mutate({ ...rest, ...(notify && { notify: { ...notify } }) }, {
      onSuccess: (s) => s && utils.user.getSettings.setData(undefined, s),
      onError: (e) => (toast.error("Couldn't save", { description: e.message }), void utils.user.getSettings.invalidate()),
    });
  const set = (patch: Partial<NotifyPrefs>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    save({ notify: next });
  };
  const time = (label: string, value: string, change: (v: string) => void, store: (v: string) => void) => (
    <div className="space-y-1.5">
      <Label className="text-xs" htmlFor={`t-${label}`}>{label}</Label>
      <Input id={`t-${label}`} type="time" value={value} onChange={(e) => change(e.target.value)} onBlur={(e) => e.target.value && store(e.target.value)} className="h-10" />
    </div>
  );
  const rows = (list: typeof REMINDERS) => list.map(([k, label, hint]) => <Switch key={k} id={`n-${k}`} on={prefs[k]} onChange={(v) => set({ [k]: v })} label={label} hint={hint} />);

  return (
    <Card id="notifications" className="scroll-mt-20">
      <CardHeader><CardTitle>Notifications</CardTitle></CardHeader>
      <CardContent className="space-y-4">
        <Switch id="n-all" on={settings.pushNotify} onChange={(v) => (utils.user.getSettings.setData(undefined, { ...settings, pushNotify: v }), save({ pushNotify: v }))} label="Push notifications" hint="The main switch, for all your devices" />
        {settings.pushNotify && (
          <>
            <PushSettings />
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Your reminders</p>
              <div className="divide-y">{rows(REMINDERS)}</div>
              <div className="space-y-1.5 mt-2">
                <Label className="text-xs" htmlFor="n-lead">Remind me before a planned time</Label>
                <select id="n-lead" className="w-full h-10 px-3 rounded-md border bg-background text-sm" value={prefs.lead} onChange={(e) => set({ lead: Number(e.target.value) })}>
                  {LEADS.map((l) => <option key={l} value={l}>{l === 0 ? "When it starts" : `${l} minutes before`}</option>)}
                </select>
              </div>
              {prefs.lead > 0 && <Switch id="n-atStart" on={prefs.atStart} onChange={(v) => set({ atStart: v })} label="And when it starts" hint="A second message at the exact minute" />}
            </div>
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Helpful extras</p>
              <p className="text-xs text-muted-foreground mt-0.5">Never more than {MAX_EXTRAS} a day, not counting your partner.</p>
              <div className="divide-y">{rows(EXTRAS)}</div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {time("Morning overview at", morning, setMorning, (v) => v !== settings.reminderTime && save({ reminderTime: v }))}
              {time("Streak saver at", prefs.eveningTime, (v) => setPrefs({ ...prefs, eveningTime: v }), (v) => set({ eveningTime: v }))}
              {time("Quiet from", prefs.quietFrom, (v) => setPrefs({ ...prefs, quietFrom: v }), (v) => set({ quietFrom: v }))}
              {time("Quiet until", prefs.quietTo, (v) => setPrefs({ ...prefs, quietTo: v }), (v) => set({ quietTo: v }))}
            </div>
            <p className="text-xs text-muted-foreground">In quiet hours, messages from your partner wait in the bell. Times you set yourself always ring.</p>
          </>
        )}
      </CardContent>
    </Card>
  );
}
