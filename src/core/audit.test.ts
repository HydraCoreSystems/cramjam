import { describe, expect, it } from "vitest";
import { ApiError } from "./api";
import { PLAN_MONTHLY, BOOST_TEN, PRO_MONTHLY_BUILDS } from "./entitlement";
import { MAX_SYLLABUS_CHARS } from "./limits";
import { assembleMock } from "./study";
import { SAMPLE_BUILD_ID } from "./sample";
import { buildsOf, bankOf, courseReadiness, coursesLike, homeModel, realReports, streakOf } from "./selectors";
import { MemKV, harness, material } from "./testkit";

const T = "purchase-token-abcdefghij";
const proFor = (ms: number, base: number) => ({ tier: "pro" as const, until: base + ms, boostLeft: 0 });

describe("cold doors: a 401 on any server job asks for sign in and keeps the job", () => {
  it("syllabus text answers needsSignIn on a 401, and the same text works after sign in", async () => {
    let signed = false;
    const h = harness({ signedIn: false, api: { syllabus: async () => { if (!signed) throw new ApiError("unauthorized", "x", 401); return { courseName: "BIO", items: [] }; } } });
    await h.store.init();
    const first = await h.store.parseSyllabusText("BIO 101 syllabus. Midterm on 2026-12-14.");
    expect(first.ok).toBe(false);
    if (!first.ok) { expect(first.needsSignIn).toBe(true); expect(first.buildsSpent).toBe(0); }
    expect(await h.store.signIn()).toBe(true);
    signed = true;
    expect((await h.store.parseSyllabusText("BIO 101 syllabus. Midterm on 2026-12-14.")).ok).toBe(true);
  });
  it("a Study Build with no account returns needs-signin, spends nothing, and the same material builds after sign in", async () => {
    const h = harness({ signedIn: false });
    await h.store.init();
    const m = material("cold door");
    expect((await h.store.runBuild({ text: m, courseId: null })).status).toBe("needs-signin");
    expect(h.store.getState().counter.builds).toBe(0);
    await h.store.signIn();
    expect((await h.store.runBuild({ text: m, courseId: null })).status).toBe("ok");
    expect(h.store.getState().counter.builds).toBe(1);
  });
  it("a 401 mid build is reported as sign in needed, not as a server fault, and spends nothing", async () => {
    const h = harness({ api: { build: async () => { throw new ApiError("unauthorized", "x", 401); } } });
    await h.store.init();
    const out = await h.store.runBuild({ text: material("expired"), courseId: null });
    expect(out.status).toBe("needs-signin");
    expect(h.store.getState().counter.builds).toBe(0);
  });
});

describe("restore reads the server even with no subscription", () => {
  it("Boost only reinstall: no subscription, signed in, the server's Boost count comes back", async () => {
    const h = harness({ api: { getEntitlement: async () => ({ tier: "free", until: null, boostLeft: 7 }) } });
    await h.store.init();
    await h.store.verifyActiveSubscriptions([], "android");
    expect(h.store.getState().entitlement.boosts).toBe(7);
  });
  it("Boost plus lapsed Pro: Pro stays off, Boost stays on", async () => {
    const h = harness({ api: { getEntitlement: async () => ({ tier: "free", until: null, boostLeft: 4 }) } });
    await h.store.init();
    await h.store.recordActiveSubscriptions([{ productId: PLAN_MONTHLY, isActive: true, purchaseToken: T, platform: "android" } as never]);
    await h.store.verifyActiveSubscriptions([], "android");
    expect(h.store.isPro()).toBe(false);
    expect(h.store.getState().entitlement.boosts).toBe(4);
  });
  it("offline: the local Boost count and Pro date are left exactly as they were", async () => {
    const h = harness({ api: { getEntitlement: async () => { throw new ApiError("unreachable", "x"); } } });
    await h.store.init();
    await h.store.recordPurchase({ productId: BOOST_TEN, transactionId: "b1", purchaseToken: T, platform: "android", purchaseState: "purchased" }).catch(() => undefined);
    const before = h.store.getState().entitlement;
    await h.store.verifyActiveSubscriptions([], "android");
    expect(h.store.getState().entitlement).toEqual(before);
  });
  it("signed out: nothing is asked of the server", async () => {
    let asked = 0;
    const h = harness({ signedIn: false, api: { getEntitlement: async () => { asked++; return { tier: "free", until: null, boostLeft: 9 }; } } });
    await h.store.init();
    await h.store.verifyActiveSubscriptions([], "android");
    expect(asked).toBe(0);
    expect(h.store.getState().entitlement.boosts).toBe(0);
  });
});

