import { ARCHETYPES, characterXp, getArchetype, stageFor, type ArchetypeId } from "@/lib/characters";
import { evaluateBadges, type BadgeMetrics } from "@/lib/badges";
import { computeQuitStreak } from "@/lib/streak";
import { dateKeyInTimezone, utcDateToKey } from "@/lib/dates";
import { getGardenStats } from "@/server/services/garden";

type DbClient = typeof import("@/server/db/client").db;

async function tzOf(db: DbClient, userId: string) {
  return (await db.userSettings.findUnique({ where: { userId } }))?.timezone ?? "UTC";
}

/** XP for one active character: only activity since it was started counts. */
async function xpFor(db: DbClient, userId: string, archetype: ArchetypeId, since: Date, tz: string) {
  const sinceDay = new Date(`${dateKeyInTimezone(tz, since)}T00:00:00Z`);
  const [linkedCompletions, linkedTasksDone, linkedGoalsCompleted] = await Promise.all([
    db.habitLog.count({ where: { completed: true, date: { gte: sinceDay }, habit: { userId, archetype } } }),
    db.task.count({ where: { userId, status: "DONE", completedAt: { gte: since }, goal: { archetype } } }),
    db.goal.count({ where: { userId, archetype, status: "COMPLETED", updatedAt: { gte: since } } }),
  ]);
  const extra: Parameters<typeof characterXp>[1] = { linkedCompletions, linkedTasksDone, linkedGoalsCompleted };

  if (archetype === "creator") {
    [extra.ideasCaptured, extra.ideasBloomed] = await Promise.all([
      db.idea.count({ where: { userId, createdAt: { gte: since } } }),
      db.idea.count({ where: { userId, stage: "BLOOM", updatedAt: { gte: since } } }),
    ]);
  } else if (archetype === "sage") {
    [extra.checkIns, extra.reviews] = await Promise.all([
      db.dailyCheckIn.count({ where: { userId, createdAt: { gte: since } } }),
      db.weeklyReview.count({ where: { userId, createdAt: { gte: since } } }),
    ]);
  } else if (archetype === "builder") {
    const [tasksDone, focus] = await Promise.all([
      db.task.count({ where: { userId, status: "DONE", completedAt: { gte: since } } }),
      db.focusSession.aggregate({ where: { userId, createdAt: { gte: since } }, _sum: { minutes: true } }),
    ]);
    extra.tasksDone = tasksDone;
    extra.focusMinutes = focus._sum.minutes ?? 0;
  } else if (archetype === "guardian") {
    const quits = await db.habit.findMany({
      where: { userId, kind: "QUIT", isArchived: false },
      select: { startDate: true, logs: { where: { slipped: true }, select: { date: true } } },
    });
    const today = dateKeyInTimezone(tz);
    const sinceKey = dateKeyInTimezone(tz, since);
    extra.quitCleanDays = quits.reduce((sum, q) => {
      const startKey = utcDateToKey(q.startDate) > sinceKey ? utcDateToKey(q.startDate) : sinceKey;
      const slips = new Set(q.logs.map((l) => utcDateToKey(l.date)).filter((k) => k >= sinceKey));
      return sum + computeQuitStreak({ slipKeys: slips, startKey, todayKey: today });
    }, 0);
  } else if (archetype === "connector") {
    extra.partners = await db.partnership.count({
      where: { acceptedAt: { not: null }, OR: [{ inviterId: userId }, { inviteeId: userId }] },
    });
  }

  const xp = characterXp(archetype, extra);
  return { xp, breakdown: extra };
}

