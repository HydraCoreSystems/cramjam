import { FREE_BUILDS_PER_MONTH } from "./counter";

export const PLAN_MONTHLY = "com.gatheringmoss.cramjam.monthly";
export const PLAN_ANNUAL = "com.gatheringmoss.cramjam.annual";
export const BOOST_TEN = "com.gatheringmoss.cramjam.boost10";
export const SUBSCRIPTION_SKUS = [PLAN_ANNUAL, PLAN_MONTHLY] as const;
export const PRODUCT_SKUS = [...SUBSCRIPTION_SKUS, BOOST_TEN] as const;
/** Study Builds one Finals Boost pack adds. */
export const BOOST_BUILDS = 10;
/** Local mirror of the server's monthly Pro bound. The server stays the authority. */
export const PRO_MONTHLY_BUILDS = 50;

/** `credited` holds boost transaction ids already counted, so a redelivered purchase never double credits. */
export interface Entitlement { until: number | null; boosts: number; credited?: string[] }
export const NO_ENTITLEMENT: Entitlement = { until: null, boosts: 0 };
export const isPro = (e: Entitlement, now = Date.now()) => typeof e.until === "number" && e.until > now;
/**
 * Google Play billing is on. Android has its own account, Google sign in, so an Android student can start a
 * Study Build and a Pro plan or Boost pack buys something usable. It was held off only while no Android sign in existed.
 */
export const ANDROID_SALES_ENABLED = true;
export const canSell = (platform: string) => platform === "ios" || (platform === "android" && ANDROID_SALES_ENABLED);
/**
 * Google Play reports no expiry date to the app. An active subscription grants Pro for this long, and
 * every launch and restore asks Play again, so the window renews while the plan is active and ends soon after it lapses.
 */
export const ANDROID_ACTIVE_WINDOW_MS = 3 * 24 * 60 * 60 * 1000;

/**
 * Builds still available. Free: the monthly free allowance minus free builds used this month.
 * Pro: the monthly allowance minus builds used this month. Boosts stack on top of either.
 * `used` is always this month's count, so callers pass a counter already normalized to the current month.
 */
export function monthlyBuildsLeft(used: number, e: Entitlement, now = Date.now()): number {
  const base = isPro(e, now) ? Math.max(0, PRO_MONTHLY_BUILDS - used) : Math.max(0, FREE_BUILDS_PER_MONTH - used);
  return base + Math.max(0, e.boosts);
}

/** The slice of a store purchase the app needs. expo-iap purchases satisfy this shape. */
export interface PurchaseLike {
  productId: string;
  id?: string | null;
  transactionId?: string | null;
  expirationDateIOS?: number | null;
  quantity?: number | null;
  /** Google Play fields. */
  purchaseToken?: string | null;
  purchaseState?: string | null;
  isSuspendedAndroid?: boolean | null;
  platform?: string | null;
}

export interface PurchaseOutcome {
  entitlement: Entitlement;
  kind: "subscription" | "boost" | "ignored";
  /** True when the purchase changed the entitlement. False for redelivered or unknown purchases. */
  changed: boolean;
}

const CREDITED_KEEP = 200;

/** Turns one purchase or restore result into the Entitlement value. */
export function applyPurchase(e: Entitlement, p: PurchaseLike, now = Date.now()): PurchaseOutcome {
  if ((SUBSCRIPTION_SKUS as readonly string[]).includes(p.productId)) {
    let exp = p.expirationDateIOS;
    if (typeof exp !== "number" && p.platform === "android" && p.purchaseState === "purchased" && !p.isSuspendedAndroid && p.purchaseToken) {
      exp = now + ANDROID_ACTIVE_WINDOW_MS;
    }
    if (typeof exp !== "number" || exp <= now) return { entitlement: e, kind: "ignored", changed: false };
    const until = Math.max(e.until ?? 0, exp);
    return { entitlement: { ...e, until }, kind: "subscription", changed: until !== e.until };
  }
  if (p.productId === BOOST_TEN) {
    if (p.platform === "android" && p.purchaseState !== "purchased") return { entitlement: e, kind: "ignored", changed: false };
    const key = p.transactionId ?? p.id ?? p.purchaseToken ?? null;
    if (!key) return { entitlement: e, kind: "ignored", changed: false };
    const seen = e.credited ?? [];
    if (seen.includes(key)) return { entitlement: e, kind: "boost", changed: false };
    const qty = Math.min(10, Math.max(1, Math.floor(p.quantity ?? 1)));
    return {
      entitlement: { ...e, boosts: Math.max(0, e.boosts) + BOOST_BUILDS * qty, credited: [...seen, key].slice(-CREDITED_KEEP) },
      kind: "boost",
      changed: true,
    };
  }
  return { entitlement: e, kind: "ignored", changed: false };
}

export interface ActiveSubLike { productId: string; isActive?: boolean; expirationDateIOS?: number | null; purchaseTokenAndroid?: string | null; purchaseToken?: string | null }

/**
 * Applies a successful store query for active subscriptions. Authoritative: when the store answered
 * and shows none active, Pro ends. Boosts never expire and are left alone.
 */