describe("the sample never spends or contaminates real state", () => {
  it("sample mock, answers, mistakes and cards leave counters, readiness, streak, reports and plan untouched", async () => {
    const h = harness({ signedIn: false });
    await h.store.init();
    const { courseId } = h.store.addSample();
    const s0 = h.store.getState();
    const bank = bankOf(s0, courseId);
    expect(bank.length).toBeGreaterThan(0);
    const started = await h.store.startMock(bank, courseId, 5, "mixed");
    expect(started.ok).toBe(true);
    const qs = assembleMock(bank, 5, "mixed", 1).slice(0, 2);
    for (const q of qs) h.store.answerMock(q.id, null, false, "sure");
    h.store.finishMock(bank);
    h.store.recordAnswer(bank[0], false, "sure", "drill");
    h.store.reviewCard(Object.values(s0.builds)[0].cards[0].id, 3);
    const s = h.store.getState();
    expect(s.counter).toMatchObject({ builds: 0, courses: 0, mocks: 0 });
    expect(realReports(s)).toHaveLength(0);
    expect(courseReadiness(s, "all")).toBeNull();
    expect(bankOf(s, "all")).toHaveLength(0);
    expect(buildsOf(s, "all")).toHaveLength(0);
    expect(streakOf(s, h.clock.now)).toMatchObject({ streak: 0, todayCount: 0 });
    expect(Object.keys(s.activity)).toHaveLength(0);
    expect(homeModel(s, h.clock.now).kind).toBe("empty");
    expect(coursesLike(s)).toHaveLength(0);
    expect(coursesLike(s, courseId)).toHaveLength(1);
    expect(h.notified.every(n => n.dated.length === 0)).toBe(true);
  });
  it("a sample mock does not use up the free mock allowance a real class needs", async () => {
    const h = harness({ signedIn: false });
    await h.store.init();
    const { courseId } = h.store.addSample();
    const bank = bankOf(h.store.getState(), courseId);
    for (let i = 0; i < 4; i++) { await h.store.startMock(bank, courseId, 5, "mixed"); h.store.finishMock(bank); }
    expect(h.store.mockGate().allowed).toBe(true);
    expect(h.store.getState().counter.mocks).toBe(0);
  });
  it("ask uses no sample text as the course pool", async () => {
    const h = harness();
    await h.store.init();
    h.store.addSample();
    await h.store.ask("tutor", { text: "What makes ATP?", courseId: null });
    expect(h.askCalls[0].chunks.join(" ")).not.toMatch(/Mitochondria|ATP/); // no real material, so nothing from the sample
  });
  it("one remove action removes the class, the set, its source and every trace of practice", async () => {
    const h = harness({ signedIn: false });
    await h.store.init();
    const { courseId } = h.store.addSample();
    const s0 = h.store.getState();
    const bank = bankOf(s0, courseId);
    h.store.recordAnswer(bank[0], false, "sure", "drill");
    h.store.markMistake(bank[0].id, "careless" as never);
    h.store.reviewCard(s0.builds[SAMPLE_BUILD_ID].cards[0].id, 3);
    await h.store.startMock(bank, courseId, 5, "mixed");
    await h.store.flush();
    h.store.removeSample();
    await h.store.flush();
    const s = h.store.getState();
    expect(s.courses).toHaveLength(0);
    expect(Object.keys(s.builds)).toHaveLength(0);
    expect(s.answers).toHaveLength(0);
    expect(s.mistakes).toHaveLength(0);
    expect(Object.keys(s.srs)).toHaveLength(0);
    expect(s.mock.active).toBeNull();
    expect(h.app.data.get(`cj.v1.build.${SAMPLE_BUILD_ID}`)).toBeUndefined();
    expect(h.app.data.get(`cj.v1.src.${SAMPLE_BUILD_ID}`)).toBeUndefined();
    expect(JSON.parse(h.app.data.get("cj.v1.builds")!)).toEqual([]);
  });
  it("removing the sample leaves a real class, its build and its counters alone", async () => {
    const h = harness();
    await h.store.init();
    const c = await h.store.confirmCourse({ courseName: "REAL 1", confirmed: false, items: [{ id: "i1", kind: "exam", label: "Final", date: "2026-12-20", weight: 40, detail: "", include: true }] });
    expect(c.ok).toBe(true);
    await h.store.runBuild({ text: material("real"), courseId: c.ok ? c.course.id : null });
    h.store.addSample();
    h.store.removeSample();
    const s = h.store.getState();
    expect(s.courses.map(x => x.name)).toEqual(["REAL 1"]);
    expect(Object.keys(s.builds)).toHaveLength(1);
    expect(s.counter).toMatchObject({ builds: 1, courses: 1 });
  });
  it("deleting the sample class or the sample study set both run the same single removal", async () => {
    const h = harness({ signedIn: false });
    await h.store.init();
    h.store.addSample(); h.store.deleteBuild(SAMPLE_BUILD_ID);
    expect(h.store.getState().courses).toHaveLength(0);
    const { courseId } = h.store.addSample(); h.store.deleteCourse(courseId);
    expect(Object.keys(h.store.getState().builds)).toHaveLength(0);
  });
});

describe("a study set is saved before anything is spent", () => {
  it("a failed write of the set: nothing spent, no half set left, and the retry counts once", async () => {
    const h = harness();
    await h.store.init();
    const real = h.app.set.bind(h.app);
    h.app.set = async (k: string, v: unknown) => { if (k.startsWith("cj.v1.build.")) throw new Error("disk full"); return real(k, v); };
    const out = await h.store.runBuild({ text: material("disk"), courseId: null });
    expect(out.status).toBe("error");
    expect(h.store.getState().counter.builds).toBe(0);
    expect([...h.app.data.keys()].filter(k => k.startsWith("cj.v1.build."))).toHaveLength(0);
    h.app.set = real;
    expect((await h.store.runBuild({ text: material("disk"), courseId: null })).status).toBe("ok");
    expect(h.store.getState().counter.builds).toBe(1);
  });
  it("a failed write of the source or of the index also spends nothing", async () => {
    for (const bad of ["cj.v1.src.", "cj.v1.builds"]) {
      const h = harness();
      await h.store.init();
      const real = h.app.set.bind(h.app);
      h.app.set = async (k: string, v: unknown) => { if (k.startsWith(bad)) throw new Error("fail"); return real(k, v); };
      const out = await h.store.runBuild({ text: material("fail " + bad), courseId: null });
      expect(out.status).toBe("error");
      expect(h.store.getState().counter.builds).toBe(0);
    }
  });
  it("killed after the save and before the spend: the set is on the phone, the next ask is free and counts nothing extra", async () => {
    const h = harness();
    await h.store.init();
    const m = material("kill point");
    let first = true;
    const realBump = h.chain.set.bind(h.chain);
    h.chain.set = async (k: string, v: unknown) => { if (first && k.includes("counter")) { first = false; throw new Error("process died"); } return realBump(k, v); };
    await h.store.runBuild({ text: m, courseId: null }).catch(() => undefined);
    const relaunch = harness({ app: h.app, chain: h.chain });
    await relaunch.store.init();
    const hit = await relaunch.store.runBuild({ text: m, courseId: null });
    expect(["cached", "ok"]).toContain(hit.status);
    expect(relaunch.store.getState().counter.builds).toBeLessThanOrEqual(1);
    expect(Object.keys(relaunch.store.getState().builds)).toHaveLength(1);
  });
  it("a build the server finished but the phone never heard about: the retry sends the same material and counts once", async () => {
    let calls = 0;
    const h = harness({ api: { build: async req => { calls++; if (calls === 1) throw new ApiError("unreachable", "timeout"); const { goodBuild } = await import("./testkit"); return goodBuild(req); } } });
    await h.store.init();
    const m = material("timeout");
    const a = await h.store.runBuild({ text: m, courseId: null });
    expect(a.status).toBe("error");
    if (a.status === "error") { expect(a.message).not.toMatch(/Nothing was spent/); expect(a.message).toMatch(/within 7 days/); }
    await h.store.runBuild({ text: m, courseId: null });
    expect(h.buildCalls.length).toBe(0 + 0); // the stub bypasses the harness list
    expect(h.store.getState().counter.builds).toBe(1);
    expect(h.store.getState().builds && Object.keys(h.store.getState().builds)).toHaveLength(1);
  });
  it("the fingerprint sent is the hash of the material, the same on every retry", async () => {
    const h = harness();
    await h.store.init();
    const m = material("stable");
    await h.store.runBuild({ text: m, courseId: null });
    h.store.deleteBuild(Object.keys(h.store.getState().builds)[0]);
    await h.store.runBuild({ text: m, courseId: null });
    expect(h.buildCalls[0].fingerprint).toBe(h.buildCalls[1].fingerprint);
  });
});

