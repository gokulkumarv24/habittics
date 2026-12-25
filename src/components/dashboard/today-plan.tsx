"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Check, Clock, Droplet, CalendarDays, ArrowRight } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { localDateKey } from "@/lib/dates";
import { useDayPlan } from "@/hooks/use-day-plan";
import { statusOf, useHabitActions } from "@/hooks/use-habit-actions";
import { NowCard, useNowMinutes } from "@/components/planner/now-card";

const PRIORITY_LABELS = ["Normal", "High", "Urgent"];
const PRIORITY_COLORS = ["text-muted-foreground", "text-yellow-500", "text-red-500"];

export function TodayPlan() {
  const today = localDateKey();
  const now = useNowMinutes();
  const router = useRouter();
  const { plan, items: all, habitBlocks, toggle, move } = useDayPlan(today, today);
  const { setStatus } = useHabitActions();
  const items = [...all].sort((a, b) => (a.startTime ?? "99").localeCompare(b.startTime ?? "99"));
  const scheduledHabits = habitBlocks.filter((b) => b.startTime).sort((a, b) => a.startTime!.localeCompare(b.startTime!));
  const completedCount = items.filter((i) => i.completed).length;
  const totalCount = items.length;

  const hasContent = items.length > 0 || scheduledHabits.length > 0 || plan?.note;

  return (
    <Card className="card-lift">
      <CardHeader className="pb-3 flex flex-row items-center justify-between">
        <CardTitle className="flex items-center gap-2 text-base">
          <CalendarDays className="w-5 h-5 text-primary" />
          Today&apos;s Plan
        </CardTitle>
        <Link href="/planner">
          <Button variant="ghost" size="sm" className="text-xs gap-1">
            Open Planner <ArrowRight className="w-3 h-3" />
          </Button>
        </Link>
      </CardHeader>
      <CardContent className="space-y-3">
        {/* Day Intention */}
        {plan?.note && (
          <div className="text-sm italic text-muted-foreground bg-muted/40 rounded-lg px-3 py-2">
            &ldquo;{plan.note}&rdquo;
          </div>
        )}

        <NowCard items={items} now={now} onDone={toggle} onMove={(m) => void move(m)} onFix={() => router.push("/planner?fix=1")} />

        {/* Scheduled Habits */}
        {scheduledHabits.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Habits</p>
            {scheduledHabits.map(({ habit, startTime }) => {
              const done = statusOf(habit) === "done";
              return (
                <div key={habit.id} className={`flex items-center gap-2 px-2 py-1.5 rounded-md bg-muted/30 border ${done ? "opacity-60" : ""}`}>
                  <button type="button" onClick={() => void setStatus(habit, statusOf(habit) === "none" ? "done" : "none")} aria-label={done ? `Undo watering ${habit.title}` : `Water ${habit.title}`} className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${done ? "bg-primary border-primary text-white" : "border-sky-500 text-sky-500"}`}>
                    {done ? <Check className="w-2.5 h-2.5" /> : <Droplet className="w-2 h-2" fill="currentColor" />}
                  </button>
                  <span className="text-xs text-muted-foreground font-mono">{startTime}</span>
                  <span className={`text-sm truncate ${done ? "line-through" : ""}`}>{habit.title}</span>
                </div>
              );
            })}
          </div>
        )}

        {/* Planned Activities */}
        {items.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Activities</p>
            {items.map((item) => (
              <div
                key={item.id}
                className={`flex items-center gap-2 px-2 py-1.5 rounded-md border transition-all ${
                  item.completed ? "opacity-60 bg-muted/20" : "bg-card"
                }`}
              >
                <button
                  onClick={() => toggle(item.id)}
                  className={`w-4 h-4 rounded border-2 flex items-center justify-center shrink-0 transition-colors ${
                    item.completed
                      ? "bg-primary border-primary"
                      : "border-muted-foreground/40 hover:border-primary"
                  }`}
                >
                  {item.completed && <Check className="w-2.5 h-2.5 text-white" />}
                </button>
                <div className="flex-1 min-w-0">
                  <p className={`text-sm truncate ${item.completed ? "line-through text-muted-foreground" : ""}`}>
                    {item.title}
                  </p>
                </div>
                {item.startTime && (
                  <span className="text-[10px] text-muted-foreground flex items-center gap-0.5">
                    <Clock className="w-2.5 h-2.5" />
                    {item.startTime}
                  </span>
                )}
                {item.priority > 0 && (
                  <span className={`text-[10px] font-medium ${PRIORITY_COLORS[item.priority]}`}>
                    {PRIORITY_LABELS[item.priority]}
                  </span>
                )}
              </div>
            ))}
            <div className="text-xs text-muted-foreground pt-1">
              {completedCount}/{totalCount} done
            </div>
          </div>
        )}

        {/* Empty State */}
        {!hasContent && (
          <div className="text-center py-4 text-sm text-muted-foreground">
            <p>No plan for today yet.</p>
            <Link href="/planner">
              <Button variant="link" size="sm" className="mt-1 text-xs">
                Plan your day →
              </Button>
            </Link>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
