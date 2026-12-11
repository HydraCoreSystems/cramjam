import { describe, expect, it } from "vitest";
import { ApiError } from "./api";
import { BOOST_TEN, PLAN_MONTHLY } from "./entitlement";
import { harness } from "./testkit";

const future = () => new Date(2026, 11, 20).getTime();
const TOKEN = "purchase-token-abcdefghij";

describe("purchases are checked by the server", () => {
  it("sends the store token and takes the server's date for Pro", async () => {
    const seen: unknown[] = [];
    const h = harness({ api: { verifyPurchase: async r => { seen.push(r); return { tier: "pro", until: future() + 5000, boostLeft: 0 }; } } });
    await h.store.init();
    await h.store.recordPurchase({ productId: PLAN_MONTHLY, transactionId: "t1", purchaseToken: TOKEN, platform: "android", purchaseState: "purchased" });
    expect(seen).toEqual([{ platform: "google", productId: PLAN_MONTHLY, token: TOKEN }]);
    expect(h.store.getState().entitlement.until).toBe(future() + 5000);
  });
  it("takes a purchase back when the store does not confirm it", async () => {
    const h = harness({ api: { verifyPurchase: async () => { throw new ApiError("rejected", "Google Play does not recognize that purchase.", 422); } } });
    await h.store.init();
    const out = await h.store.recordPurchase({ productId: PLAN_MONTHLY, transactionId: "t2", expirationDateIOS: future(), purchaseToken: TOKEN, platform: "ios" });
    expect(out.kind).toBe("ignored");
    expect(h.store.isPro()).toBe(false);
  });
  it("keeps a subscription when the server cannot be reached", async () => {
    const h = harness({ api: { verifyPurchase: async () => { throw new ApiError("unreachable", "x"); } } });
    await h.store.init();
    await h.store.recordPurchase({ productId: PLAN_MONTHLY, transactionId: "t3", expirationDateIOS: future(), purchaseToken: TOKEN, platform: "ios" });
    expect(h.store.isPro()).toBe(true);
  });
  it("a Boost throws when the server cannot check it, so the transaction is not finished", async () => {
    const h = harness({ api: { verifyPurchase: async () => { throw new ApiError("server", "x", 503); } } });
    await h.store.init();
    await expect(h.store.recordPurchase({ productId: BOOST_TEN, transactionId: "b1", purchaseToken: TOKEN, platform: "android", purchaseState: "purchased" })).rejects.toBeInstanceOf(ApiError);
  });
  it("a Boost uses the server's credit count", async () => {
    const h = harness({ api: { verifyPurchase: async () => ({ tier: "free", until: null, boostLeft: 10 }) } });
    await h.store.init();
    await h.store.recordPurchase({ productId: BOOST_TEN, transactionId: "b2", purchaseToken: TOKEN, platform: "ios" });
    expect(h.store.getState().entitlement.boosts).toBe(10);
  });
  it("purchases with no token skip the server and behave as before", async () => {
    let calls = 0;
    const h = harness({ api: { verifyPurchase: async () => { calls++; return { tier: "free", until: null, boostLeft: 0 }; } } });
    await h.store.init();
    await h.store.recordPurchase({ productId: PLAN_MONTHLY, transactionId: "t4", expirationDateIOS: future() });
    expect(calls).toBe(0);
    expect(h.store.isPro()).toBe(true);
  });
});

describe("launch and restore check active subscriptions", () => {
  const sub = { productId: PLAN_MONTHLY, isActive: true, expirationDateIOS: future(), purchaseToken: TOKEN };
  it("replaces the local date with the server's", async () => {
    const h = harness({ api: { verifyPurchase: async () => ({ tier: "pro", until: future() + 1000, boostLeft: 0 }) } });
    await h.store.init();
    await h.store.recordActiveSubscriptions([sub]);
    await h.store.verifyActiveSubscriptions([sub], "ios");
    expect(h.store.getState().entitlement.until).toBe(future() + 1000);
  });
  it("leaves the local entitlement alone when the server cannot check yet", async () => {
    const h = harness({ api: { verifyPurchase: async () => { throw new ApiError("server", "x", 503); } } });
    await h.store.init();
    await h.store.recordActiveSubscriptions([sub]);
    await h.store.verifyActiveSubscriptions([sub], "android");
    expect(h.store.isPro()).toBe(true);
  });
  it("follows the server when it refuses every subscription", async () => {
    const h = harness({ api: { verifyPurchase: async () => { throw new ApiError("rejected", "no", 422); }, getEntitlement: async () => ({ tier: "free", until: null, boostLeft: 0 }) } });
    await h.store.init();
    await h.store.recordActiveSubscriptions([sub]);
    await h.store.verifyActiveSubscriptions([sub], "ios");
    expect(h.store.isPro()).toBe(false);
  });
});

