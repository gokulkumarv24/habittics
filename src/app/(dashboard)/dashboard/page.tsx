"use client";

import Link from "next/link";
import { useSession } from "next-auth/react";
import { format } from "date-fns";
import { motion } from "framer-motion";
import { Droplet, CheckSquare, Timer, Flower2, Flame } from "lucide-react";
import { StatsOverview } from "@/components/dashboard/stats-overview";
import { TodayHabits } from "@/components/dashboard/today-habits";
import { TodayPlan } from "@/components/dashboard/today-plan";
import { WeeklyChart } from "@/components/dashboard/weekly-chart";
import { ActiveGoals } from "@/components/dashboard/active-goals";
import { StreakCalendar } from "@/components/dashboard/streak-calendar";
import { MilestoneBanner } from "@/components/dashboard/milestone-banner";
import { GardenWeather } from "@/components/dashboard/garden-weather";
import { MoodCheckIn } from "@/components/dashboard/mood-checkin";
import { ReviewBanner } from "@/components/dashboard/review-banner";
import { TodayFocus } from "@/components/dashboard/today-focus";
import { ShutdownBanner } from "@/components/dashboard/shutdown-banner";
import { PromptCard } from "@/components/creative/prompt-card";
import { CharacterCard } from "@/components/character/character-card";
import { getGreeting, cn } from "@/lib/utils";
import { trpc } from "@/lib/trpc";
import { Plant } from "@/components/garden/plant";
import { localDateKey } from "@/lib/dates";
import { isScheduledOnKey, type Frequency } from "@/lib/streak";
import { statusOf } from "@/hooks/use-habit-actions";

function Glance({
  href,
  icon: Icon,
  label,
  value,
  sub,
  tone,
  i,
}: {
  href: string;
  icon: typeof Droplet;
  label: string;
  value: string;
  sub?: string;
  tone: string;
  i: number;
}) {
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 * i, duration: 0.4, ease: [0.16, 1, 0.3, 1] }}>
      <Link
        href={href}
        className="group flex items-center gap-3 rounded-2xl border bg-card/70 backdrop-blur px-3.5 py-3 hover:-translate-y-0.5 hover:shadow-card transition-all"
      >
        <span className={cn("w-10 h-10 rounded-xl flex items-center justify-center shrink-0", tone)}>
          <Icon className="w-5 h-5" />
        </span>
        <span className="min-w-0">
          <span className="block text-lg font-bold font-mono leading-none tabular-nums">{value}</span>
          <span className="block text-[11px] text-muted-foreground mt-1 truncate">
            {label}
            {sub ? ` · ${sub}` : ""}
          </span>
        </span>
      </Link>
    </motion.div>
  );
}

