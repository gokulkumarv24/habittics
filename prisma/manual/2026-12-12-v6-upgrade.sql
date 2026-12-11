-- HabitFlow v6 schema upgrade (generated 2026-12-12 with `prisma migrate diff`)
-- Run AFTER the v3–v4 and v5 files. Adds the Idea Garden table and the habit
-- "cue" (implementation intention) column. Purely additive. Run once.
--   Neon console → SQL Editor → paste → Run     (or: npx prisma db push)

-- CreateEnum
CREATE TYPE "IdeaStage" AS ENUM ('SEED', 'SPROUT', 'BLOOM');

-- AlterTable
ALTER TABLE "habits" ADD COLUMN     "cue" TEXT;

-- CreateTable
CREATE TABLE "ideas" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "color" TEXT NOT NULL DEFAULT '#facc15',
    "stage" "IdeaStage" NOT NULL DEFAULT 'SEED',
    "pinned" BOOLEAN NOT NULL DEFAULT false,
    "sourceUrl" TEXT,
    "taskId" TEXT,
    "goalId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ideas_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ideas_userId_stage_idx" ON "ideas"("userId", "stage");

-- CreateIndex
CREATE INDEX "ideas_userId_createdAt_idx" ON "ideas"("userId", "createdAt");

-- AddForeignKey
ALTER TABLE "ideas" ADD CONSTRAINT "ideas_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

