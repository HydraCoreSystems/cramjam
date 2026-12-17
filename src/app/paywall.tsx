import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Linking, Platform, Text, View } from "react-native";
import { Card } from "../components/Card";
import { SignIn, signInProvider } from "../components/SignIn";
import { Body, Btn, H1, Kicker, Label, Note, Screen, Spinner } from "../components/ui";
import { FREE_BUILDS_PER_MONTH, counterNow } from "../core/counter";
import { BOOST_BUILDS, BOOST_TEN, PLAN_ANNUAL, PLAN_MONTHLY, PRO_MONTHLY_BUILDS, isPro } from "../core/entitlement";
import { PRIVACY_URL, termsUrl } from "../core/links";
import { PaywallReason } from "../core/store";
import { restoreEverything } from "../core/restore";
import { StoreProduct, accountName, buy, iapAvailable, loadCatalog, restore, storeName } from "../services/iap";
import { useApp } from "../state/AppProvider";
import { C } from "../theme";

const HEAD: Record<PaywallReason, { title: string; body: string }> = {
  build: { title: "You've used this month's free Study Builds", body: "Your free Study Builds refill next month. Pro makes new study sets from any notes, all season, and a Finals Boost adds more right now. Everything you've already built stays free forever." },
  "pro-exhausted": { title: "You've used this month's builds", body: "A Finals Boost adds more Study Builds right now, and they never expire. Everything you've already built stays free." },
  course: { title: "Your two free courses are used", body: "Pro adds every class you take. Your two free courses refill when a new month starts. Reading a syllabus never uses a Study Build, and your courses stay yours." },
  mock: { title: "You've used this month's free mock exams", body: "Your free mock exams refill next month. Pro gives you as many timed mock exams as you want. Your report cards stay in your history." },
  "server-build-limit": { title: "You've reached this month's Study Build limit", body: `FinaleIt's server says this month's Study Builds on your account are used. Free includes ${FREE_BUILDS_PER_MONTH} Study Builds a month and Pro includes ${PRO_MONTHLY_BUILDS}. They refill when a new month starts. Everything you've already built stays yours.` },
  "server-ask-limit": { title: "You've reached this month's tutor asks", body: "FinaleIt's server says this month's tutor asks are used. They refill when a new month starts. Pro and a Finals Boost do not add tutor asks, so nothing here can raise this limit. Everything you've already built stays yours." },
};
const REASONS: readonly PaywallReason[] = ["build", "pro-exhausted", "course", "mock", "server-build-limit", "server-ask-limit"];
/** The reasons that stand on a device count, so the account must be known first. */
const needsAccount = (r: PaywallReason) => r === "build" || r === "pro-exhausted" || r === "server-build-limit" || r === "server-ask-limit";
/** These reasons stand on the free allowance, which an active plan already covers. */
const planCovers = (r: PaywallReason) => r === "build" || r === "course" || r === "mock";
/** The one heading an active plan gets, so no reason can tell Pro that a free allowance ran out. */
const PRO_ACTIVE = { title: "FinaleIt Pro", body: "Your FinaleIt Pro plan is active. It adds Study Builds every month, unlimited courses and unlimited timed mock exams. Nothing is charged unless you choose another plan." };
/** An allowlist, never a property test: a missing, unknown or prototype name such as "constructor" is a build reason. */
export const paywallReason = (raw: string | string[] | null | undefined): PaywallReason => {
  const one = Array.isArray(raw) ? raw[0] : raw;
  return REASONS.find(x => x === one) ?? "build";
};

/** The monthly Pro builds are the server's own number when it has reported one, so the screen never contradicts the limit that is enforced. */
const perksFor = (monthlyBuilds: number | null | undefined) => [`${monthlyBuilds ?? PRO_MONTHLY_BUILDS} Study Builds every month`, "Unlimited courses", "Unlimited timed mock exams"];

