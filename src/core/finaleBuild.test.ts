import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ApiError, type BuildRequest } from "./api";
import { FREE_BUILDS_PER_MONTH, FREE_COURSES, FREE_MOCKS_PER_MONTH } from "./counter";
import { COUNTER_KEY } from "./counterStore";
import { checkMock } from "./repair";
import { harness, material, goodBuild, MemKV } from "./testkit";

const pendingKey = "cj.v1.pendingBuilds";
const input = (name: string) => ({ text: material(name), courseId: null });

describe("durable Study Build requests", () => {
  it("reuses a 409 request after relaunch and preserves it across an unrelated success", async () => {
    const calls: BuildRequest[] = [];
    const build = async (req: BuildRequest) => {
      calls.push(req);
      if (calls.length === 1) throw new ApiError("rejected", "Another build is still running.", 409);
      return goodBuild(req);
    };
    const a = harness({ api: { build } });
    await a.store.init();
    const first = await a.store.runBuild(input("first"));
    expect(first).toMatchObject({ status: "error", message: expect.stringContaining("can't tell whether") });
    expect(await a.store.runBuild(input("different"))).toMatchObject({ status: "ok" });
    expect(calls[1].requestId).not.toBe(calls[0].requestId);
    expect(Object.values(await a.app.get(pendingKey, {}))).toHaveLength(1);
    const b = harness({ app: a.app, chain: a.chain, api: { build } });
    await b.store.init();
    expect(await b.store.runBuild(input("first"))).toMatchObject({ status: "ok" });
    expect(calls[2].requestId).toBe(calls[0].requestId);
    expect(await b.app.get(pendingKey, null)).toEqual({});
  });

  it("refuses the API call when the pending write silently fails", async () => {
    const h = harness();
    await h.store.init();
    const set = h.app.set.bind(h.app);
    h.app.set = async (key, value) => { if (key !== pendingKey) await set(key, value); };
    expect(await h.store.runBuild(input("lost pending write"))).toMatchObject({ status: "error" });
    expect(h.buildCalls).toHaveLength(0);
  });

  it("does not spend for a cache receipt or accept a missing receipt from an older server", async () => {
    let attempts = 0;
    const h = harness({ api: { build: async req => {
      const { receipt, ...payload } = goodBuild(req);
      if (++attempts === 1) return payload;
      return { ...payload, receipt: { ...receipt, source: null, counted: false, replayed: true } };
    } } });
    await h.store.init();
    expect(await h.store.runBuild(input("old server"))).toMatchObject({ status: "error" });
    expect(Object.values(await h.app.get(pendingKey, {}))).toHaveLength(1);
    expect(await h.store.runBuild(input("old server"))).toMatchObject({ status: "cached" });
    expect(h.store.getState().counter.builds).toBe(0);
  });

  it("rejects full read-back corruption and retries the same request", async () => {
    const h = harness();
    await h.store.init();
    const set = h.app.set.bind(h.app);
    h.app.set = async (key, value) => {
      await set(key, key.startsWith("cj.v1.build.") ? { ...(value as object), facts: [] } : value);
    };
    expect(await h.store.runBuild(input("corrupt facts"))).toMatchObject({ status: "error" });
    expect(h.store.getState().counter.builds).toBe(0);
    h.app.set = set;
    expect(await h.store.runBuild(input("corrupt facts"))).toMatchObject({ status: "ok" });
    expect(h.buildCalls[1].requestId).toBe(h.buildCalls[0].requestId);
  });

  it("recovers a counter write interrupted after the verified set save", async () => {
    const h = harness();
    await h.store.init();
    h.deps.appString.set = async () => {};
    h.deps.keychain.set = async () => {};
    expect(await h.store.runBuild(input("interrupted counter"))).toMatchObject({ status: "error" });
    expect(JSON.parse(h.app.data.get(COUNTER_KEY)!).builds).toBe(0);
    const b = harness({ app: h.app, chain: h.chain });
    await b.store.init();
    expect(await b.store.runBuild(input("interrupted counter"))).toMatchObject({ status: "ok", spent: "free" });
    expect(b.buildCalls).toHaveLength(0);
    expect(b.store.getState().counter.builds).toBe(1);
  });

  it("keeps unknown index ids when a readable build is deleted", async () => {
    const app = new MemKV();
    await app.set("cj.v1.builds", ["unreadable"]);
    await app.set("cj.v1.build.unreadable", "bad");
    const h = harness({ app });
    await h.store.init();
    const saved = await h.store.runBuild(input("then delete"));
    if (saved.status !== "ok") throw new Error("build did not save");
    h.store.deleteBuild(saved.build.id);
    await h.store.flush();
    expect(await app.get("cj.v1.builds", [])).toEqual(["unreadable"]);
  });
});

describe("Finale landing wiring", () => {
  it("wires both backup variants to the share sheet", () => {
    const settings = readFileSync(new URL("../app/settings.tsx", import.meta.url), "utf8");
    expect(settings).toContain("exportBackupFile(false).then(shareBackupFile)");
    expect(settings).toContain("exportBackupFile(true).then(shareBackupFile)");
  });

  it("preserves the free 5/2/2 scope and uses no hard-coded price or BEST VALUE copy", () => {
    expect([FREE_BUILDS_PER_MONTH, FREE_COURSES, FREE_MOCKS_PER_MONTH]).toEqual([5, 2, 2]);
    for (const folder of ["../app/", "../components/"]) {
      const root = new URL(folder, import.meta.url);
      for (const name of readdirSync(root, { recursive: true, encoding: "utf8" }).filter(name => name.endsWith(".tsx"))) {
        expect(readFileSync(new URL(name, root), "utf8"), name).not.toMatch(/BEST VALUE|(?:US\$|[\$£€])\s*\d+(?:[.,]\d+)?/i);
      }
    }
  });

  it("passes 30,000 syllabus characters unchanged and reports truncation beyond the cap", async () => {
    const lengths: number[] = [];
    const h = harness({ api: { syllabus: async text => { lengths.push(text.length); return { items: [] }; } } });
    await h.store.init();
    for (const length of [29_999, 30_000, 30_001]) {
      expect(await h.store.parseSyllabusText("A".repeat(length))).toMatchObject({
        ok: true, truncated: length > 30_000, buildsSpent: 0,
      });
    }
    expect(lengths).toEqual([29_999, 30_000, 30_000]);
  });

  it("corrects a future Pro month using the authoritative server month and count", async () => {
    const until = new Date(2027, 2, 1).getTime();
    const app = new MemKV();
    await app.set("cj.v1.meta", { entitlement: { until, boosts: 0, credited: [] }, proUsage: { month: "2026-12", used: 49 } });
    const h = harness({ app, api: { getEntitlement: async () => ({
      tier: "pro", until, boostLeft: 0, month: "2026-11", proBuildsThisMonth: 6,
    }) } });
    await h.store.init();
    expect(h.store.proUsed()).toBe(49);
    await h.store.verifyActiveSubscriptions([], "ios");
    expect(h.store.getState().proUsage).toEqual({ month: "2026-11", used: 6 });
  });

  it("quarantines junk and foreign mock results", () => {
    const result = { questionId: "foreign", correct: true, confidence: "sure", response: "yes" };
    const checked = checkMock({ active: {
      id: "mock", courseId: null, questionIds: ["owned"], startedAt: 1, limitSec: 60,
      difficulty: "mixed", results: { owned: null, foreign: result },
    }, reports: [] });
    expect(checked.value.active?.results).toEqual({});
    expect(checked.bad).toHaveLength(2);
  });
});
