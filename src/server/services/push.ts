import * as webpush from "web-push";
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

/**
 * Sends a push to every device the user subscribed. Subscriptions the push
 * service reports as gone (404/410) are deleted. Never throws.
 */
export async function sendPushToUser(
  db: DbClient,
  userId: string,
  payload: PushPayload
): Promise<number> {
  if (!isPushConfigured()) return 0;
  try {
    const settings = await db.userSettings.findUnique({ where: { userId } });
    if (settings && !settings.pushNotify) return 0;

    const subs = await db.pushSubscription.findMany({ where: { userId } });
    let sent = 0;
    await Promise.all(
      subs.map(async (sub) => {
        try {
          await webpush.sendNotification(
            { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
            JSON.stringify(payload),
            { TTL: 60 * 60 }
          );
          sent++;
        } catch (err) {
          const status = (err as { statusCode?: number }).statusCode;
          if (status === 404 || status === 410) {
            await db.pushSubscription.delete({ where: { id: sub.id } }).catch(() => {});
          } else {
            console.warn("[push] send failed", status, (err as Error).message);
          }
        }
      })
    );
    return sent;
  } catch (err) {
    console.warn("[push] unexpected error", err);
    return 0;
  }
}
