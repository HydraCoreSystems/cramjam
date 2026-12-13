import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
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
  it("writes no price of its own: every price comes from the store", () => {
    for (const f of shipped) {
      const code = readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
      // A price has a currency symbol (or code) and cents, as a store display price does. "$1" is a regex capture.
      expect(code, f).not.toMatch(/[$\u20ac\u00a3]\s?\d[\d.,]*[.,]\d{2}/);
      expect(code, f).not.toMatch(/\b(USD|EUR|GBP)\b\s?\d[\d.,]*[.,]\d{2}/);
    }
  });
  it("the only keep awake use is the screen flag on the focus timer", () => {
    const users = shipped.filter(f => /expo-keep-awake/.test(readFileSync(f, "utf8"))).map(f => f.split("/src/")[1]);
    expect(users).toEqual(["app/focus.tsx"]);
  });
});

describe("app icon and splash are configured for the dark app", () => {
  const expo = () => JSON.parse(readFileSync("app.json", "utf8")).expo;
  it("Android gets an adaptive icon with the art in the safe zone and the navy background", () => {
    expect(expo().android.adaptiveIcon).toMatchObject({
      foregroundImage: "./assets/adaptive-icon.png",
      backgroundColor: "#111750",
    });
    expect(existsSync("assets/adaptive-icon.png")).toBe(true);
  });
  it("the splash plugin uses the dark background and the icon art, and the package is declared", () => {
    const plugins = expo().plugins as unknown[];
    const splash = plugins.find(p => Array.isArray(p) && p[0] === "expo-splash-screen") as [string, Record<string, unknown>] | undefined;
    expect(splash?.[1]).toMatchObject({
      backgroundColor: "#171021",
      image: "./assets/adaptive-icon.png",
      imageWidth: 200,
      resizeMode: "contain",
    });
    const pkg = JSON.parse(readFileSync("package.json", "utf8"));
    expect(pkg.dependencies["expo-splash-screen"]).toMatch(/^~?58\./);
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
