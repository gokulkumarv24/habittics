-- HabitFlow v9 schema upgrade (generated 2026-12-25 with `prisma migrate diff`)
-- Run AFTER v8. Adds island decorations, daily quests and shared builds.
-- Purely additive. Run once.
--   Neon console → SQL Editor → paste → Run     (or: npx prisma db push)

-- AlterTable
ALTER TABLE "user_settings" ADD COLUMN     "islandLayout" JSONB;

-- CreateTable
CREATE TABLE "island_quests" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "kind" TEXT NOT NULL,
    "target" INTEGER NOT NULL,
    "habitId" TEXT,
    "reward" TEXT NOT NULL,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "island_quests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shared_builds" (
    "id" TEXT NOT NULL,
    "partnershipId" TEXT NOT NULL,
    "startDate" DATE NOT NULL,
    "kind" TEXT NOT NULL,
    "target" INTEGER NOT NULL,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shared_builds_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "island_quests_userId_date_key" ON "island_quests"("userId", "date");

-- CreateIndex
CREATE UNIQUE INDEX "shared_builds_partnershipId_startDate_key" ON "shared_builds"("partnershipId", "startDate");

-- AddForeignKey
ALTER TABLE "island_quests" ADD CONSTRAINT "island_quests_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shared_builds" ADD CONSTRAINT "shared_builds_partnershipId_fkey" FOREIGN KEY ("partnershipId") REFERENCES "partnerships"("id") ON DELETE CASCADE ON UPDATE CASCADE;

