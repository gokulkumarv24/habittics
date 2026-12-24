import { computeXp, levelProgress, SPECIES } from "@/lib/garden";
import { STREAK_MILESTONES } from "@/lib/streak";

type DbClient = typeof import("@/server/db/client").db;

/** XP, level and species unlocks — derived from the user's real activity. */
export async function getGardenStats(db: DbClient, userId: string) {
  const [completions, checkIns, reviews, focus, streaks, tasksDone] = await Promise.all([
    db.habitLog.count({ where: { completed: true, habit: { userId } } }),
    db.dailyCheckIn.count({ where: { userId } }),
    db.weeklyReview.count({ where: { userId } }),
    db.focusSession.aggregate({ where: { userId }, _sum: { minutes: true } }),
    db.habitStreak.findMany({
      where: { habit: { userId } },
      select: { longestStreak: true, habit: { select: { weeklyTarget: true } } },
    }),
    db.task.count({ where: { userId, status: "DONE" } }),
  ]);

  const milestones = streaks.reduce(
    (sum, s) => sum + STREAK_MILESTONES.filter((m) => s.longestStreak * (s.habit.weeklyTarget ? 7 : 1) >= m).length,
    0
  );
  const focusMinutes = focus._sum.minutes ?? 0;
  const xp = computeXp({ completions, tasksDone, checkIns, reviews, focusMinutes, milestones });
  const progress = levelProgress(xp);

  return {
    ...progress,
    breakdown: { completions, tasksDone, checkIns, reviews, focusMinutes, milestones },
    unlockedSpecies: SPECIES.filter((s) => progress.level >= s.unlockLevel).map((s) => s.id),
    nextUnlock: SPECIES.find((s) => s.unlockLevel > progress.level) ?? null,
  };
}
