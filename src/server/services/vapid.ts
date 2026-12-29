import { createECDH } from "crypto";
import { cleanEnv, vapidSubject } from "@/lib/env-clean";

export interface VapidKeys {
  publicKey: string;
  privateKey: string;
  subject: string;
}
type Env = Record<string, string | undefined>;

const urlSafe = (v: string) => v.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
/** A private key is 32 bytes: 43 characters. Found even with the name or other text pasted around it. */
const privateIn = (v: string) => urlSafe(v).match(/(?<![\w-])[\w-]{43}(?![\w-])/)?.[0];

/**
 * The push keys, or a plain sentence about what is wrong with them (never the
 * value itself). The public key is worked out from the private one, so the two
 * always belong together.
 */
export function readVapid(env: Env): { keys: VapidKeys } | { problem: string } {
  const raw = cleanEnv(env.VAPID_PRIVATE_KEY), other = cleanEnv(env.NEXT_PUBLIC_VAPID_PUBLIC_KEY);
  const privateKey = privateIn(raw) ?? privateIn(other); // the second: both boxes swapped
  if (!privateKey) return { problem: raw ? `VAPID_PRIVATE_KEY has ${raw.length} characters, it should have 43` : "VAPID_PRIVATE_KEY is missing" };
  try {
    const pair = createECDH("prime256v1");
    pair.setPrivateKey(Buffer.from(privateKey, "base64url"));
    return { keys: { privateKey, publicKey: pair.getPublicKey().toString("base64url"), subject: vapidSubject(cleanEnv(env.VAPID_SUBJECT), cleanEnv(env.NEXT_PUBLIC_APP_URL)) } };
  } catch {
    return { problem: "VAPID_PRIVATE_KEY is not a valid key" };
  }
}
