"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { getExistingSubscription, isIosNotInstalled, isTurnedOffHere, pushSupported, sameKey, setTurnedOffHere, subscribeToPush } from "@/lib/push-client";

export type PushState = "loading" | "error" | "unsupported" | "ios-install" | "denied" | "off" | "on" | "server-off";

/** Whether this device gets push notifications, and the switch for it. */
export function usePushDevice() {
  const config = trpc.push.config.useQuery(undefined, { staleTime: 5 * 60_000 });
  const subscribe = trpc.push.subscribe.useMutation();
  const unsubscribe = trpc.push.unsubscribe.useMutation();
  const [device, setDevice] = useState<Exclude<PushState, "loading" | "error" | "server-off"> | null>(null);
  const [busy, setBusy] = useState(false);
  const key = config.data?.publicKey ?? null;

  useEffect(() => {
    if (!key) return;
    let gone = false;
    void (async () => {
      const now = isIosNotInstalled() ? "ios-install" : !pushSupported() ? "unsupported" : Notification.permission === "denied" ? "denied" : Notification.permission === "granted" && (await getExistingSubscription()) ? "on" : "off";
      if (!gone) setDevice(now);
    })();
    return () => void (gone = true);
  }, [key]);

  const state: PushState = config.data ? (!config.data.enabled || !key ? "server-off" : device ?? "loading") : config.isError ? "error" : "loading";

  const save = useCallback(async (sub: PushSubscription) => {
    const json = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
    await subscribe.mutateAsync({ endpoint: json.endpoint, keys: json.keys });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const enable = async () => {
    if (!key) return false;
    setBusy(true);
    try {
      await save(await subscribeToPush(key));
      setTurnedOffHere(false);
      setDevice("on");
      toast.success("Notifications are on for this device 🔔");
      return true;
    } catch (err) {
      if (typeof Notification !== "undefined" && Notification.permission === "denied") setDevice("denied");
      toast.error("Couldn't turn on notifications", { description: (err as Error).message });
      return false;
    } finally {
      setBusy(false);
    }
  };

  const disable = async () => {
    setBusy(true);
    try {
      setTurnedOffHere(true);
      const sub = await getExistingSubscription();
      if (sub) {
        await unsubscribe.mutateAsync({ endpoint: sub.endpoint });
        await sub.unsubscribe();
      }
      setDevice("off");
      toast("Notifications are off for this device");
    } finally {
      setBusy(false);
    }
  };

  return { state, busy, enable, disable, save, publicKey: key, retry: () => void config.refetch() };
}

const SYNC_KEY = "habitflow:push-synced";

/**
 * Keeps a device signed up: phones replace a push address now and then, and new
 * server keys make old ones useless. Runs when the app opens; asks nothing.
 */
export function usePushSync() {
  const { state, publicKey, save } = usePushDevice();
  useEffect(() => {
    if (!publicKey || (state !== "on" && state !== "off") || Notification.permission !== "granted" || isTurnedOffHere()) return;
    void (async () => {
      try {
        const sub = await getExistingSubscription(), stamp = `${sub?.endpoint.slice(-24)}|${new Date().toDateString()}`;
        if (sub && sameKey(sub, publicKey) && localStorage.getItem(SYNC_KEY) === stamp) return; // once a day is plenty
        const fresh = await subscribeToPush(publicKey);
        await save(fresh);
        localStorage.setItem(SYNC_KEY, `${fresh.endpoint.slice(-24)}|${new Date().toDateString()}`);
      } catch {
        /* next time */
      }
    })();
  }, [state, publicKey, save]);
}
