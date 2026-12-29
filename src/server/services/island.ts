import type { Prisma } from "@prisma/client";
import { dateKeyInTimezone, dateKeyToUtcDate, utcDateToKey, weekStartKeyOf, type DateKey } from "@/lib/dates";
import { buildHistory, type HistoryFrame } from "@/lib/island-history";
import { buildTarget, buildName, nextBuildKind, weeklyLoad } from "@/lib/island-build";
import { layoutProblem, parseLayout, type DecorMetrics, type PlacedItem } from "@/lib/island-decor";
import { pickQuest, pickReward, questProgress, type Quest, type QuestFacts, type QuestKind } from "@/lib/island-quest";
import type { Frequency } from "@/lib/streak";
import { getGardenStats } from "@/server/services/garden";
import { getHabitViews, vacationOf } from "@/server/services/habit-view";
import { pushSoon } from "@/server/services/push";

type DbClient = typeof import("@/server/db/client").db;

const hourIn = (tz: string, d: Date) => {
  const read = (timeZone: string) => Number(new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", hourCycle: "h23" }).format(d));
  try {
    return read(tz);
  } catch {
    return read("UTC");
  }
};

// ---------- Decorations ----------

/** What unlocks decorations. All of it is permanent progress, so nothing re-locks when a streak ends. */
export async function getDecorMetrics(db: DbClient, userId: string): Promise<DecorMetrics> {
  const [garden, streaks, goals, quests] = await Promise.all([
    getGardenStats(db, userId),
    db.habitStreak.findMany({ where: { habit: { userId, kind: { not: "QUIT" } } }, select: { longestStreak: true, habit: { select: { weeklyTarget: true } } } }),
    db.goal.count({ where: { userId, status: "COMPLETED" } }),
    db.islandQuest.count({ where: { userId, completedAt: { not: null } } }),
  ]);
  return {
    level: garden.level,
    bestStreak: streaks.reduce((m, s) => Math.max(m, s.longestStreak * (s.habit.weeklyTarget ? 7 : 1)), 0),
    goals,
    focusMinutes: garden.breakdown.focusMinutes,
    quests,
  };
}

export async function getLayout(db: DbClient, userId: string): Promise<PlacedItem[]> {
  return parseLayout((await db.userSettings.findUnique({ where: { userId }, select: { islandLayout: true } }))?.islandLayout);
}

/** Saves a whole layout. Returns what is wrong with it, or null when saved. */
export async function saveLayout(db: DbClient, userId: string, items: PlacedItem[], todayKey: DateKey): Promise<string | null> {
  const [previous, metrics] = await Promise.all([getLayout(db, userId), getDecorMetrics(db, userId)]);
  const problem = layoutProblem(items, previous, metrics);
  if (problem) return problem;
  const islandLayout = items.map(({ item, x, z, rot, at }) => ({ item, x, z, rot, at: at > todayKey ? todayKey : at })) satisfies Prisma.InputJsonValue;
  await db.userSettings.upsert({ where: { userId }, update: { islandLayout }, create: { userId, islandLayout } });
  return null;
}

// ---------- Daily quest ----------

async function questFacts(db: DbClient, userId: string, dateKey: DateKey, tz: string): Promise<{ facts: QuestFacts; onVacation: boolean; titles: Map<string, string> }> {
  const date = dateKeyToUtcDate(dateKey);
  const [views, focus, recentTasks, openTasks, checkIn] = await Promise.all([
    getHabitViews(db, userId, dateKey, { isArchived: false, kind: { not: "QUIT" } }),
    db.focusSession.aggregate({ where: { userId, date }, _sum: { minutes: true } }),
    db.task.findMany({ where: { userId, status: "DONE", completedAt: { gte: new Date(date.getTime() - 86_400_000) } }, select: { completedAt: true } }),
    db.task.count({ where: { userId, status: { not: "DONE" } } }),
    db.dailyCheckIn.count({ where: { userId, date } }),
  ]);
  const done = views.filter((h) => h.logs[0]?.completed);
  return {
    titles: new Map(views.map((h) => [h.id, h.title])),
    onVacation: !!views[0]?.onVacation,
    facts: {
      due: views.filter((h) => h.dueToday && !h.logs[0]?.skipped).map((h) => ({ id: h.id, done: !!h.logs[0]?.completed, momentum: h.momentum })),
      done: done.length,
      doneEarly: done.filter((h) => hourIn(tz, h.logs[0].createdAt) < 12 && dateKeyInTimezone(tz, h.logs[0].createdAt) === dateKey).length,
      focusMinutes: focus._sum.minutes ?? 0,
      tasksDone: recentTasks.filter((t) => t.completedAt && dateKeyInTimezone(tz, t.completedAt) === dateKey).length,
      openTasks,
      checkedIn: checkIn > 0,
      hour: hourIn(tz, new Date()),
    },
  };
}

/** Today's quest: chosen on first sight, then checked against real activity on every read. */
export async function getDailyQuest(db: DbClient, userId: string, dateKey: DateKey, tz: string) {
  const where = { userId_date: { userId, date: dateKeyToUtcDate(dateKey) } };
  const [found, { facts, onVacation, titles }] = await Promise.all([db.islandQuest.findUnique({ where }), questFacts(db, userId, dateKey, tz)]);
  let row = found;
  const seed = `${userId}|${dateKey}`;

  if (!row) {
    const q = onVacation ? null : pickQuest(facts, seed);
    if (!q) return null;
    // Two tabs may ask at once: the first one wins
    await db.islandQuest.createMany({ data: [{ userId, date: dateKeyToUtcDate(dateKey), ...q, reward: pickReward(seed) }], skipDuplicates: true });
    row = (await db.islandQuest.findUnique({ where }))!;
  } else if (!row.completedAt && row.kind === "habit" && !facts.due.some((h) => h.id === row!.habitId)) {
    // Its habit was archived or put to rest: choose something that is still possible
    const q = pickQuest(facts, `${seed}|again`);
    if (q) row = await db.islandQuest.update({ where, data: { ...q } });
  }

  const quest: Quest = { kind: row.kind as QuestKind, target: row.target, habitId: row.habitId };
  const progress = row.completedAt ? row.target : questProgress(quest, facts);
  let completed = !!row.completedAt;
  if (!completed && progress >= row.target) {
    await db.islandQuest.updateMany({ where: { id: row.id, completedAt: null }, data: { completedAt: new Date() } });
    completed = true;
  }
  return {
    kind: quest.kind,
    target: row.target,
    habitTitle: row.habitId ? titles.get(row.habitId) ?? null : null,
    progress,
    completed,
    missed: !completed && quest.kind === "early" && facts.hour >= 12,
    reward: row.reward,
  };
}

// ---------- Shared builds ----------

const habitWhere = (userId: string) => ({ userId, kind: { not: "QUIT" } }) satisfies Prisma.HabitWhereInput;

/**
 * The current project of a partnership. At most one starts per week; an
 * unfinished one simply carries on, so a slow week never loses pieces.
 */
export async function getSharedBuild(db: DbClient, p: { id: string; inviterId: string; inviteeId: string | null }, viewerId: string, todayKey: DateKey) {
  const members = [p.inviterId, p.inviteeId!];
  const monday = weekStartKeyOf(todayKey, 1);
  const [latest, finished] = await Promise.all([
    db.sharedBuild.findFirst({ where: { partnershipId: p.id }, orderBy: { startDate: "desc" } }),
    db.sharedBuild.findMany({ where: { partnershipId: p.id, completedAt: { not: null } }, select: { kind: true } }),
  ]);
  let build = latest;
  if (!build || (build.completedAt && utcDateToKey(build.startDate) < monday)) {
    const habits = await db.habit.findMany({ where: { isArchived: false, OR: members.map(habitWhere) }, select: { frequency: true, customDays: true, weeklyTarget: true } });
    const startDate = dateKeyToUtcDate(build ? monday : todayKey);
    await db.sharedBuild.createMany({
      data: [{ partnershipId: p.id, startDate, kind: nextBuildKind(finished.length), target: buildTarget(habits.reduce((s, h) => s + weeklyLoad(h), 0)) }],
      skipDuplicates: true,
    });
    build = (await db.sharedBuild.findUnique({ where: { partnershipId_startDate: { partnershipId: p.id, startDate } } }))!;
  }

  const pieces = await Promise.all(
    members.map((userId) => db.habitLog.count({ where: { completed: true, date: { gte: build.startDate }, habit: habitWhere(userId) } }))
  );
  const total = pieces[0] + pieces[1];
  let completed = !!build.completedAt;
  if (!completed && total >= build.target) {
    completed = true;
    const { count } = await db.sharedBuild.updateMany({ where: { id: build.id, completedAt: null }, data: { completedAt: new Date() } });
    if (count) {
      const title = `${buildName(build.kind)} finished`;
      const message = "You and your partner built it together. See it on your islands.";
      await db.notification.createMany({ data: members.map((userId) => ({ userId, type: "PARTNER" as const, title, message })) });
      for (const userId of members) if (userId !== viewerId) pushSoon(db, userId, "partner", { title, body: message, url: "/island", tag: "build" });
    }
  }
  const me = members.indexOf(viewerId);
  return {
    kind: build.kind,
    target: build.target,
    pieces: completed ? build.target : total,
    mine: pieces[me],
    theirs: pieces[1 - me],
    completed,
    finished: [...new Set([...finished.map((f) => f.kind), ...(completed ? [build.kind] : [])])],
  };
}

export async function getMyBuilds(db: DbClient, userId: string, todayKey: DateKey) {
  const rows = await db.partnership.findMany({
    where: { acceptedAt: { not: null }, OR: [{ inviterId: userId }, { inviteeId: userId }] },
    include: { inviter: { select: { name: true } }, invitee: { select: { name: true } } },
    orderBy: { acceptedAt: "asc" },
  });
  return Promise.all(
    rows.map(async (p) => ({
      partnershipId: p.id,
      partner: (p.inviterId === userId ? p.invitee : p.inviter)?.name?.split(" ")[0] ?? "Your partner",
      ...(await getSharedBuild(db, p, userId, todayKey)),
    }))
  );
}

// ---------- Time-lapse ----------

export async function getIslandHistory(db: DbClient, userId: string, todayKey: DateKey, tz: string): Promise<HistoryFrame[]> {
  const [settings, garden, habits, tasks, checkIns, reviews, goals, focus, quests] = await Promise.all([
    db.userSettings.findUnique({ where: { userId } }),
    getGardenStats(db, userId),
    db.habit.findMany({
      where: { userId, isArchived: false },
      orderBy: { order: "asc" },
      include: { logs: { select: { date: true, completed: true, skipped: true, slipped: true } } },
    }),
    db.task.findMany({ where: { userId, status: "DONE", completedAt: { not: null } }, select: { completedAt: true } }),
    db.dailyCheckIn.findMany({ where: { userId }, select: { date: true } }),
    db.weeklyReview.findMany({ where: { userId }, select: { createdAt: true } }),
    db.goal.findMany({ where: { userId, status: "COMPLETED" }, select: { id: true, color: true, updatedAt: true }, orderBy: { updatedAt: "asc" } }),
    db.focusSession.findMany({ where: { userId }, select: { date: true, minutes: true } }),
    db.islandQuest.findMany({ where: { userId, reward: "flower", completedAt: { not: null } }, select: { date: true } }),
  ]);
  const local = (d: Date) => dateKeyInTimezone(tz, d);
  const keysOf = (logs: { date: Date }[]) => new Set(logs.map((l) => utcDateToKey(l.date)));
  return buildHistory({
    todayKey,
    weekStartDay: settings?.weekStartDay ?? 1,
    vacation: vacationOf(settings),
    level: garden.level,
    habits: habits.map((h) => ({
      id: h.id,
      kind: h.kind,
      species: h.plantSpecies,
      frequency: h.frequency as Frequency,
      customDays: h.customDays,
      weeklyTarget: h.weeklyTarget,
      startKey: utcDateToKey(h.startDate),
      completed: keysOf(h.logs.filter((l) => l.completed)),
      skipped: keysOf(h.logs.filter((l) => l.skipped && !l.completed)),
      slipped: keysOf(h.logs.filter((l) => l.slipped)),
    })),
    tasks: tasks.map((t) => local(t.completedAt!)),
    checkIns: checkIns.map((c) => utcDateToKey(c.date)),
    reviews: reviews.map((r) => local(r.createdAt)),
    goals: goals.map((g) => ({ id: g.id, color: g.color, key: local(g.updatedAt) })),
    focus: focus.map((f) => ({ key: utcDateToKey(f.date), minutes: f.minutes })),
    flowers: quests.map((q) => utcDateToKey(q.date)),
  });
}
