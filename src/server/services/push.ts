import * as webpush from "web-push";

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

let configured: boolean | null = null;

export function isPushConfigured(): boolean {
  if (configured !== null) return configured;
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  if (!publicKey || !privateKey) {
    configured = false;
    return false;
  }
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT || "mailto:admin@habitflow.app",
    publicKey,
    privateKey
  );
  configured = true;
  return true;
}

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
