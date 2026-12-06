import { describe, expect, it } from "vitest";
import { Counter, FREE_BUILDS_PER_MONTH, FREE_COURSES, FREE_MOCKS_PER_MONTH, EMPTY_COUNTER, gate, mergeCounters, normalizeCounter, readCounter } from "./counter";
import { COUNTER_KEY, CounterStore, loadCounter } from "./counterStore";
import { BOOST_TEN, NO_ENTITLEMENT, monthlyBuildsLeft } from "./entitlement";
import { allowanceView } from "./selectors";
import { initialState } from "./store";
import { MemKV, harness, material, rawKV } from "./testkit";

const NOV = new Date(2026, 10, 8).getTime();
const DEC = new Date(2026, 11, 3).getTime();
const c = (month: string, builds: number, courses: number, mocks: number): Counter => ({ month, builds, courses, mocks });

describe("free allowance constants and gates", () => {
  it("are 5 builds a month, 2 courses a month, 2 mocks a month", () => {
    expect([FREE_BUILDS_PER_MONTH, FREE_COURSES, FREE_MOCKS_PER_MONTH]).toEqual([5, 2, 2]);
  });
  it("block exactly at the slot values", () => {
    expect(gate("build", c("2026-11", 4, 0, 0), false, NOV).allowed).toBe(true);
    expect(gate("build", c("2026-11", 5, 0, 0), false, NOV).allowed).toBe(false);
    expect(gate("course", c("2026-11", 0, 1, 0), false, NOV).allowed).toBe(true);
    expect(gate("course", c("2026-11", 0, 2, 0), false, NOV).allowed).toBe(false);
    expect(gate("mock", c("2026-11", 0, 0, 1), false, NOV).allowed).toBe(true);
    expect(gate("mock", c("2026-11", 0, 0, 2), false, NOV).allowed).toBe(false);
  });
  it("never block Pro", () => {
    expect(gate("build", c("2026-11", 99, 99, 99), true, NOV).allowed).toBe(true);
  });
  it("an earlier month's counter is fresh for builds, courses and mocks", () => {
    const old = c("2026-11", 5, 2, 2);
    expect(gate("build", old, false, DEC).allowed).toBe(true);
    expect(gate("mock", old, false, DEC).allowed).toBe(true);
    expect(gate("course", old, false, DEC).allowed).toBe(true);
    expect(gate("course", old, false, NOV)).toEqual({ allowed: false, reason: "course" });
  });
});

describe("normalizeCounter", () => {
  it("zeroes builds, courses and mocks in a later month", () => {
    expect(normalizeCounter(c("2026-11", 5, 2, 2), "2026-12")).toEqual(c("2026-12", 0, 0, 0));
  });
  it("leaves the same month alone", () => {
    expect(normalizeCounter(c("2026-12", 3, 1, 1), "2026-12")).toEqual(c("2026-12", 3, 1, 1));
  });
  it("keeps the stored month when the phone clock moves back, so no fresh allowance appears", () => {
    expect(normalizeCounter(c("2026-12", 5, 2, 2), "2026-10")).toEqual(c("2026-12", 5, 2, 2));
  });
});

