"use client";

import { useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { haptic } from "@/lib/haptics";
import { cn } from "@/lib/utils";

const THRESHOLD = 72;
const MAX = 110;

/** Touch pull-to-refresh at the top of the page (native PTR is disabled via overscroll-none). */
export function PullToRefresh() {
  const utils = trpc.useUtils();
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const startY = useRef<number | null>(null);
  const armed = useRef(false);

  useEffect(() => {
    const onStart = (e: TouchEvent) => {
      if (window.scrollY > 0 || refreshing || document.querySelector("[cmdk-dialog]") || (e.target as Element | null)?.closest?.("[data-no-pull]")) return;
      startY.current = e.touches[0].clientY;
      armed.current = false;
    };
    const onMove = (e: TouchEvent) => {
      if (startY.current === null) return;
      const dy = e.touches[0].clientY - startY.current;
      if (dy <= 0 || window.scrollY > 0) {
        setPull(0);
        return;
      }
      const eased = Math.min(MAX, dy * 0.5);
      setPull(eased);
      if (eased >= THRESHOLD && !armed.current) {
        armed.current = true;
        haptic("tap");
      } else if (eased < THRESHOLD) armed.current = false;
    };
    const onEnd = async () => {
      if (startY.current === null) return;
      startY.current = null;
      if (armed.current) {
        setRefreshing(true);
        setPull(THRESHOLD);
        try {
          await utils.invalidate();
        } finally {
          setTimeout(() => {
            setRefreshing(false);
            setPull(0);
          }, 400);
        }
      } else setPull(0);
    };
    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: true });
    window.addEventListener("touchend", onEnd);
    return () => {
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
    };
  }, [refreshing, utils]);

  if (pull === 0 && !refreshing) return null;
  return (
    <div
      className="fixed left-1/2 z-50 -translate-x-1/2 pointer-events-none lg:hidden"
      style={{ top: `calc(env(safe-area-inset-top) + ${pull * 0.6 + 8}px)`, transition: startY.current === null ? "top 0.25s ease" : undefined }}
    >
      <div className="w-10 h-10 rounded-full bg-card border shadow-float flex items-center justify-center">
        <RefreshCw
          className={cn("w-4 h-4 text-primary", refreshing && "animate-spin")}
          style={{ transform: refreshing ? undefined : `rotate(${pull * 3}deg)`, opacity: Math.min(1, pull / THRESHOLD) }}
        />
      </div>
    </div>
  );
}
