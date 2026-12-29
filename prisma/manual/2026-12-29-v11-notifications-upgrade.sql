-- HabitFlow v11 schema upgrade (generated 2026-12-29 with `prisma migrate diff`)
-- Run AFTER v10. Adds notification choices and pushes with a time of their own.
-- Purely additive. Run once.
--   Neon console → SQL Editor → paste → Run     (or: npx prisma db push)

-- AlterTable
ALTER TABLE "user_settings" ADD COLUMN     "notify" JSONB;

-- CreateTable
CREATE TABLE "scheduled_pushes" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "sendAt" TIMESTAMP(3) NOT NULL,
    "payload" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "scheduled_pushes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "scheduled_pushes_key_key" ON "scheduled_pushes"("key");

-- CreateIndex
CREATE INDEX "scheduled_pushes_sendAt_idx" ON "scheduled_pushes"("sendAt");

-- AddForeignKey
ALTER TABLE "scheduled_pushes" ADD CONSTRAINT "scheduled_pushes_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

