-- HabitFlow v5 schema upgrade (generated 2026-12-12 with `prisma migrate diff`)
-- Run AFTER 2026-12-11-v3-v4-upgrade.sql (skip that one only if you already ran it).
-- Adds: task checklist / repeat rule / next-occurrence link, onboarding timestamp.
-- Purely additive (new nullable or defaulted columns). Run once.
--   Neon console → SQL Editor → paste → Run     (or: npx prisma db push)

-- AlterTable
ALTER TABLE "user_settings" ADD COLUMN     "onboardedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "tasks" ADD COLUMN     "checklist" JSONB NOT NULL DEFAULT '[]',
ADD COLUMN     "recurrence" TEXT,
ADD COLUMN     "spawnedNextId" TEXT;

