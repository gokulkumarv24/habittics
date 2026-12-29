import { NextResponse } from "next/server";
import { z } from "zod";
import { auth } from "@/server/auth/config";
import { db } from "@/server/db/client";
import { DATE_KEY_REGEX } from "@/lib/dates";
import { setHabitLog } from "@/server/services/habit-log";
import { remindersChanged } from "@/server/services/reminder-clock";

/**
 * Minimal JSON endpoint the service worker calls from a notification's
 * "Mark done" and "In 1 hour" actions (no tRPC client is available there).
 */
const bodySchema = z.object({
  habitId: z.string().min(1),
  dateKey: z.string().regex(DATE_KEY_REGEX),
  status: z.enum(["done", "skipped", "later"]).default("done"),
});

export async function POST(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "bad request" }, { status: 400 });

  try {
    if (parsed.data.status === "later") {
      const habit = await db.habit.findFirst({ where: { id: parsed.data.habitId, userId: session.user.id, isArchived: false }, select: { id: true, title: true } });
      if (!habit) return NextResponse.json({ error: "not found" }, { status: 404 });
      const key = `later:${habit.id}`;
      const payload = { title: `${habit.title}: now? 🌱`, body: "You asked to be reminded again.", url: "/dashboard", tag: `habit-${habit.id}`, habitId: habit.id, dateKey: parsed.data.dateKey };
      const data = { sendAt: new Date(Date.now() + 60 * 60_000), payload };
      await db.scheduledPush.upsert({ where: { key }, update: data, create: { ...data, key, userId: session.user.id } });
      remindersChanged();
      return NextResponse.json({ ok: true });
    }
    const { streak } = await setHabitLog(db, session.user.id, {
      ...parsed.data,
      status: parsed.data.status,
      todayKey: parsed.data.dateKey,
    });
    remindersChanged();
    return NextResponse.json({ ok: true, streak: streak.currentStreak });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 400 });
  }
}
