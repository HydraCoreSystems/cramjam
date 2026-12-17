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

describe("FinaleIt landing wiring", () => {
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

describe("journaled spend recovery", () => {
  const seed = async (spend: object, userId: string | null | undefined, boosts: number) => {
    const a = harness();
    await a.store.init();
    const made = await a.store.runBuild(input("journaled"));
    if (made.status !== "ok") throw new Error("seed build failed");
    const build = made.build;
    const meta = await a.app.get<Record<string, unknown>>("cj.v1.meta", {});
    await a.app.set("cj.v1.meta", { ...meta, entitlement: { tier: "free", until: null, boosts, redeemed: [] } });
    const job = { requestId: "journal-request-1", id: build.id, fingerprint: "f", courseId: null, examDate: null, startedAt: a.deps.now?.() ?? Date.now(), spend, ...(userId === undefined ? {} : { userId }) };
    await a.app.set(pendingKey, { k1: job });
    return { a, build };
  };

  it("never clamps a later purchase down to an old Boost target", async () => {
    const { a } = await seed({ source: "boost", month: "2026-11", target: 9, before: 10 }, "apple-user-1", 12);
    const b = harness({ app: a.app, chain: a.chain });
    await b.store.init();
    await b.store.runBuild(input("another"));
    expect(b.store.getState().entitlement.boosts).toBe(12);
  });

  it("applies the journaled Boost target when the balance is still what it was", async () => {
    const { a } = await seed({ source: "boost", month: "2026-11", target: 9, before: 10 }, "apple-user-1", 10);
    const b = harness({ app: a.app, chain: a.chain });
    await b.store.init();
    await b.store.runBuild(input("another"));
    expect(b.store.getState().entitlement.boosts).toBe(9);
  });

  it("leaves another account's journaled spend alone", async () => {
    const { a } = await seed({ source: "boost", month: "2026-11", target: 9, before: 10 }, "someone-else", 10);
    const b = harness({ app: a.app, chain: a.chain });
    await b.store.init();
    await b.store.runBuild(input("another"));
    expect(b.store.getState().entitlement.boosts).toBe(10);
    expect(Object.values(await b.app.get<Record<string, unknown>>(pendingKey, {}))).toHaveLength(1);
  });

  it("sets aside a damaged pending entry at launch and keeps the good one", async () => {
    const { a } = await seed({ source: "boost", month: "2026-11", target: 9, before: 10 }, "apple-user-1", 10);
    const pend = await a.app.get<Record<string, unknown>>(pendingKey, {});
    await a.app.set(pendingKey, { ...pend, junk: { requestId: 5 } });
    const b = harness({ app: a.app, chain: a.chain });
    await b.store.init();
    expect(b.store.getState().repaired).toContain("pendingBuilds");
    expect(Object.keys(await b.app.get<Record<string, unknown>>(pendingKey, {}))).toEqual(["k1"]);
  });
});

describe("screen wiring for v14", () => {
  const read = (p: string) => readFileSync(new URL(p, import.meta.url), "utf8");
  it("the audio copy says FinaleIt attempts to delete, never that it is removed when processed", () => {
    const t = read("../app/build.tsx");
    expect(t).not.toMatch(/removed when that job is processed/);
    expect(t).toMatch(/FinaleIt attempts to delete it after processing/);
  });
  it("syllabus warnings read the snapshot the draft was made from, not the live box", () => {
    const t = read("../app/course.tsx");
    expect(t).toMatch(/draftWarnings\(draft, now, draftText\)/);
    expect(t).not.toMatch(/draftWarnings\(draft, now, text\)/);
  });
});

describe("stricter repair", () => {
  const job = { requestId: "journal-request-1", id: "b1", fingerprint: "f", courseId: null, examDate: null, startedAt: 1000 };
  it("checkPending rejects empty ids, absurd targets and a start time far in the future", async () => {
    const { checkPending } = await import("./repair");
    const now = 5000;
    const out = checkPending({
      ok: job, noId: { ...job, id: "" }, noFp: { ...job, fingerprint: "" },
      huge: { ...job, spend: { source: "boost", month: "2026-12", target: 1e12 } },
      badMonth: { ...job, spend: { source: "free", month: "Dec", target: 1 } },
      future: { ...job, startedAt: now + 10 * 24 * 3600 * 1000 },
    }, now);
    expect(Object.keys(out.value)).toEqual(["ok"]);
    expect(out.bad).toHaveLength(5);
  });
  it("a stored set is rebuilt from known fields: extras are dropped, a question with empty options or an answer not among them is set aside", async () => {
    const { checkBuild } = await import("./repair");
    const raw = {
      id: "s1", title: "t", summary: "s", hash: "h", fingerprint: "f", courseId: null, courseName: "", createdAt: 1, origin: "generated", junk: "top",
      cards: [{ id: "c1", front: "f", back: "b", topic: "t", extra: { evil: true } }],
      questions: [
        { id: "q1", topic: "t", prompt: "p", answer: "A", kind: "mcq", options: ["A", "B"], trash: 1 },
        { id: "q2", topic: "t", prompt: "p", answer: "Z", kind: "mcq", options: ["A", "B"] },
        { id: "q3", topic: "t", prompt: "p", answer: "A", options: [] },
      ],
      facts: [], likely: [],
    };
    const out = checkBuild(raw);
    expect(JSON.stringify(out.value)).not.toMatch(/evil|trash|junk/);
    expect(out.value?.questions.map(q => q.id)).toEqual(["q1"]);
    expect(out.bad).toHaveLength(2);
  });
});

describe("question pairs are rebuilt too", () => {
  it("extra fields inside a match pair are dropped", async () => {
    const { checkBuild } = await import("./repair");
    const out = checkBuild({ id: "s2", title: "t", summary: "s", cards: [], facts: [], likely: [],
      questions: [{ id: "m1", topic: "t", prompt: "p", answer: "a", kind: "match", pairs: [{ left: "a", right: "b", evil: { x: 1 }, n: 5 }] }] });
    expect(JSON.stringify(out.value?.questions[0].pairs)).toBe('[{"left":"a","right":"b"}]');
  });
});
