import { timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";
import { cleanEnv } from "@/lib/env-clean";
import { db } from "@/server/db/client";
import { isPushConfigured, pushProblem } from "@/server/services/push";
import { rememberedNext, remindersChanged } from "@/server/services/reminder-clock";
import { runReminders } from "@/server/services/reminders";

/**
 * Sends reminders as Web Push, so they arrive even when the app is closed.
 * Call it every minute from a scheduler (cron-job.org) with the header
 * `Authorization: Bearer <CRON_SECRET>`. Between reminders it answers from
 * memory and does not touch the database, which can then sleep.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  const secret = cleanEnv(process.env.CRON_SECRET);
  const provided = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim() ?? new URL(req.url).searchParams.get("key") ?? "";
  const a = Buffer.from(provided), b = Buffer.from(secret);
  if (!secret || a.length !== b.length || !timingSafeEqual(a, b)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!isPushConfigured()) return NextResponse.json({ error: "VAPID keys not configured", problem: pushProblem() }, { status: 503 });

  const next = await rememberedNext();
  if (Date.now() < next) return NextResponse.json({ ok: true, idle: true, next: new Date(next).toISOString() });
  const result = await runReminders(db);
  remindersChanged();
  return NextResponse.json({ ok: true, ...result });
}
