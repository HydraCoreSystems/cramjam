import { Platform } from "react-native";
import type { Purchase } from "expo-iap";
import { BOOST_TEN, PLAN_ANNUAL, PLAN_MONTHLY, SUBSCRIPTION_SKUS, ActiveSubLike, OfferLike, PurchaseLike, canSell, pickAndroidOffer, trialLengthText, iosTrialLengthText, hasFreeTrialPhase } from "../core/entitlement";

type Iap = typeof import("expo-iap");
let loaded: Iap | null = null;
// Delayed loading keeps development builds honest when the App Store is unavailable.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const iap = (): Iap => (loaded ??= require("expo-iap") as Iap);

export const iapAvailable = () => canSell(Platform.OS);
export const storeName = () => (Platform.OS === "android" ? "Google Play" : "the App Store");
export const accountName = () => (Platform.OS === "android" ? "Google account" : "Apple account");

export interface StoreProduct { sku: string; title: string; price: string; trial: boolean; trialLength: string | null }

/** Google Play needs the offer token of the subscription's base plan to start a purchase. Filled by loadCatalog. */
const offerTokens = new Map<string, { token: string; trial: boolean }>();

let connected = false;
async function connect() {
  if (!iapAvailable()) throw new Error("Store unavailable");
  if (!connected) { await iap().initConnection(); connected = true; }
}

/** Real names and prices from the store. Throws when the store cannot be reached. */
export async function loadCatalog(): Promise<StoreProduct[]> {
  await connect();
  const [subs, boost] = await Promise.all([
    iap().fetchProducts({ skus: [...SUBSCRIPTION_SKUS], type: "subs" }),
    iap().fetchProducts({ skus: [BOOST_TEN], type: "in-app" }),
  ]);
  const all = [...(subs ?? []), ...(boost ?? [])] as { id: string; title: string; displayPrice: string; introductoryPricePaymentModeIOS?: string; introductoryPriceSubscriptionPeriodIOS?: string; introductoryPriceNumberOfPeriodsIOS?: string; subscriptionGroupIdIOS?: string; subscriptionOffers?: OfferLike[] | null }[];
  for (const p of all) {
    const pick = pickAndroidOffer(p.subscriptionOffers ?? [], p.id);
    if (pick) offerTokens.set(p.id, pick);
  }
  if (!all.length) throw new Error("No products returned");
  return Promise.all(all.map(async p => {
    let trial = false; let trialLength: string | null = null;
    if (p.id === PLAN_ANNUAL && Platform.OS === "ios") {
      trialLength = iosTrialLengthText(p);
      // Offer presence is not eligibility. Unknown or ineligible shows no trial claim.
      if (trialLength && p.subscriptionGroupIdIOS) { try { trial = await iap().isEligibleForIntroOfferIOS(p.subscriptionGroupIdIOS); } catch { trial = false; } }
      if (!trial) trialLength = null;
    } else if (p.id === PLAN_ANNUAL) { trial = offerTokens.get(p.id)?.trial === true; trialLength = trial ? trialLengthText((p.subscriptionOffers ?? []).find(hasFreeTrialPhase)) : null; }
    return { sku: p.id, title: p.title, price: p.displayPrice, trial, trialLength };
  }));
}

export async function buy(sku: string): Promise<void> {
  await connect();
  const android = Platform.OS === "android";
  if (sku === BOOST_TEN) {
    await iap().requestPurchase({ request: android ? { google: { skus: [sku] } } : { apple: { sku } }, type: "in-app" });
  } else if (sku === PLAN_ANNUAL || sku === PLAN_MONTHLY) {
    if (android) {
      const offerToken = offerTokens.get(sku)?.token;
      if (!offerToken) throw new Error("This plan is not available from Google Play right now.");
      await iap().requestPurchase({ request: { google: { skus: [sku], subscriptionOffers: [{ sku, offerToken }] } }, type: "subs" });
    } else {
      await iap().requestPurchase({ request: { apple: { sku } }, type: "subs" });
    }
  }
}

/** Active subscriptions straight from the store. Throws when the store cannot be reached. */
export async function activeSubscriptions(): Promise<ActiveSubLike[]> {
  await connect();
  return iap().getActiveSubscriptions([...SUBSCRIPTION_SKUS]);
}

export async function restore(): Promise<ActiveSubLike[]> {
  await connect();
  await iap().restorePurchases();
  return iap().getActiveSubscriptions([...SUBSCRIPTION_SKUS]);
}

/**
 * Listens for purchase results. The handler records the entitlement and resolves; only then is
 * the transaction finished, so a crash in between replays the purchase instead of losing it.
 */
export function listenForPurchases(record: (p: PurchaseLike) => Promise<{ kind: string }>, onError: (message: string, cancelled: boolean) => void): () => void {
  if (!iapAvailable()) return () => undefined;
  const a = iap().purchaseUpdatedListener(async (purchase: Purchase) => {
    try {
      const out = await record(purchase as unknown as PurchaseLike);
      // An ignored purchase (an expired subscription, an unknown product, a boost with no id) is finished too. Left
      // open, the store hands it back on every launch forever, and on Google Play an unacknowledged purchase is
      // refunded after three days. Only a purchase the store still marks pending is left alone: it is not complete,
      // and the store sends it again when it is.
      if (out.kind === "ignored" && isPending(purchase)) return;
      await iap().finishTransaction({ purchase, isConsumable: purchase.productId === BOOST_TEN });
    } catch {
      onError("The purchase could not be recorded. You have not been charged twice; try Restore.", false);
    }
  });
  const b = iap().purchaseErrorListener(err => onError(err.message, err.code === "user-cancelled"));
  return () => { a.remove(); b.remove(); };
}
/** Google Play marks a purchase still waiting on payment as pending. Those cannot be finished yet. */
function isPending(purchase: Purchase): boolean {
  const state = (purchase as unknown as { purchaseState?: string | null }).purchaseState;
  return state === "pending";
}
