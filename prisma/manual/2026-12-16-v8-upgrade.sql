-- HabitFlow v8 schema upgrade (generated 2026-12-16 with `prisma migrate diff`)
-- Run AFTER v3–v4, v5, v6 and v7. Adds the Forgiveness-phase fields: flexible
-- weekly habit targets and vacation mode. Purely additive. Run once.
--   Neon console → SQL Editor → paste → Run     (or: npx prisma db push)

-- AlterTable
ALTER TABLE "habits" ADD COLUMN     "weeklyTarget" INTEGER;

-- AlterTable
ALTER TABLE "user_settings" ADD COLUMN     "vacationStart" DATE,
ADD COLUMN     "vacationUntil" DATE;