export default function DashboardPage() {
  const { data: session } = useSession();
  const firstName = session?.user?.name?.split(" ")[0] || "there";
  const todayKey = localDateKey();
  const { data: habits } = trpc.habit.getAll.useQuery({ dateKey: todayKey });
  const { data: tasks } = trpc.task.today.useQuery({ dateKey: todayKey });
  const { data: focus } = trpc.focus.today.useQuery({ dateKey: todayKey });
  const { data: garden } = trpc.garden.stats.useQuery();

  const scheduled = (habits ?? []).filter(
    (h) => h.kind !== "QUIT" && isScheduledOnKey(h.frequency as Frequency, h.customDays, todayKey) && statusOf(h) !== "skipped"
  );
  const watered = scheduled.filter((h) => statusOf(h) === "done").length;
  const openTasks = (tasks ?? []).filter((t) => t.status !== "DONE").length;
  const doneTasks = (tasks ?? []).length - openTasks;
  const bestStreak = Math.max(0, ...(habits ?? []).filter((h) => h.kind !== "QUIT").map((h) => h.streak?.currentStreak ?? 0));

  const topStreak = habits
    ?.filter((h) => h.kind !== "QUIT" && (h.streak?.currentStreak ?? 0) > 0)
    .sort((a, b) => (b.streak?.currentStreak ?? 0) - (a.streak?.currentStreak ?? 0))[0];

  return (
    <div className="space-y-6 relative">
      <div className="greenhouse-atmosphere" />
      <MilestoneBanner habits={habits ?? []} />

      {/* Hero */}
      <section className="relative overflow-hidden rounded-3xl border bg-gradient-to-br from-emerald-500/10 via-card to-amber-300/10 p-5 lg:p-7">
        <div className="absolute -right-10 -top-10 w-64 h-64 rounded-full bg-emerald-400/10 blur-3xl pointer-events-none" />
        <div className="relative flex flex-col xl:flex-row xl:items-end gap-5 xl:gap-8">
          <div className="flex-1 min-w-0 flex items-end gap-4">
            {topStreak && (
              <Link href={`/habits/${topStreak.id}`} className="hidden sm:block w-16 h-20 shrink-0" title={`${topStreak.title} — ${topStreak.streak?.currentStreak}d`}>
                <Plant streak={topStreak.streak?.currentStreak ?? 0} species={topStreak.plantSpecies} />
              </Link>
            )}
            <div className="min-w-0">
              <p className="text-sm font-medium text-muted-foreground">{format(new Date(), "EEEE, MMMM d")}</p>
              <h1 className="text-2xl lg:text-4xl font-bold tracking-tight mt-1">
                {getGreeting()}, <span className="text-gradient">{firstName}</span>
              </h1>
              <p className="text-muted-foreground mt-1 text-sm lg:text-base">
                {scheduled.length === 0 && openTasks === 0
                  ? "A quiet day — plant something new?"
                  : watered === scheduled.length && openTasks === 0
                  ? "Everything's done. Your garden is thriving 🌸"
                  : `${scheduled.length - watered} habit${scheduled.length - watered === 1 ? "" : "s"} to water · ${openTasks} task${openTasks === 1 ? "" : "s"} to ship`}
              </p>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 xl:w-[620px] shrink-0">
            <Glance i={0} href="/habits" icon={Droplet} label="Habits" value={`${watered}/${scheduled.length}`} tone="bg-emerald-500/12 text-emerald-600 dark:text-emerald-400" />
            <Glance i={1} href="/tasks?view=list" icon={CheckSquare} label="Tasks" value={`${doneTasks}/${(tasks ?? []).length}`} tone="bg-indigo-500/12 text-indigo-600 dark:text-indigo-400" />
            <Glance i={2} href="/focus" icon={Timer} label="Focus" value={`${focus?.totalMinutes ?? 0}m`} tone="bg-sky-500/12 text-sky-600 dark:text-sky-400" />
            <Glance i={3} href="/greenhouse" icon={bestStreak > 0 ? Flame : Flower2} label={bestStreak > 0 ? "Best streak" : `Level ${garden?.level ?? 1}`} value={bestStreak > 0 ? `${bestStreak}d` : `${garden?.pct ?? 0}%`} tone="bg-amber-500/12 text-amber-600 dark:text-amber-400" />
          </div>
        </div>
      </section>

      <ReviewBanner />
      <ShutdownBanner />

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Main column */}
        <div className="xl:col-span-8 space-y-6 min-w-0">
          <GardenWeather />
          <div className="grid grid-cols-1 min-[1800px]:grid-cols-2 gap-6 items-start">
            <TodayHabits />
            <TodayFocus />
          </div>
          <div className="xl:hidden">
            <MoodCheckIn />
          </div>
          <TodayPlan />
          <StatsOverview />
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <StreakCalendar />
            <WeeklyChart />
          </div>
        </div>

        {/* Right rail */}
        <aside className="xl:col-span-4 space-y-6 xl:sticky xl:top-20">
          <div className="hidden xl:block">
            <MoodCheckIn />
          </div>
          <CharacterCard />
          <ActiveGoals />
          <PromptCard />
        </aside>
      </div>
    </div>
  );
}
