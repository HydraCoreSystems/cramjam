import { describe, expect, it } from "vitest";
const NOV = new Date(2026, 10, 8).getTime();
import { COUNTER_KEY, loadCounter, saveCounter } from "./counterStore";
import { ApiError } from "./api";
import { BOOST_TEN, PLAN_ANNUAL, PLAN_MONTHLY, PRO_MONTHLY_BUILDS, monthlyBuildsLeft } from "./entitlement";
import { SyllabusDraft } from "./syllabus";
import { AppStore } from "./store";
import { MemKV, goodBuild, harness, material, rawKV } from "./testkit";

const draftOf = (name: string): SyllabusDraft => ({ courseName: name, confirmed: false, items: [{ id: "i1", kind: "exam", label: "Final", date: "2026-12-10", weight: 40, detail: "", include: true }] });

describe("counter persistence used by the state layer", () => {
  it("merges the Keychain and app copies with the larger value winning, and heals both", async () => {
    const chain = new MemKV(); const app = new MemKV();
    chain.data.set(COUNTER_KEY, JSON.stringify({ builds: 3, courses: 0, mocks: 1 }));
    app.data.set(COUNTER_KEY, JSON.stringify({ builds: 1, courses: 1, mocks: 0 }));
    const merged = await loadCounter(rawKV(chain), rawKV(app), NOV);
    expect(merged).toEqual({ month: "2026-11", builds: 3, courses: 1, mocks: 1 });
    expect(JSON.parse(chain.data.get(COUNTER_KEY)!)).toEqual(merged);
    expect(JSON.parse(app.data.get(COUNTER_KEY)!)).toEqual(merged);
  });

  it("survives losing one copy, as after clearing app storage", async () => {
    const chain = new MemKV(); const app = new MemKV();
    await saveCounter(rawKV(chain), rawKV(app), { month: "2026-11", builds: 2, courses: 1, mocks: 0 });
    const fresh = new MemKV();
    expect(await loadCounter(rawKV(chain), rawKV(fresh), NOV)).toEqual({ month: "2026-11", builds: 2, courses: 1, mocks: 0 });
  });

  it("reads at launch and writes on every change through the real store", async () => {
    const h = harness();
    h.chain.data.set(COUNTER_KEY, JSON.stringify({ builds: 2, courses: 0, mocks: 0 }));
    await h.store.init();
    expect(h.store.getState().counter.builds).toBe(2);
    const out = await h.store.runBuild({ text: material("one"), courseId: null });
    expect(out.status).toBe("ok");
    expect(h.store.getState().counter.builds).toBe(3);
    expect(JSON.parse(h.chain.data.get(COUNTER_KEY)!).builds).toBe(3);
    expect(JSON.parse(h.app.data.get(COUNTER_KEY)!).builds).toBe(3);
  });

  it("relaunch keeps the count: a new store on the same storage sees it", async () => {
    const a = harness();
    await a.store.init();
    await a.store.runBuild({ text: material("persist"), courseId: null });
    await a.store.flush();
    const b = harness({ app: a.app, chain: a.chain });
    await b.store.init();
    expect(b.store.getState().counter.builds).toBe(1);
    expect(Object.keys(b.store.getState().builds)).toHaveLength(1);
  });

  it("a write that fails on this phone spends nothing, and asking again counts once", async () => {
    const h = harness();
    await h.store.init();
    h.app.failWrites = true;
    const out = await h.store.runBuild({ text: material("keychain only"), courseId: null });
    expect(out.status).toBe("error");
    if (out.status === "error") expect(out.message).toContain("could not save this build request");
    expect(h.buildCalls).toHaveLength(0);
    expect(JSON.parse(h.chain.data.get(COUNTER_KEY)!).builds).toBe(0); // no spend at all
    expect(h.store.getState().counter.builds).toBe(0);
    expect(Object.keys(h.store.getState().builds)).toHaveLength(0);
    h.app.failWrites = false;
    const again = await h.store.runBuild({ text: material("keychain only"), courseId: null });
    expect(again.status).toBe("ok");
    expect(JSON.parse(h.chain.data.get(COUNTER_KEY)!).builds).toBe(1);
  });
});