export async function getCharacterOverview(db: DbClient, userId: string) {
  const tz = await tzOf(db, userId);
  const rows = await db.character.findMany({ where: { userId }, orderBy: { createdAt: "asc" } });
  const [linkedHabits, linkedGoals] = await Promise.all([
    db.habit.groupBy({ by: ["archetype"], where: { userId, isArchived: false, archetype: { not: null } }, _count: true }),
    db.goal.groupBy({ by: ["archetype"], where: { userId, archetype: { not: null }, status: { in: ["NOT_STARTED", "IN_PROGRESS"] } }, _count: true }),
  ]);
  const count = (list: { archetype: string | null; _count: number }[], id: string) => list.find((l) => l.archetype === id)?._count ?? 0;

  const active = await Promise.all(
    rows
      .filter((r) => !r.collectedAt)
      .map(async (r) => {
        const a = getArchetype(r.archetype)!;
        const { xp, breakdown } = await xpFor(db, userId, a.id, r.startedAt, tz);
        return {
          id: r.id,
          archetype: a.id,
          name: r.name,
          startedAt: r.startedAt,
          xp,
          stage: stageFor(xp),
          breakdown,
          linkedHabits: count(linkedHabits, a.id),
          linkedGoals: count(linkedGoals, a.id),
        };
      })
  );
  const collected = rows
    .filter((r) => r.collectedAt)
    .map((r) => ({ id: r.id, archetype: r.archetype as ArchetypeId, name: r.name, collectedAt: r.collectedAt!, finalXp: r.finalXp ?? 0, startedAt: r.startedAt }));
  return { active, collected, available: ARCHETYPES.filter((a) => !active.some((c) => c.archetype === a.id)).map((a) => a.id) };
}

export async function getBadgeMetrics(db: DbClient, userId: string): Promise<BadgeMetrics> {
  const tz = await tzOf(db, userId);
  const [
    habitsCreated, streaks, completions, tasksDone, goalsCompleted, focus, ideasCaptured, ideasBloomed,
    checkIns, reviews, earlyLogs, plans, quits, partners, charactersCollected, garden,
  ] = await Promise.all([
    db.habit.count({ where: { userId } }),
    db.habitStreak.findMany({ where: { habit: { userId, kind: { not: "QUIT" } } }, select: { longestStreak: true, habit: { select: { weeklyTarget: true } } } }),
    db.habitLog.count({ where: { completed: true, habit: { userId } } }),
    db.task.count({ where: { userId, status: "DONE" } }),
    db.goal.count({ where: { userId, status: "COMPLETED" } }),
    db.focusSession.aggregate({ where: { userId }, _sum: { minutes: true } }),
    db.idea.count({ where: { userId } }),
    db.idea.count({ where: { userId, stage: "BLOOM" } }),
    db.dailyCheckIn.count({ where: { userId } }),
    db.weeklyReview.count({ where: { userId } }),
    db.habitLog.findMany({ where: { completed: true, habit: { userId } }, select: { date: true, createdAt: true }, orderBy: { createdAt: "desc" }, take: 3000 }),
    db.dayPlan.findMany({ where: { userId }, select: { _count: { select: { items: true } } } }),
    db.habit.findMany({
      where: { userId, kind: "QUIT" },
      select: { startDate: true, streak: { select: { longestStreak: true } }, logs: { where: { slipped: true }, select: { date: true } } },
    }),
    db.partnership.count({ where: { acceptedAt: { not: null }, OR: [{ inviterId: userId }, { inviteeId: userId }] } }),
    db.character.count({ where: { userId, collectedAt: { not: null } } }),
    getGardenStats(db, userId),
  ]);

  const hourFmt = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", hourCycle: "h23" });
  // Early bird: logged before 8am local, on the day itself (backfills don't count)
  const earlyBird = earlyLogs.filter((l) => utcDateToKey(l.date) === dateKeyInTimezone(tz, l.createdAt) && Number(hourFmt.format(l.createdAt)) < 8).length;
  const today = dateKeyInTimezone(tz);
  const quitClean = quits.reduce((best, q) => {
    const current = computeQuitStreak({
      slipKeys: new Set(q.logs.map((l) => utcDateToKey(l.date))),
      startKey: utcDateToKey(q.startDate),
      todayKey: today,
    });
    return Math.max(best, current, q.streak?.longestStreak ?? 0);
  }, 0);

  return {
    habitsCreated,
    bestStreak: streaks.reduce((m, s) => Math.max(m, s.longestStreak * (s.habit.weeklyTarget ? 7 : 1)), 0),
    completions,
    tasksDone,
    goalsCompleted,
    focusHours: Math.floor((focus._sum.minutes ?? 0) / 60),
    ideasCaptured,
    ideasBloomed,
    checkIns,
    reviews,
    earlyBird,
    planDays: plans.filter((p) => p._count.items >= 3).length,
    quitClean,
    partners,
    charactersCollected,
    gardenLevel: garden.level,
  };
}

export async function getBadges(db: DbClient, userId: string) {
  return evaluateBadges(await getBadgeMetrics(db, userId));
}
