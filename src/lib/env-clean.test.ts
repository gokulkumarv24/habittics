import { describe, expect, it } from "vitest";
import { cleanEnv, vapidSubject } from "./env-clean";

describe("values pasted into a dashboard", () => {
  it("loses quotes, spaces and line breaks around the value", () => {
    for (const v of ['"abc-_1"', "'abc-_1'", " abc-_1 \n", '" abc-_1"', "\u201cabc-_1\u201d"]) expect(cleanEnv(v)).toBe("abc-_1");
    expect(cleanEnv(undefined)).toBe("");
  });
  it("always ends up with a contact the push services accept", () => {
    expect(vapidSubject("mailto:a@b.co", "")).toBe("mailto:a@b.co");
    expect(vapidSubject("a@b.co", "")).toBe("mailto:a@b.co");
    expect(vapidSubject("", "https://x.app")).toBe("https://x.app");
    expect(vapidSubject("nonsense", "http://localhost:3000")).toMatch(/^https:/);
  });
});
