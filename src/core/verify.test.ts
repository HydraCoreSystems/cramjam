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