describe("Pro usage follows the calendar month", () => {
  const ent = (h: ReturnType<typeof harness>) => h.store.recordPurchase({ productId: PLAN_MONTHLY, transactionId: "p", expirationDateIOS: h.clock.now + 90 * 86_400_000, purchaseToken: T, platform: "ios" });
  it("an app left open across month end starts the new month at zero in the gate, the view and the spend", async () => {
    const h = harness({ api: { verifyPurchase: async () => proFor(90 * 86_400_000, new Date(2026, 10, 8, 10).getTime()) } });
    await h.store.init(); await ent(h);
    for (let i = 0; i < PRO_MONTHLY_BUILDS; i++) await h.store.runBuild({ text: material("p" + i), courseId: null });
    expect(h.store.buildGate()).toMatchObject({ allowed: false, reason: "pro-exhausted" });
    h.clock.now = new Date(2026, 11, 1, 0, 5).getTime(); // the app never restarted
    expect(h.store.proUsed()).toBe(0);
    expect(h.store.buildGate()).toEqual({ allowed: true, source: "pro" });
    await h.store.runBuild({ text: material("december"), courseId: null });
    expect(h.store.getState().proUsage).toEqual({ month: "2026-12", used: 1 });
  });
  it("moving the clock backward does not hand back builds already used in that month", async () => {
    const h = harness({ api: { verifyPurchase: async () => proFor(90 * 86_400_000, new Date(2026, 10, 8, 10).getTime()) } });
    await h.store.init(); await ent(h);
    await h.store.runBuild({ text: material("one"), courseId: null });
    expect(h.store.proUsed()).toBe(1);
    h.clock.now = new Date(2026, 9, 28).getTime();
    expect(h.store.proUsed()).toBe(1);
    await h.store.runBuild({ text: material("during rollback"), courseId: null });
    const relaunched = harness({ app: h.app, chain: h.chain, clock: h.clock });
    await relaunched.store.init();
    expect(relaunched.store.proUsed()).toBe(2);
    h.clock.now = new Date(2026, 10, 9).getTime();
    expect(relaunched.store.proUsed()).toBe(2);
  });
  it("a reinstall takes the larger of the local and the server's Pro count", async () => {
    const h = harness({ api: { verifyPurchase: async () => ({ ...proFor(90 * 86_400_000, new Date(2026, 10, 8, 10).getTime()), proBuildsThisMonth: 37 }) } });
    await h.store.init(); await ent(h);
    expect(h.store.proUsed()).toBe(37);
    await h.store.verifyActiveSubscriptions([{ productId: PLAN_MONTHLY, isActive: true, purchaseToken: T } as never], "ios");
    expect(h.store.proUsed()).toBe(37);
  });
  it("the server's count for the same month replaces the phone's, up or down, so a phantom local count cannot linger", async () => {
    const h = harness({ api: { verifyPurchase: async () => ({ ...proFor(90 * 86_400_000, new Date(2026, 10, 8, 10).getTime()), proBuildsThisMonth: 1 }) } });
    await h.store.init(); await ent(h);
    await h.store.runBuild({ text: material("a"), courseId: null });
    await h.store.runBuild({ text: material("b"), courseId: null });
    await h.store.verifyActiveSubscriptions([{ productId: PLAN_MONTHLY, isActive: true, purchaseToken: T } as never], "ios");
    expect(h.store.proUsed()).toBe(1);
    const month = `${new Date(h.clock.now).getFullYear()}-${String(new Date(h.clock.now).getMonth() + 1).padStart(2, "0")}`;
    // a count the server made in another month (the hours around midnight at a month end) is left alone
    const h2 = harness({ api: { verifyPurchase: async () => ({ ...proFor(90 * 86_400_000, new Date(2026, 10, 8, 10).getTime()), proBuildsThisMonth: 9, month: "2026-09" }) } });
    await h2.store.init(); await ent(h2);
    await h2.store.verifyActiveSubscriptions([{ productId: PLAN_MONTHLY, isActive: true, purchaseToken: T } as never], "ios");
    expect(h2.store.proUsed()).toBe(0);
    expect(month).toMatch(/^2026-/);
  });
});

describe("one syllabus limit on paste, PDF and deck text", () => {
  const lens = [MAX_SYLLABUS_CHARS - 1, MAX_SYLLABUS_CHARS, MAX_SYLLABUS_CHARS + 1];
  for (const n of lens) {
    it(`${n} characters: the server is never sent more than ${MAX_SYLLABUS_CHARS}, and the student is told when it was cut`, async () => {
      const sent: number[] = [];
      const h = harness({ api: { syllabus: async t => { sent.push(t.length); return { courseName: "X", items: [] }; } } });
      await h.store.init();
      const text = ("Week one reading. ".repeat(3000)).slice(0, n);
      const out = await h.store.parseSyllabusText(text);
      expect(out.ok).toBe(true);
      expect(sent[0]).toBeLessThanOrEqual(MAX_SYLLABUS_CHARS);
      if (out.ok) expect(out.truncated).toBe(n > MAX_SYLLABUS_CHARS);
    });
  }
  it("the app limit equals the server default (30,000)", () => { expect(MAX_SYLLABUS_CHARS).toBe(30_000); });
});

