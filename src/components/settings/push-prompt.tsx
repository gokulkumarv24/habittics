"use client";

import { useEffect, useState } from "react";
import { BellRing, X } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { usePushDevice } from "@/hooks/use-push-device";
import { Button } from "@/components/ui/button";

const KEY = "habitflow:push-prompt";
const REST_DAYS = 14;

/** Offers notifications where they would help right now. Shown only while they are off, and rests after a "no". */
export function PushPrompt({ why, always = false }: { why: string; /** Part of a form: can't be dismissed */ always?: boolean }) {
  const { state, busy, enable } = usePushDevice();
  const { data: settings } = trpc.user.getSettings.useQuery();
  const [resting, setResting] = useState(true);
  useEffect(() => setResting(Date.now() - Number(localStorage.getItem(KEY) || 0) < REST_DAYS * 86_400_000), []);
  if ((state !== "off" && state !== "ios-install") || settings?.pushNotify === false || (resting && !always)) return null;
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-primary/25 bg-primary/5 p-3" data-testid="push-prompt">
      <span className="w-9 h-9 rounded-xl bg-primary/15 text-primary grid place-items-center shrink-0"><BellRing className="w-4 h-4" /></span>
      <p className="flex-1 min-w-0 text-sm">
        {why}
        {state === "ios-install" && <span className="block text-xs text-muted-foreground mt-0.5">On iPhone: tap Share, then Add to Home Screen, and open the app from there.</span>}
      </p>
      {state === "off" && <Button type="button" size="sm" className="rounded-xl shrink-0" disabled={busy} onClick={() => void enable()}>{busy ? "Turning on…" : "Turn on"}</Button>}
      {!always && (
        <button type="button" aria-label="Not now" className="p-2 -m-1 text-muted-foreground hover:text-foreground" onClick={() => (localStorage.setItem(KEY, String(Date.now())), setResting(true))}>
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}
