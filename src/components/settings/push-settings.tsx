"use client";

import { BellRing, BellOff, Send, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { usePushDevice } from "@/hooks/use-push-device";

/** Turns push on or off for this device, and explains what stands in the way. */
export function PushSettings() {
  const { state, busy, enable, disable, retry } = usePushDevice();
  const test = trpc.push.test.useMutation();
  const box = "flex items-start gap-3 p-3 rounded-xl border";
  const note = "bg-amber-50 dark:bg-amber-950/30 border-amber-200/60 dark:border-amber-800/40";

  if (state === "loading") return <div className="h-16 rounded-xl shimmer" role="status" aria-label="Checking notifications" />;
  if (state === "error")
    return (
      <div className={`${box} ${note}`} role="alert">
        <BellOff className="w-4 h-4 text-amber-600 mt-0.5" />
        <div className="flex-1">
          <p className="text-xs">Couldn&apos;t check notifications. Look at your connection and try again.</p>
          <Button type="button" size="sm" variant="outline" className="rounded-lg mt-2" onClick={retry}>Try again</Button>
        </div>
      </div>
    );
  if (state === "server-off")
    return (
      <div className={`${box} bg-muted/40`}>
        <BellOff className="w-4 h-4 text-muted-foreground mt-0.5" />
        <p className="text-xs text-muted-foreground">Push isn&apos;t configured on the server yet (VAPID keys missing). In-app reminders still work while HabitFlow is open.</p>
      </div>
    );
  if (state === "ios-install")
    return (
      <div className={`${box} ${note}`}>
        <Smartphone className="w-4 h-4 text-amber-600 mt-0.5" />
        <p className="text-xs">On iPhone, push works once HabitFlow is installed: tap <b>Share → Add to Home Screen</b>, then open it from your home screen and come back here.</p>
      </div>
    );
  if (state === "unsupported")
    return (
      <div className={`${box} bg-muted/40`}>
        <BellOff className="w-4 h-4 text-muted-foreground mt-0.5" />
        <p className="text-xs text-muted-foreground">This browser doesn&apos;t support push notifications.</p>
      </div>
    );
  if (state === "denied")
    return (
      <div className={`${box} ${note}`}>
        <BellOff className="w-4 h-4 text-amber-600 mt-0.5" />
        <p className="text-xs">Notifications are blocked for HabitFlow. Allow them in your phone&apos;s or browser&apos;s settings, then open the app again.</p>
      </div>
    );

  const on = state === "on";
  return (
    <div className={`${box} ${on ? "bg-emerald-50/60 dark:bg-emerald-950/20 border-emerald-200/60 dark:border-emerald-800/40" : ""}`}>
      <BellRing className={`w-4 h-4 mt-0.5 ${on ? "text-emerald-600" : "text-muted-foreground"}`} />
      <div className="flex-1">
        <p className="text-sm font-medium">{on ? "Notifications are on for this device" : "Get reminders even when HabitFlow is closed"}</p>
        <p className="text-xs text-muted-foreground">Before your planned habits and plans, a short morning overview, and a streak saver in the evening.</p>
        <div className="flex flex-wrap gap-2 mt-2.5">
          {on ? (
            <>
              <Button type="button" size="sm" variant="outline" className="rounded-lg" disabled={test.isPending} onClick={() => test.mutate(undefined, { onSuccess: (r) => toast(r.sent ? "Test sent. Check your notifications" : "No device received it"), onError: (e) => toast.error("Couldn't send the test", { description: e.message }) })}>
                <Send className="w-3.5 h-3.5 mr-1.5" /> Send test
              </Button>
              <Button type="button" size="sm" variant="ghost" className="rounded-lg" disabled={busy} onClick={() => void disable()}>Turn off</Button>
            </>
          ) : (
            <Button type="button" size="sm" className="rounded-lg" disabled={busy} onClick={() => void enable()}>
              <BellRing className="w-3.5 h-3.5 mr-1.5" /> {busy ? "Enabling…" : "Enable push"}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