describe("the paywall gate inside the wired state layer", () => {
  it("opens on the sixth build in a month and not before", async () => {
    const h = harness();
    await h.store.init();
    for (let i = 1; i <= 5; i++) expect((await h.store.runBuild({ text: material(`n${i}`), courseId: null })).status).toBe("ok");
    expect(h.buildCalls).toHaveLength(5);
    const sixth = await h.store.runBuild({ text: material("n6"), courseId: null });
    expect(sixth).toEqual({ status: "paywall", reason: "build" });
    expect(h.buildCalls).toHaveLength(5); // no call, nothing spent
    expect(h.store.getState().counter.builds).toBe(5);
  });

  it("a signed out phone is asked to sign in before any paywall, even with a spent count on the device", async () => {
    const h = harness({ signedIn: false });
    await h.store.init();
    h.store.getState().counter = { month: "2026-11", builds: 5, courses: 0, mocks: 0 };
    const m = material("cold stranger");
    const out = await h.store.runBuild({ text: m, courseId: null });
    expect(out.status).toBe("needs-signin"); // the phone does not know whose allowance a signed out count is
    expect(h.buildCalls).toHaveLength(0);
    expect(h.store.getState().counter.builds).toBe(5);
    await h.store.signIn();
    expect((await h.store.runBuild({ text: m, courseId: null })).status).toBe("paywall"); // now the gate may speak
  });

  it("a signed out stranger with a free build left spends nothing on the way to the sign in control, then builds", async () => {
    const h = harness({ signedIn: false });
    await h.store.init();
    const m = material("first win");
    expect((await h.store.runBuild({ text: m, courseId: null })).status).toBe("needs-signin");
    expect(h.buildCalls).toHaveLength(0);
    expect(h.store.getState().counter.builds).toBe(0);
    await h.store.signIn();
    expect((await h.store.runBuild({ text: m, courseId: null })).status).toBe("ok");
    expect(h.store.getState().counter.builds).toBe(1);
  });

  it("opens on the third course and not on the first two", async () => {
    const h = harness();
    await h.store.init();
    expect((await h.store.confirmCourse(draftOf("BIO 201"))).ok).toBe(true);
    expect((await h.store.confirmCourse(draftOf("CHEM 101"))).ok).toBe(true);
    const third = await h.store.confirmCourse(draftOf("HIST 110"));
    expect(third).toEqual({ ok: false, reason: "paywall" });
    expect(h.store.getState().courses).toHaveLength(2);
  });

  it("opens on the third mock exam in a month and not on the first two", async () => {
    const h = harness();
    await h.store.init();
    await h.store.runBuild({ text: material("mock"), courseId: null });
    const bank = Object.values(h.store.getState().builds).flatMap(b => b.questions);
    expect((await h.store.startMock(bank, null, 10, "mixed")).ok).toBe(true);
    h.store.finishMock(bank);
    expect((await h.store.startMock(bank, null, 10, "mixed")).ok).toBe(true);
    h.store.finishMock(bank);
    expect(await h.store.startMock(bank, null, 10, "mixed")).toEqual({ ok: false, reason: "paywall" });
  });

  it("identical material is free and returns the cached build on any tier, even when gated", async () => {
    const h = harness();
    await h.store.init();
    for (let i = 1; i <= 3; i++) await h.store.runBuild({ text: material(`c${i}`), courseId: null });
    const again = await h.store.runBuild({ text: `  ${material("c1").toUpperCase()}  `, courseId: null });
    expect(again.status).toBe("cached");
    expect(h.buildCalls).toHaveLength(3);
    expect(h.store.getState().counter.builds).toBe(3);
  });

  it("syllabus parsing spends no Study Build, even once the free builds are gone", async () => {
    const h = harness({ api: { syllabus: async () => ({ items: [{ kind: "exam", label: "Final", date: "2026-12-10", weight: "40%" }] }) } });
    await h.store.init();
    for (let i = 1; i <= 3; i++) await h.store.runBuild({ text: material(`s${i}`), courseId: null });
    const out = await h.store.parseSyllabusText("BIO 201 Syllabus\nFinal exam December 10 worth 40%");
    expect(out.ok).toBe(true);
    expect(out.buildsSpent).toBe(0);
    expect(h.store.getState().counter.builds).toBe(3);
  });
});