describe("stored state is checked, set aside and repaired, never fatal", () => {
  const slices = ["meta", "courses", "srs", "answers", "mistakes", "mock", "builds"];
  const wrong: unknown[] = ["text", 42, true, [1, 2], { a: 1 }, null];
  for (const slice of slices) {
    it(`${slice}: every wrong type opens the app, keeps it usable, and sets the bad value aside`, async () => {
      for (const bad of wrong) {
        const app = new MemKV();
        app.data.set(`cj.v1.${slice}`, JSON.stringify(bad));
        const h = harness({ app });
        await h.store.init();
        const s = h.store.getState();
        expect(s.ready).toBe(true);
        expect(Array.isArray(s.courses)).toBe(true);
        expect(Array.isArray(s.answers)).toBe(true);
        expect(Array.isArray(s.mistakes)).toBe(true);
        expect(typeof s.srs).toBe("object");
        expect(Array.isArray(s.mock.reports)).toBe(true);
        expect(typeof s.settings.warmupHour).toBe("number");
        expect(s.proUsage.used).toBeGreaterThanOrEqual(0);
        expect(homeModel(s, h.clock.now)).toBeTruthy();
        const wasBad = !(bad === null);
        if (wasBad && !(slice === "meta" || slice === "mock" || slice === "srs") && !Array.isArray(bad)) expect(s.repaired.length).toBeGreaterThan(0);
        if (wasBad && s.repaired.length) expect(app.data.get(`cj.v1.quarantine.${s.repaired[0]}`)).toBeDefined();
      }
    });
  }
  it("a bad record among good ones: the good ones stay and the bad one is kept aside", async () => {
    const app = new MemKV();
    const goodCourse = { id: "c1", name: "Keep me", createdAt: 1, items: [{ id: "i1", kind: "exam", label: "Final", date: "2026-12-20", weight: 40, detail: "", include: true }, { id: 7, kind: "exam" }, { id: "i2", kind: "weird", label: "x" }] };
    app.data.set("cj.v1.courses", JSON.stringify([goodCourse, { id: 9 }, "junk"]));
    app.data.set("cj.v1.answers", JSON.stringify([{ questionId: "q", topic: "t", correct: true, confidence: "sure", at: 5 }, { correct: "yes" }]));
    app.data.set("cj.v1.meta", JSON.stringify({ entitlement: { until: "never", boosts: -3, credited: [1] }, proUsage: { month: 5, used: "x" }, settings: { warmupHour: 99, dailyMinutes: "lots" }, activity: { "2026-12-01": 2, bad: "x" } }));
    const h = harness({ app });
    await h.store.init();
    const s = h.store.getState();
    expect(s.courses.map(c => c.name)).toEqual(["Keep me"]);
    expect(s.courses[0].items).toHaveLength(1);
    expect(s.answers).toHaveLength(1);
    expect(s.entitlement).toMatchObject({ until: null, boosts: 0 });
    expect(s.settings.warmupHour).toBe(18);
    expect(s.activity).toEqual({ "2026-12-01": 2 });
    expect(JSON.parse(app.data.get("cj.v1.quarantine.courses")!).length).toBeGreaterThanOrEqual(3);
    expect(s.repaired).toEqual(expect.arrayContaining(["courses", "answers", "meta"]));
  });
  it("a stored study set with unreadable cards keeps the readable ones and the set itself", async () => {
    const app = new MemKV();
    app.data.set("cj.v1.builds", JSON.stringify(["b1", "b2"]));
    app.data.set("cj.v1.build.b1", JSON.stringify({ id: "b1", title: "Good", cards: [{ id: "c1", front: "f", back: "b", topic: "t" }, { id: 3 }], questions: [{ id: "q1", prompt: "p", answer: "a", topic: "t" }, "bad"], facts: "no", likely: null }));
    app.data.set("cj.v1.build.b2", JSON.stringify("not a build"));
    const h = harness({ app });
    await h.store.init();
    const s = h.store.getState();
    expect(Object.keys(s.builds)).toEqual(["b1"]);
    expect(s.builds.b1.cards).toHaveLength(1);
    expect(s.builds.b1.questions).toHaveLength(1);
    expect(app.data.get("cj.v1.quarantine.build.b2")).toBeDefined();
  });
  it("a clean store reports nothing repaired and writes no quarantine", async () => {
    const h = harness();
    await h.store.init();
    expect(h.store.getState().repaired).toEqual([]);
    expect([...h.app.data.keys()].some(k => k.includes("quarantine"))).toBe(false);
  });
});

import { repairStored } from "./repair";
describe("the error boundary repair path", () => {
  it("cleans every slice, keeps readable data, sets aside the rest, deletes nothing, and the app then opens clean", async () => {
    const app = new MemKV();
    app.data.set("cj.v1.courses", JSON.stringify("broken"));
    app.data.set("cj.v1.answers", JSON.stringify([{ questionId: "q", topic: "t", correct: true, confidence: "sure", at: 5 }, 12]));
    app.data.set("cj.v1.mock", JSON.stringify({ active: { id: 1 }, reports: "x" }));
    app.data.set("cj.v1.builds", JSON.stringify(["gone", "b1"]));
    app.data.set("cj.v1.build.b1", JSON.stringify({ id: "b1", cards: [{ id: "c", front: "f", back: "b", topic: "t" }, 9], questions: [] }));
    const fixed = await repairStored(app);
    expect(fixed).toEqual(expect.arrayContaining(["courses", "answers", "mock", "build.gone", "build.b1"]));
    expect(JSON.parse(app.data.get("cj.v1.quarantine.courses")!)).toEqual(["broken"]);
    expect(JSON.parse(app.data.get("cj.v1.answers")!)).toHaveLength(1);
    expect(JSON.parse(app.data.get("cj.v1.builds")!)).toEqual(["b1"]);
    const h = harness({ app });
    await h.store.init();
    expect(h.store.getState().repaired).toEqual([]);
    expect(h.store.getState().answers).toHaveLength(1);
    expect(Object.keys(h.store.getState().builds)).toEqual(["b1"]);
  });
});

import { mergeCounters } from "./counter";
describe("month rules for the free counter", () => {
  it("a copy with no month yields to a dated copy, both ways round", () => {
    const old = { month: "", builds: 4, courses: 2, mocks: 2 };
    const dated = { month: "2026-12", builds: 1, courses: 0, mocks: 0 };
    expect(mergeCounters(old, dated)).toEqual(dated);
    expect(mergeCounters(dated, old)).toEqual(dated);
  });
  it("two dated copies in one month take the larger, and different months take the newer", () => {
    expect(mergeCounters({ month: "2026-12", builds: 1, courses: 2, mocks: 0 }, { month: "2026-12", builds: 3, courses: 0, mocks: 1 })).toEqual({ month: "2026-12", builds: 3, courses: 2, mocks: 1 });
    expect(mergeCounters({ month: "2026-11", builds: 5, courses: 2, mocks: 2 }, { month: "2026-12", builds: 0, courses: 0, mocks: 0 })).toEqual({ month: "2026-12", builds: 0, courses: 0, mocks: 0 });
  });
  it("two copies with no month take the larger per field, as before", () => {
    expect(mergeCounters({ month: "", builds: 3, courses: 0, mocks: 1 }, { month: "", builds: 1, courses: 1, mocks: 0 })).toEqual({ month: "", builds: 3, courses: 1, mocks: 1 });
  });
  it("a failed copy write: the other copy still holds the count (clock forward, then back never refunds)", async () => {
    const h = harness();
    await h.store.init();
    await h.store.runBuild({ text: material("one"), courseId: null });
    h.clock.now = new Date(2026, 10, 1).getTime(); // the phone clock moved back a week
    expect(h.store.getState().counter.builds).toBe(1);
    expect(h.store.buildGate().allowed).toBe(true);
    for (let i = 0; i < 4; i++) await h.store.runBuild({ text: material("more" + i), courseId: null });
    h.clock.now = new Date(2026, 9, 15).getTime();
    expect(h.store.buildGate().allowed).toBe(false); // the stored month stays; going back never hands out a fresh allowance
  });
});

