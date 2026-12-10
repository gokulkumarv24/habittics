import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/server/auth/config";
import { db } from "@/server/db/client";
import { DATE_KEY_REGEX } from "@/lib/dates";
import { setHabitLog } from "@/server/services/habit-log";

/**
 * Minimal JSON endpoint the service worker calls from a notification's
 * "Mark done" action (no tRPC client is available there).
 */
const bodySchema = z.object({
  habitId: z.string().min(1),
  dateKey: z.string().regex(DATE_KEY_REGEX),
  status: z.enum(["done", "skipped"]).default("done"),
});

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "bad request" }, { status: 400 });

  try {
    const { streak } = await setHabitLog(db, session.user.id, {
      ...parsed.data,
      todayKey: parsed.data.dateKey,
    });
    return NextResponse.json({ ok: true, streak: streak.currentStreak });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 400 });
  }
}
