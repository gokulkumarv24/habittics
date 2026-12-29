"use client";

import { useEffect, useState } from "react";
import { BellRing, BellOff, Send, Smartphone } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { getExistingSubscription, isIosNotInstalled, pushSupported, subscribeToPush } from "@/lib/push-client";

type State = "loading" | "unsupported" | "ios-install" | "denied" | "off" | "on" | "server-off";

export function PushSettings() {
  const { data: config, isError, refetch } = trpc.push.config.useQuery();
  const subscribe = trpc.push.subscribe.useMutation();
  const unsubscribe = trpc.push.unsubscribe.useMutation();
  const test = trpc.push.test.useMutation();
  const [state, setState] = useState<State>("loading");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!config) return;
    (async () => {
      if (!config.enabled || !config.publicKey) return setState("server-off");
      if (isIosNotInstalled()) return setState("ios-install");
      if (!pushSupported()) return setState("unsupported");
      if (Notification.permission === "denied") return setState("denied");
      setState((await getExistingSubscription()) ? "on" : "off");
    })();
  }, [config]);

  const enable = async () => {
    if (!config?.publicKey) return;
    setBusy(true);
    try {
      const sub = await subscribeToPush(config.publicKey);
      const json = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
      await subscribe.mutateAsync({ endpoint: json.endpoint, keys: json.keys });
      setState("on");
      toast.success("Push reminders on for this device 🔔");
    } catch (err) {
      if (Notification.permission === "denied") setState("denied");
      toast.error("Couldn't enable push", { description: (err as Error).message });
    } finally {
      setBusy(false);
    }
  };

  const disable = async () => {
    setBusy(true);
    try {
      const sub = await getExistingSubscription();
      if (sub) {
        await unsubscribe.mutateAsync({ endpoint: sub.endpoint });
        await sub.unsubscribe();
      }
      setState("off");
      toast("Push reminders off for this device");
    } finally {
      setBusy(false);
    }
  };

  const box = "flex items-start gap-3 p-3 rounded-xl border";
  if (isError && !config)
    return (
      <div className={`${box} bg-amber-50 dark:bg-amber-950/30 border-amber-200/60 dark:border-amber-800/40`} role="alert">
        <BellOff className="w-4 h-4 text-amber-600 mt-0.5" />
        <div className="flex-1">
          <p className="text-xs">Couldn&apos;t check push notifications. Look at your connection and try again.</p>
          <Button size="sm" variant="outline" className="rounded-lg mt-2" onClick={() => void refetch()}>Try again</Button>
        </div>
      </div>
    );
  if (state === "loading") return <div className="h-16 rounded-xl shimmer" />;

  if (state === "server-off")
    return (
      <div className={`${box} bg-muted/40`}>
        <BellOff className="w-4 h-4 text-muted-foreground mt-0.5" />
        <p className="text-xs text-muted-foreground">
          Push isn&apos;t configured on the server yet (VAPID keys missing). In-app reminders still work while HabitFlow is open.
        </p>
      </div>
    );
  if (state === "ios-install")
    return (
      <div className={`${box} bg-amber-50 dark:bg-amber-950/30 border-amber-200/60 dark:border-amber-800/40`}>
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
      <div className={`${box} bg-amber-50 dark:bg-amber-950/30 border-amber-200/60 dark:border-amber-800/40`}>
        <BellOff className="w-4 h-4 text-amber-600 mt-0.5" />
        <p className="text-xs">Notifications are blocked for this site. Allow them in your browser&apos;s site settings, then reload.</p>
      </div>
    );

  return (
    <div className={`${box} ${state === "on" ? "bg-emerald-50/60 dark:bg-emerald-950/20 border-emerald-200/60 dark:border-emerald-800/40" : ""}`}>
      <BellRing className={state === "on" ? "w-4 h-4 text-emerald-600 mt-0.5" : "w-4 h-4 text-muted-foreground mt-0.5"} />
      <div className="flex-1">
        <p className="text-sm font-medium">{state === "on" ? "Push reminders are on for this device" : "Get reminders even when HabitFlow is closed"}</p>
        <p className="text-xs text-muted-foreground">Habit reminders, a daily nudge at your reminder time, and your Sunday review.</p>
        <div className="flex flex-wrap gap-2 mt-2.5">
          {state === "on" ? (
            <>
              <Button size="sm" variant="outline" className="rounded-lg" disabled={test.isPending} onClick={() => test.mutate(undefined, { onSuccess: (r) => toast(r.sent ? "Test sent — check your notifications" : "No device received it") })}>
                <Send className="w-3.5 h-3.5 mr-1.5" /> Send test
              </Button>
              <Button size="sm" variant="ghost" className="rounded-lg" disabled={busy} onClick={disable}>
                Turn off
              </Button>
            </>
          ) : (
            <Button size="sm" className="rounded-lg" disabled={busy} onClick={enable}>
              <BellRing className="w-3.5 h-3.5 mr-1.5" /> {busy ? "Enabling…" : "Enable push"}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