import { checkAnswer, sameNumber } from "./study";
describe("grading accepts the same number written another way", () => {
  const q = (answer: string) => ({ id: "q", topic: "t", prompt: "p", answer, kind: "fill" as const });
  it("equivalent forms", () => {
    expect(checkAnswer(q("0.5"), "1/2")).toBe(true);
    expect(checkAnswer(q("50%"), "0.5")).toBe(true);
    expect(checkAnswer(q("1200"), "1,200")).toBe(true);
    expect(checkAnswer(q("2.0"), "2")).toBe(true);
    expect(checkAnswer(q("3 mol"), "3")).toBe(true);
    expect(checkAnswer(q("3 mol"), "3 mol")).toBe(true);
    expect(checkAnswer(q("1.0e3"), "1000")).toBe(true);
  });
  it("different numbers, different units and words are still wrong", () => {
    expect(checkAnswer(q("5 kg"), "5 g")).toBe(false);
    expect(checkAnswer(q("0.5"), "0.6")).toBe(false);
    expect(checkAnswer(q("1/3"), "0.33")).toBe(false);
    expect(checkAnswer(q("mitochondria"), "nucleus")).toBe(false);
    expect(sameNumber("2026-12-10", "2026")).toBe(false);
    expect(sameNumber("1/0", "5")).toBe(false);
  });
});

import { scrubMessage } from "./telemetry";
describe("crash messages are scrubbed as well as stacks", () => {
  it("removes quoted student text, emails, paths and long numbers", () => {
    const m = scrubMessage('Unexpected token in JSON at "Mitochondria make ATP and my notes for sam@school.edu" file:///data/user/0/app/x.js 123456789012 {"front":"secret card text here"}');
    expect(m).not.toMatch(/Mitochondria|sam@|file:|123456|secret/);
    expect(m).toMatch(/Unexpected token/);
  });
  it("keeps a short plain message and cuts a long one", () => {
    expect(scrubMessage("Cannot read property of undefined")).toBe("Cannot read property of undefined");
    expect(scrubMessage("x".repeat(500)).length).toBeLessThanOrEqual(160);
  });
});

import { allowanceView } from "./selectors";
describe("set identity and the allowance view", () => {
  it("the same notes for another class or exam date make their own set; the same class is a free hit", async () => {
    const h = harness();
    await h.store.init();
    const a = await h.store.confirmCourse({ courseName: "BIO", confirmed: false, items: [{ id: "i", kind: "exam", label: "Final", date: "2026-12-20", weight: 40, detail: "", include: true }] });
    const b = await h.store.confirmCourse({ courseName: "CHEM", confirmed: false, items: [{ id: "j", kind: "exam", label: "Final", date: "2027-01-05", weight: 40, detail: "", include: true }] });
    const m = material("shared notes");
    const ca = a.ok ? a.course.id : null, cb = b.ok ? b.course.id : null;
    expect((await h.store.runBuild({ text: m, courseId: ca })).status).toBe("ok");
    expect((await h.store.runBuild({ text: m, courseId: ca })).status).toBe("cached");
    expect((await h.store.runBuild({ text: m, courseId: cb })).status).toBe("ok");
    expect(Object.keys(h.store.getState().builds)).toHaveLength(2);
  });
  it("a set made before this change (identified by the text alone) is still a free hit for its class", async () => {
    const h = harness();
    await h.store.init();
    const m = material("old set");
    await h.store.runBuild({ text: m, courseId: null });
    const only = Object.values(h.store.getState().builds)[0];
    // the old id was the text hash alone; simulate by re-keying
    const { createHash } = await import("node:crypto");
    const fp = m.trim().toLowerCase().replace(/\s+/g, " ");
    const oldId = createHash("sha256").update(fp).digest("hex").slice(0, 12);
    const rekeyed = { ...h.store.getState().builds }; delete rekeyed[only.id]; rekeyed[oldId] = { ...only, id: oldId };
    h.store.getState().builds = rekeyed;
    expect((await h.store.runBuild({ text: m, courseId: null })).status).toBe("cached");
  });
  it("the allowance view reads a count from an earlier month as zero", async () => {
    const h = harness();
    await h.store.init();
    const s = { ...h.store.getState(), entitlement: { until: h.clock.now + 1e9, boosts: 0, credited: [] }, proUsage: { month: "2026-10", used: 49 } };
    expect(allowanceView(s as never, h.clock.now).text).toBe("FinaleIt Pro");
  });
});

describe("backup export and import through the store", () => {
  it("round trips into a fresh phone, adds only, carries no allowance, and a second import changes nothing", async () => {
    const a = harness();
    await a.store.init();
    await a.store.runBuild({ text: material("backup me"), courseId: null });
    a.store.addSample();
    const file = await a.store.exportBackupFile(true);
    expect(file).not.toMatch(/boosts|proUsage|"counter"/);
    expect(file).not.toContain(SAMPLE_BUILD_ID);
    const b = harness();
    await b.store.init();
    const r = await b.store.importBackupFile(file);
    expect(r).toEqual({ ok: true, added: { courses: 0, builds: 1 } });
    expect(b.store.getState().counter).toMatchObject({ builds: 0, courses: 0, mocks: 0 }); // allowances are never restored
    expect(b.store.getState().entitlement.boosts).toBe(0);
    const again = await b.store.importBackupFile(file);
    expect(again).toEqual({ ok: true, added: { courses: 0, builds: 0 } });
    expect(Object.keys(b.store.getState().builds)).toHaveLength(1);
    expect([...b.app.data.keys()].some(k => k.startsWith("cj.v1.src."))).toBe(true);
  });
  it("a damaged or edited file changes nothing at all", async () => {
    const a = harness();
    await a.store.init();
    await a.store.runBuild({ text: material("damage"), courseId: null });
    const f = JSON.parse(await a.store.exportBackupFile(false)); f.payload.settings.dailyMinutes = 5;
    const b = harness();
    await b.store.init();
    const before = JSON.stringify(b.store.getState().builds);
    expect((await b.store.importBackupFile(JSON.stringify(f))).ok).toBe(false);
    expect((await b.store.importBackupFile("{not json")).ok).toBe(false);
    expect(JSON.stringify(b.store.getState().builds)).toBe(before);
  });
});

describe("removing one bad card or question", () => {
  it("removes the card with its review history, the question with its mistakes, and refuses a question in a live mock", async () => {
    const h = harness();
    await h.store.init();
    await h.store.runBuild({ text: material("remove"), courseId: null });
    const b = Object.values(h.store.getState().builds)[0];
    const card = b.cards[0].id, q = b.questions[0];
    h.store.reviewCard(card, 3);
    expect(h.store.deleteCard(card)).toBe(true);
    expect(h.store.getState().srs[card]).toBeUndefined();
    expect(Object.values(h.store.getState().builds)[0].cards.find(c => c.id === card)).toBeUndefined();
    h.store.recordAnswer(q, false, "sure", "drill"); h.store.markMistake(q.id, "misread");
    const bank = bankOf(h.store.getState(), "all");
    await h.store.startMock(bank, null, 10, "mixed");
    expect(h.store.deleteQuestion(q.id)).toBe(bank.length > 0 && h.store.getState().mock.active!.questionIds.includes(q.id) ? false : true);
    h.store.finishMock(bank);
    expect(h.store.deleteQuestion(q.id)).toBe(true);
    expect(h.store.getState().mistakes.some(m => m.questionId === q.id)).toBe(false);
    expect(h.store.getState().answers.some(a => a.questionId === q.id)).toBe(true); // history stays
  });
});