describe("signing in is offered where the server needs it", () => {
  const unauth = async () => { throw new ApiError("unauthorized", "x", 401); };
  it("a syllabus read with no account says needsSignIn and spends nothing", async () => {
    const h = harness({ api: { syllabus: unauth } });
    await h.store.init();
    const out = await h.store.parseSyllabusText("BIO 201 syllabus. Midterm exam October 14. Final exam December 10. Quiz weekly.");
    expect(out.ok).toBe(false);
    expect(out.ok === false && out.needsSignIn).toBe(true);
    expect(out.buildsSpent).toBe(0);
  });
  it("a PDF read with no account says needsSignIn", async () => {
    const { readDocumentRemote } = await import("./intakeRemote");
    const api = { requestUpload: unauth } as never;
    const r = await readDocumentRemote(api, { name: "syll.pdf", size: 1000, read: async () => new Uint8Array() }, "pdf");
    expect(r).toMatchObject({ ok: false, needsSignIn: true });
  });
  it("a recording read with no account says needsSignIn", async () => {
    const { transcribeRemote } = await import("./intakeRemote");
    const api = { requestUpload: unauth } as never;
    const r = await transcribeRemote(api, { name: "l.m4a", size: 1000, read: async () => new Uint8Array() }, 120, "free");
    expect(r).toMatchObject({ ok: false, needsSignIn: true });
  });
});

describe("Android offers", () => {
  it("annual takes the free trial offer when Google returns one, otherwise the base plan", async () => {
    const { pickAndroidOffer, PLAN_ANNUAL, PLAN_MONTHLY } = await import("./entitlement");
    const base = { offerTokenAndroid: "base", pricingPhasesAndroid: { pricingPhaseList: [{ priceAmountMicros: "29990000" }] } };
    const trial = { offerTokenAndroid: "trial", offerTagsAndroid: ["trial"], pricingPhasesAndroid: { pricingPhaseList: [{ priceAmountMicros: "0" }, { priceAmountMicros: "29990000" }] } };
    expect(pickAndroidOffer([base, trial], PLAN_ANNUAL)).toEqual({ token: "trial", trial: true });
    expect(pickAndroidOffer([base], PLAN_ANNUAL)).toEqual({ token: "base", trial: false });
    expect(pickAndroidOffer([base, trial], PLAN_MONTHLY)).toEqual({ token: "base", trial: false });
    expect(pickAndroidOffer([], PLAN_ANNUAL)).toBeNull();
  });
});

import { spawnSync } from "node:child_process";
describe("the permission gate in the AAB verifier", () => {
  const manifest = (perms: string[], extra = "") => `<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="com.gatheringmoss.cramjam">${perms.map(p => `<uses-permission android:name="${p}"/>`).join("")}${extra}</manifest>`;
  const run = (xml: string, mode: string[] = ["--gate", "com.gatheringmoss.cramjam"]) => spawnSync("python3", ["scripts/permission_extract.py", ...mode], { input: xml, encoding: "utf8" });
  const good = ["android.permission.INTERNET", "android.permission.RECORD_AUDIO", "com.android.vending.BILLING", "com.gatheringmoss.cramjam.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION"];
  it("passes the allowed set", () => { expect(run(manifest(good)).status).toBe(0); });
  it("the DUMP guard on a receiver is not a request", () => { expect(run(manifest(good, '<receiver android:permission="android.permission.DUMP"/>')).status).toBe(0); });
  it.each([
    "android.permission.READ_EXTERNAL_STORAGE", "android.permission.DUMP", "com.google.android.c2dm.permission.RECEIVE",
    "com.google.android.finsky.permission.BIND_GET_INSTALL_REFERRER_SERVICE", "com.sec.android.provider.badge.permission.READ",
    "android.permission.WAKE_LOCK", "me.everything.badger.permission.BADGE_COUNT_WRITE", "com.huawei.android.launcher.permission.CHANGE_BADGE", "android.permission.USE_BIOMETRIC",
  ])("fails when %s is requested", p => {
    const r = run(manifest([...good, p]));
    expect(r.status).toBe(1);
    expect(r.stdout).toContain(p);
  });
  it("a permission in the app's own namespace other than the androidx one fails", () => { expect(run(manifest([...good, "com.gatheringmoss.cramjam.SOMETHING"])).status).toBe(1); });
  it("app.json blocks every removed permission so the merged manifest drops it", () => {
    const blocked: string[] = JSON.parse(require("node:fs").readFileSync("app.json", "utf8")).expo.android.blockedPermissions;
    for (const p of ["android.permission.WAKE_LOCK", "android.permission.READ_EXTERNAL_STORAGE", "com.google.android.c2dm.permission.RECEIVE", "com.google.android.finsky.permission.BIND_GET_INSTALL_REFERRER_SERVICE", "me.everything.badger.permission.BADGE_COUNT_READ", "com.oppo.launcher.permission.WRITE_SETTINGS", "android.permission.DUMP"]) expect(blocked).toContain(p);
  });
});
