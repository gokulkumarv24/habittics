/**
 * Goal progress, in one place:
 *  - a numeric target wins (e.g. "read 20 books": currentValue / targetValue);
 *  - otherwise finished action steps + finished linked tasks / all of them.
 */
export function goalProgress(goal: {
  targetValue: number | null;
  currentValue: number;
  actions?: { completed: boolean }[];
  tasks?: { status: string }[];
}): number {
  if (goal.targetValue) {
    return Math.min(100, Math.max(0, Math.round((goal.currentValue / goal.targetValue) * 100)));
  }
  const actions = goal.actions ?? [];
  const tasks = goal.tasks ?? [];
  const total = actions.length + tasks.length;
  if (!total) return 0;
  const done = actions.filter((a) => a.completed).length + tasks.filter((t) => t.status === "DONE").length;
  return Math.round((done / total) * 100);
}
