"use client";

import { useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { getQueryKey } from "@trpc/react-query";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { localDateKey } from "@/lib/dates";
import { haptic } from "@/lib/haptics";
import { celebrate } from "@/lib/celebrate";
import { enqueueLog, isNetworkError } from "@/lib/offline-queue";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "@/server/trpc/router";

export type HabitListItem = inferRouterOutputs<AppRouter>["habit"]["getAll"][number];
export type LogStatus = "done" | "skipped" | "slipped" | "none";

export function statusOf(habit: Pick<HabitListItem, "logs">): LogStatus {
  const log = habit.logs[0];
  if (!log) return "none";
  if (log.completed) return "done";
  if (log.skipped) return "skipped";
  if (log.slipped) return "slipped";
  return "none";
}

const MESSAGES: Record<LogStatus, (t: string) => string> = {
  done: (t) => `Watered “${t}” 💧`,
  skipped: (t) => `“${t}” is resting today`,
  slipped: (t) => `Slip logged for “${t}”. Tomorrow is a fresh start.`,
  none: (t) => `Cleared “${t}”`,
};

/**
 * Every habit-log change in the app goes through here:
 * optimistic cache update → haptics → server (or offline outbox) → undo toast,
 * milestone confetti and "next up" prompts for stacked habits.
 */
export function useHabitActions() {
  const queryClient = useQueryClient();
  const utils = trpc.useUtils();
  const setLog = trpc.habit.setLog.useMutation();
  const listKey = getQueryKey(trpc.habit.getAll);

  const patchCache = useCallback(
    (habitId: string, status: LogStatus, value?: number) => {
      queryClient.setQueriesData<HabitListItem[]>({ queryKey: listKey }, (old) =>
        old?.map((h) => {
          if (h.id !== habitId) return h;
          const prev = h.logs[0];
          const log = {
            ...(prev ?? {
              id: `optimistic-${habitId}`,
              habitId,
              date: new Date(),
              note: null,
              createdAt: new Date(),
              value: 0,
            }),
            completed: status === "done",
            skipped: status === "skipped",
            slipped: status === "slipped",
            value: value ?? (status === "done" ? Math.max(prev?.value ?? 0, 1) : prev?.value ?? 0),
          } as HabitListItem["logs"][number];
          return { ...h, logs: [log] };
        })
      );
    },
    [queryClient, listKey]
  );

  const invalidateAll = useCallback(() => {
    void utils.habit.invalidate();
    void utils.analytics.invalidate();
    void utils.goal.getAll.invalidate();
    void utils.notification.invalidate();
    void utils.garden.invalidate();
    void utils.island.overview.invalidate();
  }, [utils]);

  const setStatus = useCallback(
    async (
      habit: Pick<HabitListItem, "id" | "title" | "logs">,
      status: LogStatus,
      opts: { value?: number; silent?: boolean; previous?: LogStatus; /** false while logging several in a row; call refresh() after */ refresh?: boolean } = {}
    ) => {
      const todayKey = localDateKey();
      const previous = opts.previous ?? statusOf(habit);
      const previousValue = habit.logs[0]?.value;
      // Stop in-flight refetches from overwriting the optimistic state with stale data.
      await queryClient.cancelQueries({ queryKey: listKey });
      patchCache(habit.id, status, opts.value);
      haptic(status === "done" ? "success" : status === "slipped" ? "warning" : "tap");

      const undo = () =>
        void setStatus(habit, previous, { silent: true, value: previousValue, previous: status });
      const showUndoToast = (msg: string) =>
        !opts.silent &&
        toast(msg, { action: { label: "Undo", onClick: undo }, duration: 5000 });

      try {
        const result = await setLog.mutateAsync({
          habitId: habit.id,
          dateKey: todayKey,
          todayKey,
          status,
          value: opts.value,
        });
        if (opts.refresh !== false) invalidateAll();

        if (result.milestone) {
          void celebrate("big");
          toast.success(`${result.milestoneText} streak! 🌸`, {
            description: `“${habit.title}” is in full bloom. Keep it growing!`,
          });
        } else {
          showUndoToast(MESSAGES[status](habit.title));
        }

        if (status === "done") {
          const list = queryClient.getQueriesData<HabitListItem[]>({ queryKey: listKey })[0]?.[1] ?? [];
          const next = list.find((h) => h.stackAfter?.id === habit.id && statusOf(h) !== "done");
          if (next) {
            toast(`Next up: ${next.title}`, {
              description: `You stacked it after “${habit.title}”.`,
              duration: 6000,
            });
          }
        }
        return result;
      } catch (err) {
        if (isNetworkError(err)) {
          enqueueLog({ habitId: habit.id, dateKey: todayKey, todayKey, status, value: opts.value });
          showUndoToast(`${MESSAGES[status](habit.title)} — saved offline, will sync`);
          return null;
        }
        patchCache(habit.id, previous, previousValue); // roll back
        toast.error("Couldn't save that", {
          description: (err as Error).message,
        });
        return null;
      }
    },
    [patchCache, setLog, invalidateAll, queryClient, listKey]
  );

  return { setStatus, refresh: invalidateAll, isPending: setLog.isPending };
}
