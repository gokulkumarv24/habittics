"use client";

import { useState } from "react";
import Link from "next/link";
import { AnimatePresence } from "framer-motion";
import { Star, ArrowRight, Sparkles } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { localDateKey } from "@/lib/dates";
import { dueKeyOf } from "@/lib/task-ui";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { QuickAdd } from "@/components/tasks/quick-add";
import { TaskRow } from "@/components/tasks/task-row";
import { TaskEditor } from "@/components/tasks/task-editor";
import { HabitListSkeleton } from "@/components/ui/skeleton";
import type { TaskItem } from "@/hooks/use-task-actions";

/** "Top 3" most important tasks + everything due today/overdue. */
export function TodayFocus() {
  const todayKey = localDateKey();
  const { data, isLoading } = trpc.task.today.useQuery({ dateKey: todayKey });
  const [editing, setEditing] = useState<TaskItem | null>(null);

  const tasks = (data ?? []) as TaskItem[];
  const top = tasks.filter((t) => dueKeyOf(t.topDate) === todayKey);
  const rest = tasks.filter((t) => dueKeyOf(t.topDate) !== todayKey);
  const open = tasks.filter((t) => t.status !== "DONE");
  const done = tasks.length - open.length;

  return (
    <Card className="card-lift overflow-hidden">
      <CardHeader className="flex flex-row items-center justify-between gap-3 pb-2">
        <div>
          <CardTitle className="text-lg">Today&apos;s focus</CardTitle>
          <p className="text-xs text-muted-foreground mt-0.5">
            {tasks.length ? `${done}/${tasks.length} done · star up to 3 that matter most` : "What would make today a win?"}
          </p>
        </div>
        <Link href="/tasks" className="text-xs text-muted-foreground hover:text-primary flex items-center gap-1">
          All tasks <ArrowRight className="w-3 h-3" />
        </Link>
      </CardHeader>
      <CardContent className="space-y-3">
        <QuickAdd size="sm" placeholder="Add a task for today… (Enter)" defaults={{ dueKey: todayKey }} />
        {isLoading ? (
          <HabitListSkeleton rows={3} />
        ) : tasks.length === 0 ? (
          <div className="flex items-center gap-3 p-3 rounded-xl bg-muted/40 text-sm text-muted-foreground">
            <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />
            Nothing due today. Pick 1–3 things that move your goals forward.
          </div>
        ) : (
          <>
            {top.length > 0 && (
              <div className="rounded-xl border border-amber-300/40 bg-gradient-to-br from-amber-400/10 to-transparent p-1">
                <p className="text-[10px] font-semibold uppercase tracking-widest text-amber-600 dark:text-amber-400 px-2 pt-1.5 flex items-center gap-1">
                  <Star className="w-3 h-3" fill="currentColor" /> Top {top.length}
                </p>
                <AnimatePresence initial={false}>
                  {top.map((t) => <TaskRow key={t.id} task={t} onOpen={setEditing} />)}
                </AnimatePresence>
              </div>
            )}
            <div className="-mx-1">
              <AnimatePresence initial={false}>
                {rest.map((t) => <TaskRow key={t.id} task={t} onOpen={setEditing} />)}
              </AnimatePresence>
            </div>
          </>
        )}
      </CardContent>
      <TaskEditor task={editing} onClose={() => setEditing(null)} />
    </Card>
  );
}
