"use client";

import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";

/**
 * "Delete with undo": the item disappears immediately, the real delete runs
 * only after the undo toast closes. Undo simply un-hides it.
 */
export function useDeferredDelete(commit: (id: string) => void | Promise<void>, delayMs = 5000) {
  const [hidden, setHidden] = useState<Set<string>>(new Set());
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());

  const unhide = (id: string) =>
    setHidden((h) => {
      const next = new Set(h);
      next.delete(id);
      return next;
    });

  const remove = useCallback(
    (id: string, label: string) => {
      setHidden((h) => new Set(h).add(id));
      const run = () => {
        if (!timers.current.has(id)) return;
        timers.current.delete(id);
        void Promise.resolve(commit(id)).finally(() => unhide(id));
      };
      timers.current.set(id, setTimeout(run, delayMs));
      toast(`Deleted “${label}”`, {
        duration: delayMs,
        action: {
          label: "Undo",
          onClick: () => {
            clearTimeout(timers.current.get(id));
            timers.current.delete(id);
            unhide(id);
          },
        },
      });
    },
    [commit, delayMs]
  );

  return { remove, isHidden: (id: string) => hidden.has(id) };
}
