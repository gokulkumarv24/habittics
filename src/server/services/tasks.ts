import type { Prisma, Task } from "@prisma/client";
import { dateKeyInTimezone, dateKeyToUtcDate, utcDateToKey } from "@/lib/dates";
import { isValidRule, nextOccurrence } from "@/lib/recurrence";

type DbClient = typeof import("@/server/db/client").db;

export type ChecklistItem = { id: string; text: string; done: boolean };

export function asChecklist(v: Prisma.JsonValue | null | undefined): ChecklistItem[] {
  return Array.isArray(v)
    ? (v as unknown[]).filter((x): x is ChecklistItem => !!x && typeof x === "object" && "text" in (x as object))
    : [];
}

/**
 * When a recurring task is completed, create its next occurrence (once).
 * The next due date follows the rule from the task's due date (or today).
 */
export async function spawnNextOccurrence(db: DbClient, task: Task): Promise<Task | null> {
  if (!isValidRule(task.recurrence) || task.spawnedNextId) return null;
  const tz = (await db.userSettings.findUnique({ where: { userId: task.userId } }))?.timezone ?? "UTC";
  const todayKey = dateKeyInTimezone(tz);
  const fromKey = task.dueDate ? utcDateToKey(task.dueDate) : todayKey;
  let nextKey = nextOccurrence(task.recurrence, fromKey);
  // Completed late? Don't create a backlog of overdue copies — jump to the next future slot.
  while (nextKey < todayKey) nextKey = nextOccurrence(task.recurrence, nextKey);

  const next = await db.task.create({
    data: {
      userId: task.userId,
      goalId: task.goalId,
      title: task.title,
      notes: task.notes,
      priority: task.priority,
      urgent: task.urgent,
      important: task.important,
      points: task.points,
      tags: task.tags,
      recurrence: task.recurrence,
      checklist: asChecklist(task.checklist).map((c) => ({ ...c, done: false })),
      dueDate: dateKeyToUtcDate(nextKey),
      order: task.order,
    },
  });
  await db.task.update({ where: { id: task.id }, data: { spawnedNextId: next.id } });
  return next;
}
