"use client";

import { useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { getQueryKey } from "@trpc/react-query";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { localDateKey } from "@/lib/dates";
import { haptic } from "@/lib/haptics";
import { celebrate } from "@/lib/celebrate";
import { parseQuickAdd } from "@/lib/quick-add";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "@/server/trpc/router";
import type { TaskStatus } from "@/lib/task-ui";

export type TaskItem = inferRouterOutputs<AppRouter>["task"]["list"][number];
type Patch = Partial<Pick<TaskItem, "status" | "urgent" | "important" | "order" | "topDate" | "completedAt">>;

/** All task mutations: optimistic, haptic, undoable. */
export function useTaskActions() {
  const qc = useQueryClient();
  const utils = trpc.useUtils();
  const taskKey = getQueryKey(trpc.task);
  const move = trpc.task.move.useMutation();
  const create = trpc.task.create.useMutation();
  const setTopM = trpc.task.setTop.useMutation();
  const del = trpc.task.delete.useMutation();
  const { data: goals } = trpc.goal.getAll.useQuery(undefined, { staleTime: 60_000 });
  const { data: settings } = trpc.user.getSettings.useQuery();

  const patchCaches = useCallback(
    (id: string, patch: Patch | "remove") => {
      const apply = (list: TaskItem[]) =>
        patch === "remove" ? list.filter((t) => t.id !== id) : list.map((t) => (t.id === id ? { ...t, ...patch } : t));
      qc.setQueriesData({ queryKey: taskKey }, (old: unknown) => {
        if (Array.isArray(old)) return apply(old as TaskItem[]);
        if (old && typeof old === "object" && Array.isArray((old as { tasks?: unknown }).tasks)) {
          const o = old as { tasks: TaskItem[] };
          return { ...o, tasks: apply(o.tasks) };
        }
        return old;
      });
    },
    [qc, taskKey]
  );

  const refresh = useCallback(() => {
    void utils.task.invalidate();
    void utils.goal.invalidate();
    void utils.garden.invalidate();
  }, [utils]);

  const moveTask = useCallback(
    async (task: TaskItem, patch: { status?: TaskStatus; order?: number; urgent?: boolean; important?: boolean }, opts: { silent?: boolean } = {}) => {
      const before: Patch = { status: task.status, order: task.order, urgent: task.urgent, important: task.important, completedAt: task.completedAt };
      // Stop in-flight refetches from overwriting the optimistic state with stale data.
      await qc.cancelQueries({ queryKey: taskKey });
      patchCaches(task.id, { ...patch, ...(patch.status === "DONE" ? { completedAt: new Date() } : {}) });
      const done = patch.status === "DONE" && task.status !== "DONE";
      haptic(done ? "success" : "tap");
      if (done) void celebrate("small");
      try {
        await move.mutateAsync({ id: task.id, ...patch });
        refresh();
        if (done && !opts.silent) {
          toast(`Done: “${task.title}” ✓`, {
            description: task.recurrence ? "+5 XP · next one is scheduled" : "+5 XP",
            action: { label: "Undo", onClick: () => void moveTask({ ...task, status: "DONE" }, { status: task.status }, { silent: true }) },
          });
        }
      } catch (e) {
        patchCaches(task.id, before);
        toast.error("Couldn't update task", { description: (e as Error).message });
      }
    },
    [move, patchCaches, refresh, qc, taskKey]
  );

  const toggleDone = useCallback(
    (task: TaskItem) => moveTask(task, { status: task.status === "DONE" ? "TODO" : "DONE" }),
    [moveTask]
  );

  /** Creates a task from natural language; `defaults` pre-fill goal/date/status. */
  const quickAdd = useCallback(
    async (text: string, defaults: { goalId?: string; dueKey?: string; status?: TaskStatus; topKey?: string } = {}) => {
      const todayKey = localDateKey();
      const p = parseQuickAdd(text, todayKey, settings?.weekStartDay ?? 1);
      if (!p.title) return null;
      const goal = p.goalQuery
        ? goals?.find((g) => g.title.toLowerCase() === p.goalQuery!.toLowerCase()) ??
          goals?.find((g) => g.title.toLowerCase().startsWith(p.goalQuery!.toLowerCase())) ??
          goals?.find((g) => g.title.toLowerCase().includes(p.goalQuery!.toLowerCase()))
        : undefined;
      try {
        const t = await create.mutateAsync({
          title: p.title,
          priority: p.priority,
          urgent: p.urgent,
          important: p.important || p.priority === 3,
          tags: p.tags,
          points: p.points,
          recurrence: p.recurrence,
          dueKey: p.dueKey ?? defaults.dueKey ?? null,
          goalId: goal?.id ?? defaults.goalId ?? null,
          status: defaults.status,
          topKey: defaults.topKey,
        });
        haptic("tap");
        refresh();
        if (p.goalQuery && !goal) toast.warning(`No goal matching “${p.goalQuery}” — task added without a goal`);
        return t;
      } catch (e) {
        toast.error("Couldn't add task", { description: (e as Error).message });
        return null;
      }
    },
    [create, goals, refresh, settings?.weekStartDay]
  );

  const setTop = useCallback(
    async (task: TaskItem, on: boolean) => {
      const todayKey = localDateKey();
      await qc.cancelQueries({ queryKey: taskKey });
      patchCaches(task.id, { topDate: on ? new Date(`${todayKey}T00:00:00Z`) : null });
      haptic("tap");
      try {
        await setTopM.mutateAsync({ id: task.id, dateKey: todayKey, on });
        refresh();
      } catch (e) {
        patchCaches(task.id, { topDate: task.topDate });
        toast.error((e as Error).message);
      }
    },
    [setTopM, patchCaches, refresh, qc, taskKey]
  );

  /** Hides immediately; deletes after the undo window. */
  const remove = useCallback(
    (task: TaskItem) => {
      patchCaches(task.id, "remove");
      let settled = false; // guards against both onAutoClose and onDismiss firing
      const commit = () => {
        if (settled) return;
        settled = true;
        void del.mutateAsync({ id: task.id }).then(refresh, refresh);
      };
      toast(`Deleted “${task.title}”`, {
        duration: 5000,
        action: {
          label: "Undo",
          onClick: () => {
            settled = true;
            refresh();
          },
        },
        onAutoClose: commit,
        onDismiss: commit,
      });
    },
    [del, patchCaches, refresh]
  );

  return { moveTask, toggleDone, quickAdd, setTop, remove, creating: create.isPending, goals: goals ?? [] };
}