export function applyActiveSubscriptions(e: Entitlement, subs: ActiveSubLike[], now = Date.now()): Entitlement {
  let until: number | null = null;
  for (const s of subs) {
    if (!(SUBSCRIPTION_SKUS as readonly string[]).includes(s.productId)) continue;
    if (s.isActive === false) continue;
    const exp = typeof s.expirationDateIOS === "number" ? s.expirationDateIOS : s.isActive && s.purchaseTokenAndroid ? now + ANDROID_ACTIVE_WINDOW_MS : null;
    if (typeof exp === "number" && exp > now) until = Math.max(until ?? 0, exp);
  }
  return { ...e, until };
}

export const spendBoost = (e: Entitlement): Entitlement => ({ ...e, boosts: Math.max(0, e.boosts - 1) });

export type PlanKind = "annual" | "monthly" | "boost";
export const kindOfSku = (sku: string): PlanKind | null =>
  sku === PLAN_ANNUAL ? "annual" : sku === PLAN_MONTHLY ? "monthly" : sku === BOOST_TEN ? "boost" : null;

/** The parts of a Google Play subscription offer that matter for choosing one. */
export interface OfferLike {
  offerTokenAndroid?: string | null;
  offerTagsAndroid?: string[] | null;
  type?: string;
  pricingPhasesAndroid?: { pricingPhaseList?: { priceAmountMicros?: string | number | null; billingPeriod?: string | null }[] | null } | null;
  paymentMode?: string | null;
  period?: { value?: number | null; unit?: string | null } | null;
  periodCount?: number | null;
}
export interface IosProductLike { introductoryPricePaymentModeIOS?: string | null; introductoryPriceSubscriptionPeriodIOS?: string | null; introductoryPriceNumberOfPeriodsIOS?: string | null; subscriptionOffers?: OfferLike[] | null }

/** An offer that starts with a free phase, which is how Google Play describes a free trial. */
export const hasFreeTrialPhase = (o: OfferLike): boolean => {
  const first = o.pricingPhasesAndroid?.pricingPhaseList?.[0]?.priceAmountMicros;
  return first !== undefined && first !== null && Number(first) === 0;
};

/**
 * Picks the Google Play offer to buy. Google only returns offers this account may take, so a free trial offer on the
 * annual plan appears only while the trial is still available to them. The annual plan takes the trial when it is
 * there; everything else takes the plain base plan offer.
 */
export function pickAndroidOffer(offers: OfferLike[], sku: string): { token: string; trial: boolean } | null {
  const withToken = offers.filter(o => !!o.offerTokenAndroid);
  if (sku === PLAN_ANNUAL) {
    const t = withToken.find(hasFreeTrialPhase);
    if (t) return { token: t.offerTokenAndroid as string, trial: true };
  }
  const base = withToken.find(o => o.type !== "introductory" && o.type !== "promotional" && !(o.offerTagsAndroid ?? []).length && !hasFreeTrialPhase(o)) ?? withToken.find(o => !hasFreeTrialPhase(o));
  return base ? { token: base.offerTokenAndroid as string, trial: false } : null;
}

/** Trial length only from the store offer itself (ISO 8601 billing period, P7D, P2W, P1M).
 * Null when the store did not say, and then no length is printed anywhere. */
export function trialLengthText(o: OfferLike | undefined): string | null {
  const phase = o?.pricingPhasesAndroid?.pricingPhaseList?.[0];
  if (!phase || Number(phase.priceAmountMicros) !== 0 || !phase.billingPeriod) return null;
  const m = /^P(\d+)([DWMY])$/.exec(phase.billingPeriod);
  if (!m) return null;
  const n = Number(m[1]); const unit = { D: "day", W: "week", M: "month", Y: "year" }[m[2] as "D"|"W"|"M"|"Y"];
  return `${n} ${unit}${n === 1 ? "" : "s"}`;
}

/** Apple trial length only from StoreKit fields. Null on any missing or malformed number. */
export function iosTrialLengthText(p: IosProductLike): string | null {
  const label = (n: number, unit: string | null | undefined) => {
    const u = String(unit ?? "").toLowerCase().replace(/s$/, "");
    return Number.isInteger(n) && n >= 1 && n <= 366 && ["day","week","month","year"].includes(u) ? `${n} ${u}${n === 1 ? "" : "s"}` : null;
  };
  const intro = (p.subscriptionOffers ?? []).find(o => o.type === "introductory");
  if (intro) {
    if (intro.paymentMode !== "free-trial" || !intro.period || !Number.isInteger(intro.period.value) || (intro.period.value as number) < 1 || !Number.isInteger(intro.periodCount) || (intro.periodCount as number) < 1) return null;
    return label((intro.period.value as number) * (intro.periodCount as number), intro.period.unit);
  }
  if (p.introductoryPricePaymentModeIOS !== "free-trial" || !/^[0-9]+$/.test(p.introductoryPriceNumberOfPeriodsIOS ?? "")) return null;
  return label(Number(p.introductoryPriceNumberOfPeriodsIOS), p.introductoryPriceSubscriptionPeriodIOS);
}