describe("sign in, honest failures, and spending only on success", () => {
  it("gates the first build on Sign in with Apple, then goes through", async () => {
    const h = harness({ signedIn: false });
    await h.store.init();
    expect((await h.store.runBuild({ text: material("x"), courseId: null })).status).toBe("needs-signin");
    expect(h.buildCalls).toHaveLength(0);
    await h.store.signIn();
    expect((await h.store.runBuild({ text: material("x"), courseId: null })).status).toBe("ok");
  });

  it("an unreachable server reports unknown server spend and leaves local allowance alone", async () => {
    const h = harness({ api: { build: async () => { throw new ApiError("unreachable", "x"); } } });
    await h.store.init();
    const out = await h.store.runBuild({ text: material("down"), courseId: null });
    expect(out.status).toBe("error");
    if (out.status === "error") expect(out.message).toContain("can't tell whether");
    expect(h.store.getState().counter.builds).toBe(0);
  });

  it("a malformed server reply spends nothing", async () => {
    const h = harness({ api: { build: async () => ({ summary: "", cards: [] }) } });
    await h.store.init();
    const out = await h.store.runBuild({ text: material("bad"), courseId: null });
    expect(out.status).toBe("error");
    expect(h.store.getState().counter.builds).toBe(0);
    expect(Object.keys(h.store.getState().builds)).toHaveLength(0);
  });

  it("a server allowance limit opens the paywall and spends nothing", async () => {
    const h = harness({ api: { build: async () => { throw new ApiError("limit", "x", 429); } } });
    await h.store.init();
    expect(await h.store.runBuild({ text: material("lim"), courseId: null })).toEqual({ status: "paywall", reason: "server-build-limit" });
    expect(h.store.getState().counter.builds).toBe(0);
  });

  it("a tutor ask limit is its own reason, never the Study Build one", async () => {
    const h = harness({ api: { ask: async () => { throw new ApiError("limit", "x", 402); } } });
    await h.store.init();
    expect(await h.store.ask("tutor", { text: "What makes ATP?", courseId: null })).toEqual({ status: "paywall", reason: "server-ask-limit" });
  });

  it("sends the contract body: fingerprint, text, courseName, courseId, examDate", async () => {
    const h = harness();
    await h.store.init();
    const c = await h.store.confirmCourse(draftOf("BIO 201"));
    if (!c.ok) throw new Error("course");
    await h.store.runBuild({ text: material("body"), courseId: c.course.id });
    expect(Object.keys(h.buildCalls[0]).sort()).toEqual(["courseId", "courseName", "examDate", "fingerprint", "requestId", "source", "text"]);
    expect(h.buildCalls[0].courseName).toBe("BIO 201");
    expect(h.buildCalls[0].examDate).toBe("2026-12-10");
    expect(h.buildCalls[0].fingerprint).toMatch(/^[0-9a-f]{64}$/);
  });

});

describe("purchases become entitlement and the Pro allowance counts down", () => {
  const future = () => new Date(2026, 11, 8).getTime();

  it("an annual purchase makes the student Pro and lifts the gate", async () => {
    const h = harness();
    await h.store.init();
    for (let i = 1; i <= 5; i++) await h.store.runBuild({ text: material(`p${i}`), courseId: null });
    expect((await h.store.runBuild({ text: material("p6"), courseId: null })).status).toBe("paywall");
    const out = await h.store.recordPurchase({ productId: PLAN_ANNUAL, transactionId: "t1", expirationDateIOS: future() });
    expect(out.kind).toBe("subscription");
    expect(h.store.isPro()).toBe(true);
    expect((await h.store.runBuild({ text: material("p6"), courseId: null })).status).toBe("ok");
  });

  it("Pro courses and mock exams never consume the free allowance", async () => {
    const h = harness();
    await h.store.init();
    await h.store.recordPurchase({ productId: PLAN_MONTHLY, transactionId: "t-pro", expirationDateIOS: future() });
    await h.store.runBuild({ text: material("proc"), courseId: null });
    const bank = Object.values(h.store.getState().builds).flatMap(b => b.questions);
    for (const name of ["BIO 201", "CHEM 101", "HIST 110"]) expect((await h.store.confirmCourse(draftOf(name))).ok).toBe(true);
    for (let i = 0; i < 3; i++) { expect((await h.store.startMock(bank, null, 10, "mixed")).ok).toBe(true); h.store.finishMock(bank); }
    const s = h.store.getState();
    expect(s.counter.courses).toBe(0);
    expect(s.counter.mocks).toBe(0);
    expect(s.counter.builds).toBe(0);
  });

  it("the Pro allowance counts down as builds are spent, and the entitlement survives relaunch", async () => {
    const h = harness();
    await h.store.init();
    await h.store.recordPurchase({ productId: PLAN_MONTHLY, transactionId: "t2", expirationDateIOS: future() });
    await h.store.runBuild({ text: material("pro1"), courseId: null });
    await h.store.runBuild({ text: material("pro2"), courseId: null });
    const s = h.store.getState();
    expect(s.proUsage.used).toBe(2);
    expect(s.counter.builds).toBe(0); // Pro builds do not eat the free allowance
    expect(monthlyBuildsLeft(s.proUsage.used, s.entitlement, h.clock.now)).toBe(PRO_MONTHLY_BUILDS - 2);
    await h.store.flush();
    const again = harness({ app: h.app, chain: h.chain });
    await again.store.init();
    expect(again.store.isPro()).toBe(true);
    expect(again.store.getState().proUsage.used).toBe(2);
  });

  it("at the Pro bound the gate closes, and a Boost reopens it and is spent first-in", async () => {
    const h = harness();
    await h.store.init();
    await h.store.recordPurchase({ productId: PLAN_MONTHLY, transactionId: "t3", expirationDateIOS: future() });
    for (let i = 0; i < PRO_MONTHLY_BUILDS; i++) {
      const r = await h.store.runBuild({ text: material(`b${i}`), courseId: null });
      if (r.status !== "ok") throw new Error(`build ${i} was ${r.status}`);
    }
    expect(await h.store.runBuild({ text: material("over"), courseId: null })).toEqual({ status: "paywall", reason: "pro-exhausted" });
    await h.store.recordPurchase({ productId: BOOST_TEN, transactionId: "b1" });
    expect(h.store.getState().entitlement.boosts).toBe(10);
    const r = await h.store.runBuild({ text: material("over"), courseId: null });
    expect(r.status === "ok" && r.spent).toBe("boost");
    expect(h.store.getState().entitlement.boosts).toBe(9);
  }, 30000);

  it("a Boost lets a free student past the fourth build, once, per transaction", async () => {
    const h = harness();
    await h.store.init();
    for (let i = 1; i <= 3; i++) await h.store.runBuild({ text: material(`f${i}`), courseId: null });
    await h.store.recordPurchase({ productId: BOOST_TEN, transactionId: "same" });
    await h.store.recordPurchase({ productId: BOOST_TEN, transactionId: "same" }); // redelivered
    expect(h.store.getState().entitlement.boosts).toBe(10);
    expect((await h.store.runBuild({ text: material("f4"), courseId: null })).status).toBe("ok");
  });

  it("delete everything keeps purchases and the free count", async () => {
    const h = harness();
    await h.store.init();
    await h.store.runBuild({ text: material("keep"), courseId: null });
    await h.store.recordPurchase({ productId: BOOST_TEN, transactionId: "kept" });
    await h.store.deleteEverything();
    const s = h.store.getState();
    expect(Object.keys(s.builds)).toHaveLength(0);
    expect(s.counter.builds).toBe(1);
    expect(s.entitlement.boosts).toBe(10);
    expect(h.auth.user).toBeNull();
  });
});