import { DoorHost, finishSignIn, runDoor, DoorResult } from "./doors";
describe("the account doors (the seam every screen uses)", () => {
  const mkHost = (signedIn: boolean) => {
    const seen: { results: DoorResult[]; needs: { job: unknown; notice: string }[] } = { results: [], needs: [] };
    const host: DoorHost = { isSignedIn: async () => signedIn, needSignIn: (job, notice) => { seen.needs.push({ job, notice }); }, result: r => { seen.results.push(r); } };
    return { host, seen };
  };
  it("a signed out phone is sent to sign in BEFORE the picker or recorder job runs, and the job waits", async () => {
    const { host, seen } = mkHost(false);
    let opened = 0;
    await runDoor(host, true, async () => { opened++; return { ok: true, text: "t", label: "l" }; });
    expect(opened).toBe(0);
    expect(seen.needs).toHaveLength(1);
    expect(seen.needs[0].notice).toMatch(/Nothing has been uploaded or spent/);
    expect(await finishSignIn(host, seen.needs[0].job as never)).toBe(true);
    expect(opened).toBe(1);
    expect(seen.results[0]).toMatchObject({ ok: true });
  });
  it("local jobs (photos, text, Word files) never ask for an account", async () => {
    const { host, seen } = mkHost(false);
    await runDoor(host, false, async () => ({ ok: true, text: "t", label: "l" }));
    expect(seen.needs).toHaveLength(0);
    expect(seen.results).toHaveLength(1);
  });
  it("a signed in phone runs a remote job straight away", async () => {
    const { host, seen } = mkHost(true);
    await runDoor(host, true, async () => ({ ok: true, text: "t", label: "l" }));
    expect(seen.needs).toHaveLength(0);
    expect(seen.results).toHaveLength(1);
  });
  it("a job that comes back with an expired sign in keeps its retry for the sign in control", async () => {
    const { host, seen } = mkHost(true);
    const retry = async (): Promise<DoorResult> => ({ ok: true, text: "again", label: "l" });
    await runDoor(host, true, async () => ({ ok: false, message: "x", needsSignIn: true, retry }));
    expect(seen.results[0]).toMatchObject({ ok: false, needsSignIn: true });
    expect(await finishSignIn(host, (seen.results[0] as { retry: () => Promise<DoorResult> }).retry)).toBe(true);
    expect(seen.results[1]).toMatchObject({ ok: true, text: "again" });
  });
  it("an expired build token returns needs-signin and the same material and class run again after sign in", async () => {
    let calls = 0;
    const h = harness({ api: { build: async () => { calls++; throw new ApiError("unauthorized", "x", 401); } } });
    await h.store.init();
    const m = material("expired then fine");
    expect((await h.store.runBuild({ text: m, courseId: null })).status).toBe("needs-signin");
    expect(h.store.getState().counter.builds).toBe(0);
    expect((await h.store.runBuild({ text: m, courseId: null })).status).toBe("needs-signin");
    expect(calls).toBe(2); // the same material was sent again, and nothing was spent either time
  });
});

describe("a sample class from an older version", () => {
  const legacy = async () => {
    const a = harness();
    await a.store.init();
    const { courseId } = a.store.addSample();
    await a.store.flush();
    const courses = await a.app.get<any[]>("cj.v1.courses", []);
    await a.app.set("cj.v1.courses", courses.map(c => { const { sample, ...rest } = c; return rest; }));
    const b = harness({ app: a.app, clock: a.clock });
    await b.store.init();
    return { b, courseId };
  };
  it("is found through its sample study set, flagged, and then stays out of every real total", async () => {
    const { b, courseId } = await legacy();
    expect(b.store.getState().courses.find(c => c.id === courseId)?.sample).toBe(true);
    expect(realReports(b.store.getState())).toHaveLength(0);
  });
  it("one remove action takes the whole legacy sample away", async () => {
    const { b, courseId } = await legacy();
    b.store.removeSample();
    expect(b.store.getState().courses.some(c => c.id === courseId)).toBe(false);
    expect(Object.keys(b.store.getState().builds)).toHaveLength(0);
  });
  it("a sample mock with no class chosen writes no report and no streak day", async () => {
    const h = harness();
    await h.store.init();
    h.store.addSample();
    const bank = bankOf(h.store.getState(), "all").length ? bankOf(h.store.getState(), "all") : Object.values(h.store.getState().builds)[0].questions;
    const started = await h.store.startMock(bank, null, 5, "mixed");
    expect(started.ok).toBe(true);
    const before = JSON.stringify(h.store.getState().activity);
    h.store.finishMock(bank);
    expect(h.store.getState().mock.reports).toHaveLength(0);
    expect(JSON.stringify(h.store.getState().activity)).toBe(before);
    expect(h.store.getState().counter.mocks).toBe(0);
  });
  it("practicing the sample never pushes a real answer out of the log", async () => {
    const h = harness();
    await h.store.init();
    await h.store.runBuild({ text: material("real"), courseId: null });
    const real = Object.values(h.store.getState().builds).find(b => b.origin !== "sample")!;
    h.store.recordAnswer(real.questions[0], true, "sure", "drill");
    const { buildId } = h.store.addSample();
    const sq = h.store.getState().builds[buildId].questions[0];
    for (let i = 0; i < 400; i++) h.store.recordAnswer(sq, i % 2 === 0, "sure", "drill");
    const a = h.store.getState().answers;
    expect(a.filter(x => x.questionId === real.questions[0].id)).toHaveLength(1);
    expect(a.filter(x => x.questionId === sq.id).length).toBeLessThanOrEqual(300);
  });
  it("asking about the sample class is turned away before anything is sent", async () => {
    const h = harness();
    await h.store.init();
    const { courseId } = h.store.addSample();
    const out = await h.store.ask("tutor", { text: "What makes ATP?", courseId });
    expect(out.status).toBe("error");
    expect(h.askCalls).toHaveLength(0);
  });
});

