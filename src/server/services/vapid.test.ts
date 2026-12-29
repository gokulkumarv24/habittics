import { describe, expect, it } from "vitest";
import * as webpush from "web-push";
import { readVapid } from "./vapid";

const pair = webpush.generateVAPIDKeys();
const good = { VAPID_PRIVATE_KEY: pair.privateKey, NEXT_PUBLIC_VAPID_PUBLIC_KEY: pair.publicKey, VAPID_SUBJECT: "mailto:a@b.co" };
const keysOf = (env: Record<string, string | undefined>) => {
  const r = readVapid(env);
  return "keys" in r ? r.keys : r.problem;
};

describe("push keys", () => {
  it("accepts them as generated, and whatever a paste adds", () => {
    const want = { privateKey: pair.privateKey, publicKey: pair.publicKey, subject: "mailto:a@b.co" };
    expect(keysOf(good)).toEqual(want);
    expect(keysOf({ ...good, VAPID_PRIVATE_KEY: `"${pair.privateKey}" ` })).toEqual(want);
    expect(keysOf({ ...good, VAPID_PRIVATE_KEY: `VAPID_PRIVATE_KEY="${pair.privateKey}"` })).toEqual(want);
    expect(keysOf({ ...good, NEXT_PUBLIC_VAPID_PUBLIC_KEY: undefined })).toEqual(want);
    expect(keysOf({ ...good, VAPID_PRIVATE_KEY: pair.publicKey, NEXT_PUBLIC_VAPID_PUBLIC_KEY: pair.privateKey })).toEqual(want);
  });
  it("names the problem without showing the value", () => {
    expect(keysOf({})).toBe("VAPID_PRIVATE_KEY is missing");
    expect(keysOf({ VAPID_PRIVATE_KEY: "abc" })).toBe("VAPID_PRIVATE_KEY has 3 characters, it should have 43");
  });
});