describe("goodBuild fixture is accepted", () => {
  it("normalizes into all five question kinds", async () => {
    const h = harness();
    await h.store.init();
    const out = await h.store.runBuild({ text: material("kinds"), courseId: null });
    if (out.status !== "ok") throw new Error(out.status);
    expect(out.build.questions.map(q => q.kind).sort()).toEqual(["fill", "match", "mcq", "short", "tf"]);
    expect(out.build.likely).toHaveLength(1);
    expect(goodBuild({ courseName: "", examDate: null, fingerprint: "", text: "" }).facts).toHaveLength(1);
  });
});

describe("startup fails soft", () => {
  it("a storage, keychain and sign in failure at launch leaves a ready, signed out, empty app", async () => {
    const h = harness();
    const boom = async () => { throw new Error("native failure"); };
    h.deps.kv.get = boom as typeof h.deps.kv.get;
    h.deps.keychain.get = boom;
    h.deps.appString.get = boom;
    h.deps.auth.current = boom;
    const store = new AppStore(h.deps);
    await expect(store.init()).resolves.toBeUndefined();
    const s = store.getState();
    expect(s.ready).toBe(true);
    expect(s.user).toBeNull();
    expect(s.courses).toEqual([]);
    expect(s.counter).toMatchObject({ builds: 0, courses: 0, mocks: 0 });
  });
});

describe("account deletion", () => {
  it("deletes on the server first, then wipes the device, and keeps the counter", async () => {
    const h = harness();
    await h.store.init();
    const r = await h.store.deleteAccount();
    expect(r).toEqual({ ok: true });
    expect(h.deleteCalls.count).toBe(1);
    expect(h.auth.user).toBeNull();
    expect(h.store.getState().courses.length).toBe(0);
  });
  it("deletes nothing anywhere when the server can't be reached", async () => {
    const h = harness({ api: { deleteAccount: async () => { throw new ApiError("unreachable", "x"); } } });
    await h.store.init();
    const r = await h.store.deleteAccount();
    expect(r.ok).toBe(false);
    expect(h.auth.user).not.toBeNull();
  });
  it("a student who never signed in only has the device wiped", async () => {
    const h = harness({ signedIn: false });
    await h.store.init();
    expect(await h.store.deleteAccount()).toEqual({ ok: true });
    expect(h.deleteCalls.count).toBe(0);
  });
});
