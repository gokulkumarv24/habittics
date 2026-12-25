"use client";

import { useMemo } from "react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import type { DateKey } from "@/lib/dates";
import { isScheduledOnKey, type Frequency } from "@/lib/streak";
import { toHHmm, toMinutes } from "@/lib/plan-parse";
import type { Move } from "@/lib/plan-day";
import type { inferRouterOutputs } from "@trpc/server";
import type { AppRouter } from "@/server/trpc/router";
import { statusOf, type HabitListItem } from "@/hooks/use-habit-actions";

export type PlanItem = inferRouterOutputs<AppRouter>["dayPlan"]["getByDate"]["items"][number];

export interface HabitBlock {
  habit: HabitListItem;
  /** null = no time chosen yet */
  startTime: string | null;
  endTime: string | null;
  movedToday: boolean;
}

/** Timer habits take as long as they ask for; the rest get half an hour. */
const habitMinutes = (h: HabitListItem) => (h.kind === "TIMER" ? Math.min(180, Math.max(15, h.targetPerDay)) : 30);

/** One day's plan with instant (optimistic) moves and ticks, shared by the planner and the dashboard. */
export function useDayPlan(day: DateKey, today: DateKey) {
  const utils = trpc.useUtils();
  const key = { date: day };
  const { data: plan } = trpc.dayPlan.getByDate.useQuery(key);
  const { data: habits } = trpc.habit.getAll.useQuery({ dateKey: today });

  const patch = async (change: (items: PlanItem[]) => PlanItem[]) => {
    await utils.dayPlan.getByDate.cancel(key);
    const before = utils.dayPlan.getByDate.getData(key);
    utils.dayPlan.getByDate.setData(key, (old) => old && { ...old, items: change(old.items) });
    return { before };
  };
  const rollback = (e: { message: string }, _: unknown, ctx?: { before: typeof plan }) => {
    if (ctx?.before) utils.dayPlan.getByDate.setData(key, ctx.before);
    toast.error("Couldn't save that", { description: e.message });
  };
  const settle = () => {
    void utils.dayPlan.invalidate();
    void utils.task.invalidate();
  };

  const rearrange = trpc.dayPlan.rearrange.useMutation({
    onMutate: (v) => {
      const moves = new Map(v.moves.map((m) => [m.id, m])), gone = new Set(v.tomorrow);
      return patch((items) => items.filter((i) => !gone.has(i.id)).map((i) => ({ ...i, ...(moves.get(i.id) ?? {}) })));
    },
    onError: rollback,
    onSettled: settle,
  });
  const toggle = trpc.dayPlan.toggleItem.useMutation({
    onMutate: (v) => patch((items) => items.map((i) => (i.id === v.itemId ? { ...i, completed: !i.completed } : i))),
    onError: rollback,
    onSettled: settle,
  });
  const setHabitTime = trpc.dayPlan.setHabitTime.useMutation({ onSettled: settle, onError: (e) => toast.error("Couldn't move that habit", { description: e.message }) });

  const habitTimes = plan?.habitTimes as Record<string, string> | null | undefined;
  const habitBlocks: HabitBlock[] = useMemo(
    () =>
      (habits ?? [])
        .filter((h) => h.kind !== "QUIT" && (day === today ? h.dueToday : !h.weeklyTarget && !h.onVacation && isScheduledOnKey(h.frequency as Frequency, h.customDays, day)))
        .map((habit) => {
          const moved = habitTimes?.[habit.id];
          const startTime = moved ?? habit.scheduledTime ?? null;
          return { habit, startTime, endTime: startTime && toHHmm(Math.min(23 * 60 + 59, toMinutes(startTime) + habitMinutes(habit))), movedToday: !!moved };
        }),
    [habits, habitTimes, day, today]
  );
  /** Time already promised to habits that are still open */
  const habitBusy = useMemo(
    () => habitBlocks.filter((b) => b.startTime && (day !== today || statusOf(b.habit) === "none")).map((b) => ({ startTime: b.startTime!, endTime: b.endTime! })),
    [habitBlocks, day, today]
  );

  return {
    plan,
    items: plan?.items ?? [],
    habits,
    habitBlocks,
    habitBusy,
    toggle: (id: string) => toggle.mutate({ itemId: id }),
    move: (moves: Move[], tomorrow: string[] = []) => rearrange.mutateAsync({ date: day, moves: moves.map(({ id, startTime, endTime }) => ({ id, startTime, endTime })), tomorrow }).catch(() => null),
    setHabitTime: (habitId: string, time: string | null) => setHabitTime.mutateAsync({ date: day, habitId, time }).catch(() => null),
    refresh: settle,
  };
}
