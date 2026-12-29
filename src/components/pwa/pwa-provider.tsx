"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Download, RefreshCw, Share, WifiOff, X, CloudUpload } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { usePushSync } from "@/hooks/use-push-device";
import { onOutboxChange, pendingLogs, removeLog, isNetworkError } from "@/lib/offline-queue";
import { Button } from "@/components/ui/button";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const INSTALL_DISMISS_KEY = "habitflow:install-dismissed-at";
const INSTALL_SNOOZE_MS = 14 * 24 * 60 * 60 * 1000;

function isStandalone() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

/** Service worker lifecycle, update banner, install prompt, offline sync. */
export function PwaProvider() {
  const utils = trpc.useUtils();
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null);
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [showIosHint, setShowIosHint] = useState(false);
  const [online, setOnline] = useState(true);
  const [queued, setQueued] = useState(0);
  const syncing = useRef(false);

  // ---- Service worker registration + update detection ----
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const enabled = process.env.NODE_ENV === "production" || process.env.NEXT_PUBLIC_ENABLE_SW_IN_DEV === "1";
    if (!enabled) return;

    let reg: ServiceWorkerRegistration | undefined;
    const track = (worker: ServiceWorker | null) => {
      if (!worker) return;
      worker.addEventListener("statechange", () => {
        if (worker.state === "installed" && navigator.serviceWorker.controller) setWaiting(worker);
      });
    };

    navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .then((r) => {
        reg = r;
        if (r.waiting && navigator.serviceWorker.controller) setWaiting(r.waiting);
        r.addEventListener("updatefound", () => track(r.installing));
        // Warm the cache for the main app pages so they open offline
        (r.active ?? r.installing ?? r.waiting)?.postMessage({ type: "WARM_ROUTES" });
      })
      .catch((err) => console.warn("[sw] registration failed:", err));

    // Check for new versions when the app regains focus (installed PWAs stay open for days)
    const onVisible = () => document.visibilityState === "visible" && reg?.update().catch(() => {});
    document.addEventListener("visibilitychange", onVisible);

    // The first install also fires controllerchange. Reloading then would wipe
    // whatever a new user is typing, so only reload when one version replaces another.
    let controlled = !!navigator.serviceWorker.controller;
    let reloading = false;
    const onControllerChange = () => {
      if (!controlled) {
        controlled = true;
        return;
      }
      if (reloading) return;
      reloading = true;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);

    const onMessage = (e: MessageEvent) => {
      if (e.data?.type === "DATA_CHANGED") void utils.invalidate();
    };
    navigator.serviceWorker.addEventListener("message", onMessage);

    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
      navigator.serviceWorker.removeEventListener("message", onMessage);
    };
  }, [utils]);

  // ---- Install prompt ----
  useEffect(() => {
    if (isStandalone()) return;
    const dismissedAt = Number(localStorage.getItem(INSTALL_DISMISS_KEY) || 0);
    if (Date.now() - dismissedAt < INSTALL_SNOOZE_MS) return;

    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);

    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) && !/crios|fxios/i.test(navigator.userAgent);
    let t: ReturnType<typeof setTimeout> | undefined;
    if (ios) t = setTimeout(() => setShowIosHint(true), 4000);

    const onInstalled = () => {
      setInstallEvent(null);
      toast.success("HabitFlow installed 🌱", { description: "Find it on your home screen." });
    };
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
      if (t) clearTimeout(t);
    };
  }, []);

  const dismissInstall = () => {
    localStorage.setItem(INSTALL_DISMISS_KEY, String(Date.now()));
    setInstallEvent(null);
    setShowIosHint(false);
  };

  // ---- Offline outbox sync ----
  const setLog = trpc.habit.setLog.useMutation();
  const flush = useCallback(async () => {
    if (syncing.current || !navigator.onLine) return;
    const items = pendingLogs();
    if (items.length === 0) return;
    syncing.current = true;
    let synced = 0;
    try {
      for (const item of items) {
        try {
          await setLog.mutateAsync({
            habitId: item.habitId,
            dateKey: item.dateKey,
            todayKey: item.todayKey,
            status: item.status,
            value: item.value,
          });
          removeLog(item);
          synced++;
        } catch (err) {
          if (isNetworkError(err)) break; // still offline — try later
          removeLog(item); // rejected by server (e.g. habit deleted) — drop it
        }
      }
    } finally {
      syncing.current = false;
    }
    if (synced > 0) {
      void utils.invalidate();
      toast.success(`Synced ${synced} offline check-in${synced === 1 ? "" : "s"}`);
    }
  }, [setLog, utils]);

  useEffect(() => {
    setOnline(navigator.onLine);
    setQueued(pendingLogs().length);
    const goOnline = () => {
      setOnline(true);
      void flush();
      void utils.invalidate();
    };
    const goOffline = () => setOnline(false);
    window.addEventListener("online", goOnline);
    window.addEventListener("offline", goOffline);
    const off = onOutboxChange(setQueued);
    void flush();
    const id = setInterval(() => void flush(), 60_000);
    return () => {
      window.removeEventListener("online", goOnline);
      window.removeEventListener("offline", goOffline);
      off();
      clearInterval(id);
    };
  }, [flush, utils]);

  usePushSync();

  // ---- Timezone auto-detection (server reminders need the right local time) ----
  const { data: settings } = trpc.user.getSettings.useQuery();
  const updateSettings = trpc.user.updateSettings.useMutation();
  const tzChecked = useRef(false);
  useEffect(() => {
    if (!settings || tzChecked.current) return;
    tzChecked.current = true;
    const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (detected && settings.timezone === "UTC" && detected !== "UTC") {
      updateSettings.mutate({ timezone: detected }, { onSuccess: () => void utils.user.getSettings.invalidate() });
    }
  }, [settings, updateSettings, utils]);

  return (
    <>
      {(!online || queued > 0) && (
        <div className="fixed top-[calc(env(safe-area-inset-top)+3.75rem)] left-1/2 -translate-x-1/2 z-50 animate-slide-up">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium glass-heavy border border-border/60 shadow-float">
            {!online ? <WifiOff className="w-3.5 h-3.5 text-amber-500" /> : <CloudUpload className="w-3.5 h-3.5 text-primary animate-pulse" />}
            {!online
              ? `Offline${queued ? ` · ${queued} check-in${queued === 1 ? "" : "s"} waiting` : " · showing saved data"}`
              : `Syncing ${queued} check-in${queued === 1 ? "" : "s"}…`}
          </div>
        </div>
      )}

      {waiting && (
        <div className="fixed z-[60] left-1/2 -translate-x-1/2 bottom-24 lg:bottom-6 w-[calc(100%-2rem)] max-w-sm animate-slide-up">
          <div className="flex items-center gap-3 p-3 rounded-2xl glass-heavy border border-primary/20 shadow-float">
            <div className="w-9 h-9 rounded-xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
              <RefreshCw className="w-4 h-4" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold">Update available</p>
              <p className="text-xs text-muted-foreground">A fresher HabitFlow is ready.</p>
            </div>
            <Button size="sm" className="rounded-xl" onClick={() => waiting.postMessage({ type: "SKIP_WAITING" })}>
              Refresh
            </Button>
          </div>
        </div>
      )}

      {!waiting && (installEvent || showIosHint) && (
        <div className="fixed z-[55] left-1/2 -translate-x-1/2 bottom-24 lg:bottom-6 w-[calc(100%-2rem)] max-w-sm animate-slide-up">
          <div className="relative flex items-start gap-3 p-3.5 rounded-2xl glass-heavy border border-primary/20 shadow-float">
            <img src="/icons/icon-192.png" alt="" className="w-11 h-11 rounded-xl shrink-0" />
            <div className="flex-1 min-w-0 pr-5">
              <p className="text-sm font-semibold">Install HabitFlow</p>
              {installEvent ? (
                <>
                  <p className="text-xs text-muted-foreground">Full-screen app, offline check-ins and reminders.</p>
                  <Button
                    size="sm"
                    className="rounded-xl mt-2"
                    onClick={async () => {
                      await installEvent.prompt();
                      const { outcome } = await installEvent.userChoice;
                      if (outcome !== "accepted") dismissInstall();
                      setInstallEvent(null);
                    }}
                  >
                    <Download className="w-3.5 h-3.5 mr-1.5" /> Install app
                  </Button>
                </>
              ) : (
                <p className="text-xs text-muted-foreground leading-relaxed">
                  Tap <Share className="inline w-3.5 h-3.5 -mt-0.5" /> <b>Share</b>, then <b>Add to Home Screen</b> to get reminders on your iPhone.
                </p>
              )}
            </div>
            <button type="button" onClick={dismissInstall} className="absolute top-2 right-2 p-1 rounded-lg text-muted-foreground hover:bg-accent" aria-label="Dismiss">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