export default function Paywall() {
  const { reason } = useLocalSearchParams<{ reason?: string }>();
  const r = paywallReason(reason);
  const { store, state, now } = useApp();
  const [products, setProducts] = useState<StoreProduct[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [startBoosts] = useState(state.entitlement.boosts);
  const [startPro] = useState(isPro(state.entitlement, now));

  const load = useCallback(async () => {
    if (!iapAvailable()) { setProblem("platform"); return; }
    try { setProducts(await loadCatalog()); setProblem(null); } catch { setProblem("store"); }
  }, []);
  useEffect(() => {
    let live = true;
    void (async () => {
      if (!iapAvailable()) { if (live) setProblem("platform"); return; }
      try { const p = await loadCatalog(); if (live) setProducts(p); } catch { if (live) setProblem("store"); }
    })();
    return () => { live = false; };
  }, []);

  // A purchase or restore turns into the entitlement through the app's purchase listener.
  const nowPro = isPro(state.entitlement, now);
  const purchased = (nowPro && !startPro) || state.entitlement.boosts > startBoosts;
  const done = purchased;
  useEffect(() => {
    if (purchased) {
      const t = setTimeout(() => router.back(), 1400);
      return () => clearTimeout(t);
    }
  }, [purchased]);

  const pick = async (sku: string) => {
    setPending(sku); setMsg(null);
    try { await buy(sku); } catch { setMsg("The purchase didn't start. Nothing was charged."); }
    setPending(null);
  };

  const doRestore = async () => {
    setPending("restore"); setMsg(null);
    const r = await restoreEverything(store, restore, Platform.OS, storeName());
    setMsg(r.storeAnswered && r.server === "checked" && !store.isPro() && store.getState().entitlement.boosts === 0 ? "No active subscription or Boost pack was found for this " + accountName() + "." : r.message);
    setPending(null);
  };

  const find = (sku: string) => products?.find(p => p.sku === sku);
  // Only a local build limit can draw a Boost next: the gate spends the free or Pro allowance first, so after a
  // server refusal on an allowance this phone still shows, and for tutor asks, a Boost pack remedies nothing.
  const showBoost = r === "build" || r === "pro-exhausted";
  const askLimit = r === "server-ask-limit";
  // A phone count is not proof of a student's allowance. Until the account is known, this screen claims nothing
  // about the allowance and sells nothing: it offers the sign in control first, on every entry path.
  const signedIn = !!state.user;
  const accountFirst = !signedIn && needsAccount(r);
  // The catalog spinner and its failure words belong only where a card could actually appear. A screen that can
  // sell nothing (sign in first, a tutor ask limit, or Pro with no Boost on offer) must not imply prices are only
  // temporarily unavailable, because retrying can never reveal a remedy there.
  const offersPurchase = !done && !accountFirst && !askLimit && (!nowPro || showBoost);
  // This screen can also be opened on purpose (Settings, SEE PRO). In that case the free allowance is not used
  // up, so it must not say that it is. Pro gets its own honest heading before any free allowance words.
  const freeLeft = Math.max(0, FREE_BUILDS_PER_MONTH - counterNow(state.counter, now).builds);
  const boostsLeft = state.entitlement.boosts;
  const head = accountFirst
    ? { title: "Sign in first", body: "Your free Study Builds and your plan belong to your account. FinaleIt cannot show your plan, or sell you one, until it knows who you are." }
    : nowPro && planCovers(r)
      ? PRO_ACTIVE
      : r === "build" && freeLeft > 0
        ? { title: "FinaleIt Pro", body: `You still have ${freeLeft} free Study Build${freeLeft === 1 ? "" : "s"} left this month. Pro adds more Study Builds, unlimited courses and unlimited timed mock exams. Nothing is charged unless you choose a plan.` }
        : r === "server-build-limit" && nowPro && !startPro
          ? PRO_ACTIVE
          : r === "server-build-limit"
          ? { title: HEAD[r].title, body: nowPro
              ? `FinaleIt's server says this month's Pro Study Builds on your account are used. Pro includes ${state.serverLimits?.monthlyBuilds ?? PRO_MONTHLY_BUILDS} Study Builds a month, and they refill when a new month starts. Everything you've already built stays yours.`
              : `FinaleIt's server says this month's free Study Builds on your account are used. Free includes ${FREE_BUILDS_PER_MONTH} Study Builds a month and Pro includes ${state.serverLimits?.monthlyBuilds ?? PRO_MONTHLY_BUILDS}. Your free Study Builds refill when a new month starts. Everything you've already built stays yours.` }
          : HEAD[r];

  return (
    <Screen backLabel="NOT NOW">
      <Kicker>{accountFirst ? "YOUR PLAN" : "FINALEIT PRO"}</Kicker>
      <H1>{head.title}</H1>
      <Body>{head.body}</Body>
      {accountFirst ? <SignIn onDone={() => undefined} why={`Sign in with ${signInProvider()}. Your plan and your free Study Builds belong to your account.`} /> : null}
      {askLimit ? null : <View style={{ gap: 6 }}>{perksFor(state.serverLimits?.monthlyBuilds).map(p => <Text key={p} style={{ color: C.white, fontSize: 15 }}>✓  {p}</Text>)}</View>}
      {r === "build" && !nowPro && !accountFirst && freeLeft === 0 && boostsLeft > 0 ? <Note tone="info">{`You have ${boostsLeft} Boost build${boostsLeft === 1 ? "" : "s"} left, so your next Study Build is already covered.`}</Note> : null}

      {done ? <Note tone="good" title="YOU'RE IN">Thank you. Your purchase is active.</Note> : null}
      {offersPurchase && !products && !problem ? <Spinner /> : null}
      {offersPurchase && problem === "platform" ? <Note tone="warn" title="PURCHASES ARE ON IPHONE AND IPAD">Subscriptions and Boost packs are sold in the iOS app. Everything you've already built keeps working here.</Note> : null}
      {offersPurchase && problem === "store" ? (
        <>
          <Note tone="bad" title={"CAN'T REACH " + storeName().toUpperCase()}>Prices can't be shown and nothing can be bought right now. Nothing was charged. Check your connection and try again.</Note>
          <Btn label="TRY AGAIN" onPress={load} />
        </>
      ) : null}

      {products && !accountFirst && !askLimit ? (
        <>
          {/* Pro already covers these reasons, so no plan, price or purchase button is shown to it. */}
          {!nowPro ? [PLAN_ANNUAL, PLAN_MONTHLY].map(sku => {
            const p = find(sku);
            if (!p) return null;
            const annual = sku === PLAN_ANNUAL;
            return (
              <Card key={sku} title={annual ? "ANNUAL" : "MONTHLY"} accent={annual ? C.yellow : C.violet}>
                <Text style={{ color: C.white, fontSize: 30, fontWeight: "900" }}>{p.price}<Text style={{ fontSize: 15, color: C.lavender }}>{annual ? " per year" : " per month"}</Text></Text>
                {annual && p.trial ? <Text style={{ color: C.green, fontWeight: "900" }}>{p.trialLength ? `FREE TRIAL: ${p.trialLength.toUpperCase()}` : "A FREE TRIAL IS INCLUDED. THE STORE SHOWS ITS LENGTH WHEN YOU CONFIRM."}</Text> : null}
                <Btn label={annual && p.trial ? "START FREE TRIAL" : "CHOOSE " + (annual ? "ANNUAL" : "MONTHLY")} kind={annual ? "primary" : "violet"} busy={pending === sku} disabled={!!pending || done} onPress={() => pick(sku)} />
              </Card>
            );
          }) : null}
          {showBoost && find(BOOST_TEN) ? (
            <Card title="FINALS BOOST" accent={C.green}>
              <Text style={{ color: C.white, fontSize: 26, fontWeight: "900" }}>{find(BOOST_TEN)!.price}</Text>
              <Body>{BOOST_BUILDS} extra Study Builds that never expire. It works on the free plan or on Pro.</Body>
              <Btn kind="green" label="GET A BOOST PACK" busy={pending === BOOST_TEN} disabled={!!pending || done} onPress={() => pick(BOOST_TEN)} />
            </Card>
          ) : null}
        </>
      ) : null}

      {msg ? <Note tone="info">{msg}</Note> : null}
      {iapAvailable() && !accountFirst ? <Btn kind="ghost" label="RESTORE PURCHASES" busy={pending === "restore"} disabled={!!pending} onPress={doRestore} /> : null}
      {state.serverLimits ? <Body>{`Monthly server limits, as FinaleIt's server reports them: ${state.serverLimits.monthlySyllabuses} syllabus readings, ${state.serverLimits.monthlyAsks} tutor asks, and ${state.serverLimits.monthlyTranscribeCeiling} transcription minutes at most on any plan. They refill each month.`}</Body> : null}
      <Label>SUBSCRIPTION TERMS</Label>
      <Body>Subscriptions renew automatically unless cancelled at least 24 hours before the end of the current period. {Platform.OS === "android" ? "Payment is charged to your Google Play account. Manage or cancel any time in Google Play, under Payments and subscriptions." : "Payment is charged to your Apple ID. Manage or cancel any time in Settings, then Apple ID, then Subscriptions."} Studying material you've already built is always free.</Body>
      {termsUrl(Platform.OS) ? <Btn small kind="ghost" label="TERMS OF USE" onPress={() => void Linking.openURL(termsUrl(Platform.OS)!)} /> : null}
      <Btn small kind="ghost" label="PRIVACY POLICY" onPress={() => void Linking.openURL(PRIVACY_URL)} />
    </Screen>
  );
}
