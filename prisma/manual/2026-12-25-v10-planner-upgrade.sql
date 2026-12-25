-- HabitFlow v10 schema upgrade (generated 2026-12-25 with `prisma migrate diff`)
-- Run AFTER v9. Adds repeating planner blocks, per-day habit times and the
-- "day planned" mark. Purely additive. Run once.
--   Neon console → SQL Editor → paste → Run     (or: npx prisma db push)

-- AlterTable
ALTER TABLE "day_plans" ADD COLUMN     "habitTimes" JSONB,
ADD COLUMN     "plannedAt" TIMESTAMP(3),
ADD COLUMN     "repeatsApplied" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "day_plan_items" ADD COLUMN     "repeatId" TEXT;

-- CreateTable
CREATE TABLE "plan_repeats" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "startTime" TEXT,
    "endTime" TEXT,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "color" TEXT NOT NULL DEFAULT '#10b981',
    "rule" TEXT NOT NULL,
    "startDate" DATE NOT NULL,
    "endDate" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "plan_repeats_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "plan_repeats_userId_idx" ON "plan_repeats"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "day_plan_items_dayPlanId_repeatId_key" ON "day_plan_items"("dayPlanId", "repeatId");

-- AddForeignKey
ALTER TABLE "plan_repeats" ADD CONSTRAINT "plan_repeats_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