describe("migration of the old counter shape (no month)", () => {
  it("stamps the current month and carries every count, zeroing and adding nothing", async () => {
    const chain = new MemKV(); const app = new MemKV();
    chain.data.set(COUNTER_KEY, JSON.stringify({ builds: 3, courses: 1, mocks: 1 }));
    app.data.set(COUNTER_KEY, JSON.stringify({ builds: 3, courses: 1, mocks: 1 }));
    expect(readCounter({ builds: 3, courses: 1, mocks: 1 })).toEqual({ month: "", builds: 3, courses: 1, mocks: 1 });
    const loaded = await loadCounter(rawKV(chain), rawKV(app), NOV);
    expect(loaded).toEqual(c("2026-11", 3, 1, 1));
    expect(JSON.parse(chain.data.get(COUNTER_KEY)!)).toEqual(loaded);
    expect(JSON.parse(app.data.get(COUNTER_KEY)!)).toEqual(loaded);
  });
  it("reads both shapes", () => {
    expect(readCounter({ month: "2026-12", builds: 1, courses: 2, mocks: 0 })).toEqual(c("2026-12", 1, 2, 0));
    expect(readCounter(null)).toEqual(EMPTY_COUNTER);
    expect(readCounter({ month: "garbage", builds: -1, courses: "x", mocks: 2.7 })).toEqual({ month: "", builds: 0, courses: 0, mocks: 2 });
  });
  it("through the real store: the first launch in a new month starts builds fresh, with no lifetime carryover", async () => {
    const h = harness();
    h.chain.data.set(COUNTER_KEY, JSON.stringify({ builds: 3, courses: 1, mocks: 1 }));
    h.app.data.set(COUNTER_KEY, JSON.stringify({ builds: 3, courses: 1, mocks: 1 }));
    await h.store.init();
    expect(h.store.getState().counter).toEqual(c("2026-11", 3, 1, 1));
    expect(allowanceView(h.store.getState(), h.clock.now).text).toContain("2 of 5 free Study Builds left this month");
  });
});

describe("merging the two copies", () => {
  it("same month: larger per field", () => {
    expect(mergeCounters(c("2026-12", 3, 0, 1), c("2026-12", 1, 2, 0))).toEqual(c("2026-12", 3, 2, 1));
  });
  it("different months: the newer month wins every count", () => {
    expect(mergeCounters(c("2026-11", 5, 2, 2), c("2026-12", 1, 1, 0))).toEqual(c("2026-12", 1, 1, 0));
    expect(mergeCounters(c("2026-12", 1, 1, 0), c("2026-11", 5, 2, 2))).toEqual(c("2026-12", 1, 1, 0));
  });
});

describe("CounterStore across a month turn", () => {
  it("normalizes before it adds, and courses start over with the month", async () => {
    const chain = new MemKV(); const app = new MemKV();
    let now = NOV;
    const store = new CounterStore(rawKV(chain), rawKV(app), () => now);
    await store.load();
    for (let i = 0; i < 5; i++) await store.bump("builds");
    await store.bump("courses");
    expect(store.value).toEqual(c("2026-11", 5, 1, 0));
    now = DEC;
    await store.bump("builds");
    expect(store.value).toEqual(c("2026-12", 1, 0, 0));
    expect(JSON.parse(app.data.get(COUNTER_KEY)!)).toEqual(store.value);
  });
});

describe("monthlyBuildsLeft and the allowance line", () => {
  it("free: 5 minus this month's used, boosts stack", () => {
    expect(monthlyBuildsLeft(0, NO_ENTITLEMENT, NOV)).toBe(5);
    expect(monthlyBuildsLeft(5, NO_ENTITLEMENT, NOV)).toBe(0);
    expect(monthlyBuildsLeft(5, { until: null, boosts: 10 }, NOV)).toBe(10);
  });
  it("a spent month reads as fresh in the next one, boosts untouched", () => {
    const s = { ...initialState(NOV), counter: c("2026-11", 5, 2, 2), entitlement: { until: null, boosts: 4 } };
    expect(allowanceView(s, NOV).text).toBe("0 of 5 free Study Builds left this month + 4 Boost builds");
    expect(allowanceView(s, DEC).text).toBe("5 of 5 free Study Builds left this month + 4 Boost builds");
    expect(allowanceView(s, DEC).low).toBe(false);
    expect(BOOST_TEN).toBeTruthy();
  });
});

describe("store behavior across a month turn", () => {
  it("the sixth build is blocked in November and allowed on December 3, and it sends source free", async () => {
    const h = harness();
    await h.store.init();
    for (let i = 1; i <= 5; i++) await h.store.runBuild({ text: material(`m${i}`), courseId: null });
    expect((await h.store.runBuild({ text: material("m6"), courseId: null })).status).toBe("paywall");
    h.clock.now = DEC;
    expect((await h.store.runBuild({ text: material("m6"), courseId: null })).status).toBe("ok");
    expect(h.store.getState().counter).toMatchObject({ month: "2026-12", builds: 1 });
    expect(h.buildCalls.map(b => b.source)).toEqual(["free", "free", "free", "free", "free", "free"]);
  });
});
