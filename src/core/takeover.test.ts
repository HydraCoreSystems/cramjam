import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { exportBackup, readBackup } from "./backup";
import { verifiedPointer } from "./build";
import { trialLengthText, iosTrialLengthText } from "./entitlement";
import { planDailyNotifications } from "./notifPlan";
import { buildDayPlan } from "./plan";
import { assembleMock, pageHistory } from "./study";
import { draftWarnings, normalizeWeight } from "./syllabus";
import { initialState } from "./store";

const now = new Date(2026, 11, 11, 8).getTime(); const D = 86_400_000;
const sha = async (x: string) => createHash("sha256").update(x).digest("hex");
const it0 = (id: string, date: string | null, weight: number | null, label = "Final") => ({ id, kind: "exam" as const, label, date, weight, detail: "", include: true });

describe("plan totals equal the chosen minutes", () => {
  it("20 zero weight targets still sum to 60, with no floor", () => {
    const d = buildDayPlan(Array.from({ length: 20 }, (_, i) => ({ id: "t" + i, title: "T" + i, at: now + 7 * D, weight: 0, assumed: false })), [], now, 60);
    expect(d[0].total).toBe(60); expect(d[0].targets).toHaveLength(20);
  });
  it("a test today is included, odd totals are exact, weak topics follow the course", () => {
    const d = buildDayPlan([{ id: "a", courseId: "c1", title: "A", at: now + 3_600_000, weight: 30, assumed: false }, { id: "b", courseId: "c2", title: "B", at: now + 5 * D, weight: 10, assumed: false }], ["X"], now, 47, { c1: ["Cells"], c2: ["Atoms"] });
    expect(d[0].total).toBe(47);
    expect(d[0].targets.find(x => x.id === "a")!.topics).toEqual(["Cells"]);
  });
  it("100 targets and 30 minutes still total 30", () => {
    expect(buildDayPlan(Array.from({ length: 100 }, (_, i) => ({ id: "t" + i, title: "T", at: now + D, weight: 1, assumed: false })), [], now, 30)[0].total).toBe(30);
  });
  it("zero or negative minutes give no plan", () => { expect(buildDayPlan([{ id: "a", title: "A", at: now + D, weight: 5, assumed: false }], [], now, 0)).toEqual([]); });
});

describe("syllabus sanity", () => {
  it("weights are read honestly and never guessed", () => {
    expect(normalizeWeight("-5%")).toBeNull(); expect(normalizeWeight("20 points of 400")).toBe(5); expect(normalizeWeight("0.2")).toBe(20);
    expect(normalizeWeight("0.2%")).toBe(0.2); expect(normalizeWeight("1/5")).toBe(20); expect(normalizeWeight("160%")).toBeNull(); expect(normalizeWeight("about 20")).toBeNull();
    expect(normalizeWeight(35)).toBe(35); expect(normalizeWeight("35")).toBe(35); expect(normalizeWeight("35%")).toBe(35);
  });
  it("warns, never blocks: duplicate, past, undated test, absurd year, total over 100", () => {
    const w = draftWarnings({ courseName: "B", confirmed: false, items: [it0("1", "2026-12-01", 80), it0("2", "2026-12-01", 80), it0("3", null, null, "Quiz"), it0("4", "9999-01-01", null, "Far")] }, now, "Final December 1, 80%");
    for (const re of [/duplicate/, /past/, /no date/, /9999/, /over 100/]) expect(w.some(x => re.test(x.message))).toBe(true);
  });
  it("flags a date and weight not found in the source text", () => {
    expect(draftWarnings({ courseName: "B", confirmed: false, items: [it0("1", "2026-12-20", 40)] }, now, "nothing here")).toHaveLength(2);
  });
});

describe("reminders, mocks, history, quotes, trial, backup", () => {
  it("no questions, no Daily Five", () => {
    expect(planDailyNotifications({ warmupEnabled: true, warmupHour: 18, hasUpcomingTest: false, hasQuestions: false })).toHaveLength(0);
    expect(planDailyNotifications({ warmupEnabled: true, warmupHour: 18, hasUpcomingTest: false, hasQuestions: true })).toHaveLength(1);
  });
  it("recent mock questions are used last", () => {
    const bank = Array.from({ length: 20 }, (_, i) => ({ id: "q" + i, topic: "T", prompt: "p", answer: "a", kind: "short" as const }));
    const q = assembleMock(bank, 10, "mixed", 123, bank.slice(0, 10).map(x => x.id));
    expect(q.every(x => Number(x.id.slice(1)) >= 10)).toBe(true);
  });
  it("history pages newest first and deletes nothing", () => { expect(pageHistory([1, 2, 3, 4, 5], 1, 2)).toEqual({ items: [3, 2], page: 1, pages: 3 }); });
  it("a quote not in the material is dropped, a found one stays", () => {
    expect(verifiedPointer({ label: "x", quote: "not there" }, "real text")).toBeUndefined();
    expect(verifiedPointer({ label: "x", quote: "Real  Text" }, "real text")).toBeTruthy();
    expect(verifiedPointer({ label: "x" }, undefined)).toEqual({ label: "x" });
  });
  it("trial length is printed only when the store offer says it", () => {
    expect(trialLengthText({ pricingPhasesAndroid: { pricingPhaseList: [{ priceAmountMicros: 0, billingPeriod: "P7D" }] } })).toBe("7 days");
    expect(trialLengthText({ pricingPhasesAndroid: { pricingPhaseList: [{ priceAmountMicros: 0 }] } })).toBeNull();
    expect(trialLengthText({ pricingPhasesAndroid: { pricingPhaseList: [{ priceAmountMicros: 990000, billingPeriod: "P1M" }] } })).toBeNull();
    expect(iosTrialLengthText({ subscriptionOffers: [{ type: "introductory", paymentMode: "free-trial", period: { value: 3, unit: "day" }, periodCount: 1 }] })).toBe("3 days");
    expect(iosTrialLengthText({ introductoryPricePaymentModeIOS: "free-trial", introductoryPriceSubscriptionPeriodIOS: "day", introductoryPriceNumberOfPeriodsIOS: "3" })).toBe("3 days");
    expect(iosTrialLengthText({ subscriptionOffers: [{ type: "introductory", paymentMode: "free-trial", period: { value: -3, unit: "day" }, periodCount: -1 }] })).toBeNull();
    expect(iosTrialLengthText({ introductoryPricePaymentModeIOS: "free-trial" })).toBeNull();
  });
  const state = () => ({ ...initialState(now), settings: { warmupEnabled: true, warmupHour: 18, dailyMinutes: 60, tourSeen: true } });
  it("a backup round trips, carries no allowance or entitlement, and a changed file is refused", async () => {
    const txt = await exportBackup(state(), {}, false, now, sha);
    expect(txt).not.toMatch(/boosts|entitlement|counter|proUsage/);
    expect(await readBackup(txt, sha)).toBeTruthy();
    const f = JSON.parse(txt); f.payload.settings.dailyMinutes = 61;
    await expect(readBackup(JSON.stringify(f), sha)).rejects.toThrow(/damaged/);
    await expect(readBackup("not json", sha)).rejects.toThrow(/not a Finale backup/);
    await expect(readBackup(JSON.stringify({ ...JSON.parse(txt), version: 99 }), sha)).rejects.toThrow(/newer version/);
  });
});
