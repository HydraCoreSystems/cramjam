import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import app from "../../app.json";
import brand from "./brand.json";
import { BACKUP_FORMAT, readBackup } from "./backup";
import { FREE_BUILDS_PER_MONTH, FREE_COURSES, FREE_MOCKS_PER_MONTH } from "./counter";
import { COUNTER_KEY } from "./counterStore";
import { DECK_FORMAT, readDeck } from "./deck";
import { BOOST_BUILDS, BOOST_TEN, PLAN_ANNUAL, PLAN_MONTHLY, PRODUCT_SKUS } from "./entitlement";
import { PRIVACY_URL, SUPPORT_URL, termsUrl } from "./links";
import { allowanceView } from "./selectors";
import { harness, material } from "./testkit";

const walk = (d: string): string[] => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const sha = async (s: string) => createHash("sha256").update(s).digest("hex");
const sourceFiles = () => [...walk("src").filter(f => /\.(tsx?|json)$/.test(f) && !/\.test\.tsx?$/.test(f)), "app.json"].sort();

// Only exact preserved identifiers are exempt. A bare .cramjam extension is not one of them.
const allowedOldNameForms = [
  /com\.gatheringmoss\.cramjam(?:\.(?:monthly|annual|boost10))?(?![A-Za-z0-9_.-])/g,
  /https:\/\/gatheringmoss\.shop\/pages\/cramjam-(?:privacy-policy|support)(?![A-Za-z0-9_-])/g,
  /https:\/\/cramjam-server\.vercel\.app(?![A-Za-z0-9_.-])/g,
  /"slug":\s*"cramjam"/g,
  /"scheme":\s*"cramjam"/g,
  /cramjam-deck(?![A-Za-z0-9_.-])/g,
  /cramjam-focus(?![A-Za-z0-9_.-])/g,
  /finale-backup(?![A-Za-z0-9_.-])/g,
];
const oldNameInLine = (file: string, line: string): string | null => {
  let clean = line;
  for (const allowed of allowedOldNameForms) clean = clean.replace(allowed, "");
  if (file.endsWith("brand.json")) clean = clean.replace("Don't Cram It. Finale it.", "");
  clean = clean.replace(/finaleit/gi, "");
  return /finale|cramjam/i.test(clean) ? `${file}: ${line}` : null;
};

