import * as webpush from "web-push";
import { after } from "next/server";
import { localMinutes } from "@/lib/dates";
import { isQuiet, readPrefs, type NotifyKind } from "@/lib/notify";
import { readVapid } from "@/server/services/vapid";

type DbClient = typeof import("@/server/db/client").db;

export interface PushPayload {
  title: string;
  body: string;
  url?: string;
  tag?: string;
  /** Lets the notification offer a "Mark done" action for this habit. */
  habitId?: string;
  dateKey?: string;
  badgeCount?: number;
}

let vapid: ReturnType<typeof readVapid> | null = null;
function setUp() {
  if (vapid) return vapid;
  vapid = readVapid(process.env);
  if ("keys" in vapid) webpush.setVapidDetails(vapid.keys.subject, vapid.keys.publicKey, vapid.keys.privateKey);
  else console.error("[push] off:", vapid.problem);
  return vapid;
}
export const isPushConfigured = () => "keys" in setUp();
/** Why push is off, in words; null when it is on. */
export const pushProblem = () => { const v = setUp(); return "problem" in v ? v.problem : null; };
export const pushPublicKey = () => { const v = setUp(); return "keys" in v ? v.keys.publicKey : null; };

export interface PushResult {
  sent: number;
  /** Devices that may work on another try (a timeout, a busy push service) */
  failed: number;
}

/**
 * Sends a push to every device the user subscribed. Subscriptions the push
 * service reports as gone (404/410) are deleted. Never throws.
 */
export async function sendPushToUser(db: DbClient, userId: string, payload: PushPayload, ttlMinutes = 60): Promise<PushResult> {
  const result: PushResult = { sent: 0, failed: 0 };
  if (!isPushConfigured()) return result;
  try {
    const settings = await db.userSettings.findUnique({ where: { userId }, select: { pushNotify: true } });
    if (settings && !settings.pushNotify) return result;
    const subs = await db.pushSubscription.findMany({ where: { userId } });
    await Promise.all(
      subs.map(async (sub) => {
        try {
          await webpush.sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, JSON.stringify(payload), {
            TTL: Math.max(1, Math.round(ttlMinutes)) * 60, // a reminder that arrives hours late only annoys
            urgency: "high", // a sleeping phone still shows it on time
            timeout: 8000,
          });
          result.sent++;
        } catch (err) {
          const status = (err as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) await db.pushSubscription.delete({ where: { id: sub.id } }).catch(() => {});
          else {
            // 400-403: this device was signed up with other keys; trying again won't help
            if (!status || status === 429 || status >= 500) result.failed++;
            console.warn("[push] send failed", status, (err as Error).message);
          }
        }
      })
    );
  } catch (err) {
    console.warn("[push] unexpected error", err);
  }
  return result;
}

/** Lets work finish after the answer went out. Without this the host may stop the server first, and the message is lost. */
export function inBackground(work: () => Promise<unknown>) {
  const safe = () => work().catch((err) => console.warn("[background]", err));
  try {
    after(safe);
  } catch {
    void safe(); // outside a request, e.g. in a script
  }
}

/** A message caused by something that just happened. Respects the user's choices; other people's messages also respect quiet hours. */
export function pushSoon(db: DbClient, userId: string, kind: NotifyKind, payload: PushPayload) {
  inBackground(async () => {
    const settings = await db.userSettings.findUnique({ where: { userId }, select: { notify: true, timezone: true } });
    const prefs = readPrefs(settings?.notify);
    if (!prefs[kind]) return;
    if (kind === "partner" && isQuiet(prefs, localMinutes(settings?.timezone ?? "UTC"))) return;
    await sendPushToUser(db, userId, payload, 720);
  });
}
