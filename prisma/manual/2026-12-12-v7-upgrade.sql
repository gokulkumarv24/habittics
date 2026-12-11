-- HabitFlow v7 schema upgrade (generated 2026-12-12 with `prisma migrate diff`)
-- Run AFTER v3–v4, v5 and v6. Adds characters, planner templates, the
-- habit/goal "archetype" link and planner-item task link. Purely additive. Run once.
--   Neon console → SQL Editor → paste → Run     (or: npx prisma db push)

-- AlterTable
ALTER TABLE "habits" ADD COLUMN     "archetype" TEXT;

-- AlterTable
ALTER TABLE "goals" ADD COLUMN     "archetype" TEXT;

-- AlterTable
ALTER TABLE "day_plan_items" ADD COLUMN     "taskId" TEXT;

-- CreateTable
CREATE TABLE "characters" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "archetype" TEXT NOT NULL,
    "name" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "collectedAt" TIMESTAMP(3),
    "finalXp" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "characters_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plan_templates" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "items" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "plan_templates_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "characters_userId_collectedAt_idx" ON "characters"("userId", "collectedAt");

-- CreateIndex
CREATE INDEX "plan_templates_userId_idx" ON "plan_templates"("userId");

-- AddForeignKey
ALTER TABLE "characters" ADD CONSTRAINT "characters_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_templates" ADD CONSTRAINT "plan_templates_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