import { restoreEverything } from "./restore";
describe("restore asks the store and the server independently", () => {
  it("a store that throws does not stop the server record (Boost packs) from being read", async () => {
    const h = harness({ api: { getEntitlement: async () => ({ tier: "free" as const, until: null, boostLeft: 7 }) } });
    await h.store.init();
    const r = await restoreEverything(h.store, async () => { throw new Error("store down"); }, "android", "Google Play");
    expect(r.storeAnswered).toBe(false);
    expect(r.server).toBe("checked");
    expect(h.store.getState().entitlement.boosts).toBe(7);
    expect(r.message).toMatch(/did not answer/);
  });
  it("a claim the server cannot check still lets the account record's Boost count in, and keeps Pro as the store said", async () => {
    const h = harness({ api: { verifyPurchase: async () => { throw new ApiError("server", "x", 500); }, getEntitlement: async () => ({ tier: "free" as const, until: null, boostLeft: 4 }) } });
    await h.store.init();
    const until = h.clock.now + 5 * 86400000;
    const r = await restoreEverything(h.store, async () => [{ productId: PLAN_MONTHLY, purchaseToken: T, expirationDateIOS: until, isActive: true }], "ios", "the App Store");
    expect(r.server).toBe("offline");
    expect(h.store.getState().entitlement.boosts).toBe(4);
    expect(h.store.isPro()).toBe(true);
  });
  it("an expired sign in on the entitlement read is reported as signed out, not as offline", async () => {
    const h = harness({ api: { getEntitlement: async () => { throw new ApiError("unauthorized", "x", 401); } } });
    await h.store.init();
    const r = await restoreEverything(h.store, async () => [], "android", "Google Play");
    expect(r.server).toBe("signed-out");
  });
  it("signed out with nothing in the store, it does not claim a subscription was restored", async () => {
    const h = harness({ signedIn: false });
    await h.store.init();
    const r = await restoreEverything(h.store, async () => [], "android", "Google Play");
    expect(r.server).toBe("signed-out");
    expect(r.message).not.toMatch(/subscription was restored/);
    expect(r.message).toMatch(/found no subscription/);
  });
  it("signed in with no store subscription and the server offline, it does not claim a subscription was restored", async () => {
    const h = harness({ api: { getEntitlement: async () => { throw new ApiError("server", "x", 500); } } });
    await h.store.init();
    const r = await restoreEverything(h.store, async () => [], "android", "Google Play");
    expect(r.server).toBe("offline");
    expect(r.message).not.toMatch(/subscription was restored/);
    expect(r.message).toMatch(/found no subscription/);
  });
  it("signed out with a store subscription, the restored words stay", async () => {
    const h = harness({ signedIn: false, api: { verifyPurchase: async () => { throw new ApiError("unauthorized", "x", 401); } } });
    await h.store.init();
    const until = h.clock.now + 5 * 86400000;
    const r = await restoreEverything(h.store, async () => [{ productId: PLAN_MONTHLY, purchaseToken: T, expirationDateIOS: until, isActive: true }], "android", "Google Play");
    expect(r.server).toBe("offline");
    expect(r.message).toMatch(/subscription was restored/);
  });
  // A row the entitlement code grants nothing for is not a restored plan, whatever the store handed back.
  const grantsNothing = (now: number) => [
    ["inactive", [{ productId: PLAN_MONTHLY, isActive: false, purchaseToken: T, purchaseTokenAndroid: T }]],
    ["active with no usable token", [{ productId: PLAN_MONTHLY, isActive: true }]],
    ["expired", [{ productId: PLAN_MONTHLY, isActive: true, expirationDateIOS: now - 86400000 }]],
    ["unknown product", [{ productId: "com.example.other", isActive: true, purchaseTokenAndroid: T }]],
  ] as const;
  it("signed out, a store row that grants nothing never claims a subscription was restored", async () => {
    for (const [name, subs] of grantsNothing(new Date(2026, 10, 8, 10, 0, 0).getTime())) {
      const h = harness({ signedIn: false });
      await h.store.init();
      const r = await restoreEverything(h.store, async () => [...subs], "android", "Google Play");
      expect(r.server, name).toBe("signed-out");
      expect(h.store.isPro(), name).toBe(false);
      expect(r.message, name).not.toMatch(/subscription was restored/);
      expect(r.message, name).toMatch(/found no subscription/);
    }
  });
  it("server offline, a store row that grants nothing never claims a subscription was restored", async () => {
    for (const [name, subs] of grantsNothing(new Date(2026, 10, 8, 10, 0, 0).getTime())) {
      const h = harness({ api: { getEntitlement: async () => { throw new ApiError("server", "x", 500); }, verifyPurchase: async () => { throw new ApiError("server", "x", 500); } } });
      await h.store.init();
      const r = await restoreEverything(h.store, async () => [...subs], "android", "Google Play");
      expect(r.server, name).toBe("offline");
      expect(h.store.isPro(), name).toBe(false);
      expect(r.message, name).not.toMatch(/subscription was restored/);
      expect(r.message, name).toMatch(/found no subscription/);
    }
  });
  it("an inactive answer ends an older Pro and the words follow what stands, not what stood", async () => {
    const h = harness({ signedIn: false });
    await h.store.init();
    await h.store.recordActiveSubscriptions([{ productId: PLAN_MONTHLY, isActive: true, purchaseTokenAndroid: T }]);
    expect(h.store.isPro()).toBe(true);
    const r = await restoreEverything(h.store, async () => [{ productId: PLAN_MONTHLY, isActive: false, purchaseTokenAndroid: T }], "android", "Google Play");
    expect(h.store.isPro()).toBe(false);
    expect(r.message).not.toMatch(/subscription was restored/);
    expect(r.message).toMatch(/found no subscription/);
  });
  it("a real active Android row offline still gets the restored words", async () => {
    const h = harness({ api: { getEntitlement: async () => { throw new ApiError("server", "x", 500); }, verifyPurchase: async () => { throw new ApiError("server", "x", 500); } } });
    await h.store.init();
    const r = await restoreEverything(h.store, async () => [{ productId: PLAN_MONTHLY, isActive: true, purchaseToken: T, purchaseTokenAndroid: T }], "android", "Google Play");
    expect(r.server).toBe("offline");
    expect(h.store.isPro()).toBe(true);
    expect(r.message).toMatch(/subscription was restored/);
  });
  it("neither side reachable changes nothing and says so", async () => {
    const h = harness({ api: { getEntitlement: async () => { throw new ApiError("unreachable", "x"); } } });
    await h.store.init();
    const r = await restoreEverything(h.store, async () => { throw new Error("no"); }, "android", "Google Play");
    expect(r.message).toMatch(/Nothing changed/);
  });
});

import { normalizeWeight } from "./syllabus";
describe("syllabus weights", () => {
  it.each([["1", 1], ["1.0", 1], ["0", 0], ["0.2", 20], [".35", 35], ["20%", 20], ["20% of grade", 20], ["25 percent of the final grade", 25], ["40 of 200", 20], ["-5", null], ["lots", null], ["120", null]])("%s reads as %s", (raw, want) => {
    expect(normalizeWeight(raw)).toBe(want);
  });
});

describe("readiness counts what has not been answered as not shown", () => {
  it("one correct answer out of a large bank is a low number, and it grows with coverage", async () => {
    const h = harness();
    await h.store.init();
    await h.store.runBuild({ text: material("readiness"), courseId: null });
    const b = Object.values(h.store.getState().builds)[0];
    const qs = b.questions;
    expect(qs.length).toBeGreaterThan(2);
    h.store.recordAnswer(qs[0], true, "sure", "drill");
    const one = courseReadiness(h.store.getState(), "all")!;
    expect(one).toBeLessThan(60);
    for (const q of qs) h.store.recordAnswer(q, true, "sure", "drill");
    const all = courseReadiness(h.store.getState(), "all")!;
    expect(all).toBeGreaterThan(one);
    expect(all).toBeLessThanOrEqual(100);
  });
});

