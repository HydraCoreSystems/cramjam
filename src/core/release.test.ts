import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ANDROID_TERMS_URL, APPLE_TERMS_URL, termsUrl } from "./links";

const walk = (dir: string): string[] => readdirSync(dir).flatMap(n => { const p = join(dir, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const shipped = walk(new URL("..", import.meta.url).pathname).filter(f => /\.(ts|tsx|json)$/.test(f) && !/\.test\.tsx?$/.test(f) && !f.includes("/render/"));

describe("release hygiene in the shipped source", () => {
  it("never mentions the Metro dev server address, localhost or the IAP dev switch", () => {
    for (const f of shipped) {
      const t = readFileSync(f, "utf8");
      expect(t, f).not.toMatch(/8081|localhost|EXPO_IAP_DEV_MODE/);
    }
  });
  it("Android has no terms address until the desk publishes one, and never gets Apple's", () => {
    expect(ANDROID_TERMS_URL).toBeNull();
    expect(termsUrl("android")).toBeNull();
    expect(termsUrl("ios")).toBe(APPLE_TERMS_URL);
    expect(termsUrl("web")).toBeNull();
  });
  it("the only keep awake use is the screen flag on the focus timer", () => {
    const users = shipped.filter(f => /expo-keep-awake/.test(readFileSync(f, "utf8"))).map(f => f.split("/src/")[1]);
    expect(users).toEqual(["app/focus.tsx"]);
  });
});

describe("why WAKE_LOCK is blocked", () => {
  it("no shipped source registers for push, so the only library that wanted a wake lock is never used", () => {
    for (const f of shipped) expect(readFileSync(f, "utf8"), f).not.toMatch(/PushToken|registerForPush|getExpoPushToken|getDevicePushToken|FirebaseMessaging/);
  });
  it("reminders are local alarms and the app config blocks the wake lock permission", () => {
    const cfg = JSON.parse(readFileSync("app.json", "utf8")).expo.android.blockedPermissions as string[];
    expect(cfg).toContain("android.permission.WAKE_LOCK");
    expect(cfg).toContain("com.google.android.c2dm.permission.RECEIVE");
  });
});