describe("the FinaleIt rename", () => {
  it("shows the new name and keeps every identifier the stores and old installs depend on", () => {
    expect(app.expo.name).toBe("FinaleIt");
    expect(brand.name).toBe("FinaleIt");
    expect(brand.storeTitle).toBe("FinaleIt by FlashLamp");
    expect(brand.subtitle).toBe("Don't Cram It. Finale it.");
    expect(brand.supportUrl).toBe("https://gatheringmoss.shop/pages/cramjam-support");
    expect(brand.privacyUrl).toBe("https://gatheringmoss.shop/pages/cramjam-privacy-policy");
    expect(app.expo.slug).toBe("cramjam");
    expect(app.expo.scheme).toBe("cramjam");
    expect(app.expo.android.package).toBe("com.gatheringmoss.cramjam");
    expect(app.expo.ios.bundleIdentifier).toBe("com.gatheringmoss.cramjam");
    expect(app.expo.ios.buildNumber).toBe("21");
    expect(app.expo.version).toBe("1.0.0");
    expect(app.expo.android.versionCode).toBe(16);
    expect([PLAN_MONTHLY, PLAN_ANNUAL, BOOST_TEN]).toEqual(["monthly", "annual", "boost10"].map(n => ["com", "gatheringmoss", "cramjam", n].join(".")));
    expect([...PRODUCT_SKUS].sort()).toEqual([PLAN_MONTHLY, PLAN_ANNUAL, BOOST_TEN].sort());
    expect([FREE_BUILDS_PER_MONTH, FREE_COURSES, FREE_MOCKS_PER_MONTH]).toEqual([5, 2, 2]);
    expect(BOOST_BUILDS).toBe(10);
    expect(PRIVACY_URL).toBe("https://gatheringmoss.shop/pages/cramjam-privacy-policy");
    expect(SUPPORT_URL).toBe("https://gatheringmoss.shop/pages/cramjam-support");
    expect(termsUrl("android")).toBeNull();
    expect(DECK_FORMAT).toBe("cramjam-deck");
    expect(BACKUP_FORMAT).toBe("finale-backup");
    expect(COUNTER_KEY).toBe("cj.counter.v1");
  });

  it("shows FinaleIt and FinaleIt Pro and leaves no old app name in anything a student can read", () => {
    const text = sourceFiles().map(f => readFileSync(f, "utf8")).join("\n");
    expect(text).toContain("FinaleIt");
    expect(text).toContain("FinaleIt Pro");
    for (const f of sourceFiles()) {
      const lines = readFileSync(f, "utf8").split("\n").filter(l => !/^\s*(\/\/|\*|\/\*)/.test(l));
      for (const line of lines) expect(oldNameInLine(f, line) ?? "").toBe("");
    }
  });

  it("keeps the visible name gate strict for extensions and only exempts exact preserved identifiers", () => {
    expect(oldNameInLine("src/services/share.ts", 'const file = new File(Paths.cache, `${safeName(title)}.cramjam`);')).not.toBeNull();
    expect(oldNameInLine("src/services/share.ts", 'const file = new File(Paths.cache, `${safeName(title)}.finaleit`);')).toBeNull();
    expect(oldNameInLine("src/services/share.ts", 'dialogTitle: "Share this Finale deck"')).not.toBeNull();
    expect(oldNameInLine("src/core/entitlement.ts", 'const extra = "com.gatheringmoss.cramjam.extra";')).not.toBeNull();
    expect(oldNameInLine("src/core/entitlement.ts", `const id = "${PLAN_MONTHLY}";`)).toBeNull();
    expect(oldNameInLine("src/core/links.ts", 'const url = "https://gatheringmoss.shop/pages/cramjam-support";')).toBeNull();
    expect(oldNameInLine("src/core/deck.ts", 'const format = "cramjam-deck";')).toBeNull();
    expect(oldNameInLine("src/core/backup.ts", 'const format = "finale-backup";')).toBeNull();
  });

  it("keeps every store price out of typed source", () => {
    for (const f of sourceFiles()) {
      expect(readFileSync(f, "utf8"), f).not.toMatch(/BEST VALUE|(?:US\$|[$£€])\s*\d+[.,]\d{2}|(?:^|[^0-9.])(?:4[.,]99|29[.,]99|1[.,]99)(?:[^0-9]|$)/i);
    }
  });

  it("opens old .cramjam named and new .finaleit named deck content through readDeck with the same stored format", async () => {
    const h = harness();
    await h.store.init();
    const made = await h.store.runBuild({ text: material("deck file name seam"), courseId: null });
    if (made.status !== "ok") throw new Error("build failed");
    const json = await h.store.exportDeckFile(made.build.id);
    expect(json).toBeTruthy();
    const namedFiles = new Map<string, string>([
      ["BIO-201.cramjam", json!],
      ["BIO-201.finaleit", json!],
    ]);
    const oldNamed = await readDeck(namedFiles.get("BIO-201.cramjam")!, sha);
    const newNamed = await readDeck(namedFiles.get("BIO-201.finaleit")!, sha);
    expect(oldNamed.format).toBe("cramjam-deck");
    expect(newNamed.format).toBe("cramjam-deck");
    expect(oldNamed.format).toBe(DECK_FORMAT);
    expect(newNamed.format).toBe(DECK_FORMAT);
    expect(oldNamed).toEqual(newNamed);
    expect(oldNamed.payload.cards).toHaveLength(made.build.cards.length);
    expect(oldNamed.payload.questions).toHaveLength(made.build.questions.length);
  });

  it("keeps the legacy cramjam-deck and finale-backup formats working", async () => {
    const deckPayload = { title: "Old deck", summary: "Summary", cards: [], questions: [], facts: [], likely: [] };
    const oldDeck = JSON.stringify({ format: "cramjam-deck", version: 1, exportedAt: 1730000000000, checksum: await sha(JSON.stringify(deckPayload)), payload: deckPayload });
    const deck = await readDeck(oldDeck, sha);
    expect(deck.format).toBe("cramjam-deck");
    expect(deck.payload.title).toBe("Old deck");
    await expect(readDeck("not json", sha)).rejects.toThrow(/not a FinaleIt deck/);

    const oldBackupPayload = {
      courses: [], builds: [], sources: {}, srs: {}, answers: [], mistakes: [], mock: { reports: [] },
      settings: { warmupEnabled: true, warmupHour: 18, dailyMinutes: 60, tourSeen: true }, activity: {}, sessions: [],
    };
    const oldBackup = JSON.stringify({ format: "finale-backup", version: 1, exportedAt: 1730000000000, checksum: await sha(JSON.stringify(oldBackupPayload)), payload: oldBackupPayload });
    const restored = await readBackup(oldBackup, sha);
    expect(restored.courses).toEqual([]);
    expect(restored.settings.dailyMinutes).toBe(60);
    await expect(readBackup("not json", sha)).rejects.toThrow(/not a FinaleIt backup/);
  });

  it("loads stored courses, study sets, and allowance counts across a relaunch on the old keys", async () => {
    const h = harness();
    const month = "2026-11";
    const seeded = { month, builds: 2, courses: 1, mocks: 1 };
    h.chain.data.set("cj.counter.v1", JSON.stringify(seeded));
    h.app.data.set("cj.counter.v1", JSON.stringify(seeded));
    await h.store.init();
    expect(h.store.getState().counter).toEqual(seeded);

    const course = await h.store.confirmCourse({ courseName: "BIO 201", confirmed: true, items: [] });
    if (!course.ok) throw new Error("course did not save");
    const built = await h.store.runBuild({ text: material("old install"), courseId: course.course.id });
    if (built.status !== "ok") throw new Error("build did not save");
    await h.store.flush();

    expect(await h.app.get("cj.v1.courses", [])).toContainEqual(expect.objectContaining({ id: course.course.id, name: "BIO 201" }));
    expect(await h.app.get<string[]>("cj.v1.builds", [])).toContain(built.build.id);
    expect(await h.app.get<unknown>(`cj.v1.build.${built.build.id}`, null)).toMatchObject({ id: built.build.id });
    expect(allowanceView(h.store.getState(), h.clock.now).text).toContain("2 of 5 free Study Builds");

    const again = harness({ app: h.app, chain: h.chain, clock: h.clock });
    await again.store.init();
    const state = again.store.getState();
    expect(state.courses.find(c => c.id === course.course.id)?.name).toBe("BIO 201");
    expect(state.builds[built.build.id]?.id).toBe(built.build.id);
    expect(state.counter).toEqual({ month, builds: 3, courses: 2, mocks: 1 });
    expect(allowanceView(state, again.clock.now).text).toContain("2 of 5 free Study Builds");
  });

  it("keeps the cramjam scheme and its existing paywall route", () => {
    expect(app.expo.scheme).toBe("cramjam");
    expect(existsSync("src/app/paywall.tsx")).toBe(true);
    expect(existsSync("src/app/index.tsx")).toBe(true);
  });
});