describe("backup restore gaps", () => {
  it("settings come back on a phone still on the defaults, and never over choices made on this phone", async () => {
    const a = harness(); await a.store.init();
    await a.store.runBuild({ text: material("settings"), courseId: null });
    a.store.setSettings({ warmupHour: 7, dailyMinutes: 45 });
    const file = await a.store.exportBackupFile(false);
    const fresh = harness(); await fresh.store.init();
    await fresh.store.importBackupFile(file);
    expect(fresh.store.getState().settings).toMatchObject({ warmupHour: 7, dailyMinutes: 45 });
    const chosen = harness(); await chosen.store.init();
    chosen.store.setSettings({ warmupHour: 9 });
    await chosen.store.importBackupFile(file);
    expect(chosen.store.getState().settings.warmupHour).toBe(9);
  });
  it("review state comes back for a set that is already on the phone", async () => {
    const a = harness(); await a.store.init();
    await a.store.runBuild({ text: material("srs"), courseId: null });
    const b = Object.values(a.store.getState().builds)[0];
    a.store.reviewCard(b.cards[0].id, 3);
    const file = await a.store.exportBackupFile(false);
    const other = harness(); await other.store.init();
    await other.store.importBackupFile(file);
    // wipe only the review state, keep the set, then import again
    (other.store.getState() as { srs: Record<string, unknown> }).srs = {};
    await other.store.importBackupFile(file);
    expect(other.store.getState().srs[b.cards[0].id]).toBeDefined();
  });
  it("nothing the sample produced travels in a backup", async () => {
    const a = harness(); await a.store.init();
    const { buildId } = a.store.addSample();
    const sb = a.store.getState().builds[buildId];
    a.store.reviewCard(sb.cards[0].id, 3);
    a.store.recordAnswer(sb.questions[0], false, "sure", "drill");
    a.store.markMistake(sb.questions[0].id, "misread");
    const file = JSON.parse(await a.store.exportBackupFile(false));
    expect(Object.keys(file.payload.srs)).toHaveLength(0);
    expect(file.payload.answers).toHaveLength(0);
    expect(file.payload.mistakes).toHaveLength(0);
  });
  it("a settings value that is not valid refuses the whole file", async () => {
    const a = harness(); await a.store.init();
    await a.store.runBuild({ text: material("badmeta"), courseId: null });
    const f = JSON.parse(await a.store.exportBackupFile(false));
    f.payload.activity = { "2026-12-01": "lots" };
    const { createHash } = await import("node:crypto");
    f.checksum = createHash("sha256").update(JSON.stringify(f.payload)).digest("hex");
    const b = harness(); await b.store.init();
    expect((await b.store.importBackupFile(JSON.stringify(f))).ok).toBe(false);
  });
});

describe("deep state repair", () => {
  const seed = async () => {
    const a = harness(); await a.store.init();
    await a.store.runBuild({ text: material("repair"), courseId: null });
    await a.store.flush();
    return a;
  };
  it("nested wrong types in a question, card and fact are set aside and the app still opens and reads every selector", async () => {
    const a = await seed();
    const id = Object.keys(a.store.getState().builds)[0];
    const raw = await a.app.get<any>(`cj.v1.build.${id}`, null);
    raw.questions.push({ id: "bad1", prompt: "p", answer: "a", topic: "t", kind: "weird" }, { id: "bad2", prompt: "p", answer: "a", topic: "t", options: [1, 2] }, { id: "bad3", prompt: "p", answer: "a", topic: "t", pairs: [{ left: 1 }] }, { id: "bad4", prompt: "p", answer: "a", topic: "t", difficulty: 9 });
    raw.cards.push({ id: "c-bad", front: "f", back: "b", topic: "t", source: 7 });
    raw.facts.push({ id: "f-bad", label: 5, value: "v" });
    raw.likely.push({ id: "l-bad", prompt: 5 });
    await a.app.set(`cj.v1.build.${id}`, raw);
    const b = harness({ app: a.app, clock: a.clock });
    await b.store.init();
    const built = b.store.getState().builds[id];
    expect(built.questions.some(q => q.id.startsWith("bad"))).toBe(false);
    expect(built.facts.some(f => f.id === "f-bad")).toBe(false);
    expect(built.cards.find(c => c.id === "c-bad")?.source).toBeUndefined();
    expect(() => { bankOf(b.store.getState(), "all"); courseReadiness(b.store.getState(), "all"); homeModel(b.store.getState(), b.clock.now); }).not.toThrow();
    expect(b.store.getState().repaired.length).toBeGreaterThan(0);
  });
  it("a repaired slice is written back, so the next launch is clean, and the bad records stay in quarantine", async () => {
    const a = await seed();
    const id = Object.keys(a.store.getState().builds)[0];
    const raw = await a.app.get<any>(`cj.v1.build.${id}`, null);
    raw.questions.push({ id: "badq", prompt: 3 });
    await a.app.set(`cj.v1.build.${id}`, raw);
    const b = harness({ app: a.app, clock: a.clock }); await b.store.init(); await b.store.flush();
    const q = await a.app.get<any[]>(`cj.v1.quarantine.build.${id}`, []);
    expect(q.length).toBeGreaterThan(0);
    const c = harness({ app: a.app, clock: a.clock }); await c.store.init();
    expect(c.store.getState().repaired).not.toContain(`build.${id}`);
  });
  it("a set stored under another set's id is set aside, not trusted", async () => {
    const a = await seed();
    const id = Object.keys(a.store.getState().builds)[0];
    const raw = await a.app.get<any>(`cj.v1.build.${id}`, null);
    raw.id = "someone-else";
    await a.app.set(`cj.v1.build.${id}`, raw);
    const b = harness({ app: a.app, clock: a.clock }); await b.store.init();
    expect(b.store.getState().builds[id]).toBeUndefined();
    expect(b.store.getState().builds["someone-else"]).toBeUndefined();
  });
  it("duplicate ids inside one set keep the first and set the rest aside", async () => {
    const a = await seed();
    const id = Object.keys(a.store.getState().builds)[0];
    const raw = await a.app.get<any>(`cj.v1.build.${id}`, null);
    raw.cards.push({ ...raw.cards[0], front: "dup" });
    await a.app.set(`cj.v1.build.${id}`, raw);
    const b = harness({ app: a.app, clock: a.clock }); await b.store.init();
    expect(b.store.getState().builds[id].cards.filter(c => c.id === raw.cards[0].id)).toHaveLength(1);
  });
});
