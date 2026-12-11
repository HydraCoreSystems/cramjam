import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Linking, Platform, Text, View } from "react-native";
import { Card } from "../components/Card";
import { Body, Btn, H1, Kicker, Label, Note, Screen, Spinner } from "../components/ui";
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
  "server-limit": { title: "You've reached an allowance", body: "Your allowance for now is used. Pro raises it, and a Finals Boost adds Study Builds that never expire." },
};
/** The monthly Pro builds are the server's own number when it has reported one, so the screen never contradicts the limit that is enforced. */
const perksFor = (monthlyBuilds: number | null | undefined) => [`${monthlyBuilds ?? PRO_MONTHLY_BUILDS} Study Builds every month`, "Unlimited courses", "Unlimited timed mock exams"];

export default function Paywall() {
  const { reason } = useLocalSearchParams<{ reason?: string }>();
  const r = (reason && reason in HEAD ? reason : "build") as PaywallReason;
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
  const showBoost = r === "build" || r === "pro-exhausted" || r === "server-limit";
  const head = HEAD[r];

  return (
    <Screen backLabel="NOT NOW">
      <Kicker>FINALE PRO</Kicker>
      <H1>{head.title}</H1>
      <Body>{head.body}</Body>
      <View style={{ gap: 6 }}>{perksFor(state.serverLimits?.monthlyBuilds).map(p => <Text key={p} style={{ color: C.white, fontSize: 15 }}>✓  {p}</Text>)}</View>

      {done ? <Note tone="good" title="YOU'RE IN">Thank you. Your purchase is active.</Note> : null}
      {!products && !problem ? <Spinner /> : null}
      {problem === "platform" ? <Note tone="warn" title="PURCHASES ARE ON IPHONE AND IPAD">Subscriptions and Boost packs are sold in the iOS app. Everything you've already built keeps working here.</Note> : null}
      {problem === "store" ? (
        <>
          <Note tone="bad" title={"CAN'T REACH " + storeName().toUpperCase()}>Prices can't be shown and nothing can be bought right now. Nothing was charged. Check your connection and try again.</Note>
          <Btn label="TRY AGAIN" onPress={load} />
        </>
      ) : null}

      {products ? (
        <>
          {[PLAN_ANNUAL, PLAN_MONTHLY].map(sku => {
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
          })}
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
      {iapAvailable() ? <Btn kind="ghost" label="RESTORE PURCHASES" busy={pending === "restore"} disabled={!!pending} onPress={doRestore} /> : null}
      {state.serverLimits ? <Body>{`Monthly server limits, as Finale's server reports them: ${state.serverLimits.monthlySyllabuses} syllabus readings, ${state.serverLimits.monthlyAsks} tutor asks, and ${state.serverLimits.monthlyTranscribeCeiling} transcription minutes at most on any plan. They refill each month.`}</Body> : null}
      <Label>SUBSCRIPTION TERMS</Label>
      <Body>Subscriptions renew automatically unless cancelled at least 24 hours before the end of the current period. {Platform.OS === "android" ? "Payment is charged to your Google Play account. Manage or cancel any time in Google Play, under Payments and subscriptions." : "Payment is charged to your Apple ID. Manage or cancel any time in Settings, then Apple ID, then Subscriptions."} Studying material you've already built is always free.</Body>
      {termsUrl(Platform.OS) ? <Btn small kind="ghost" label="TERMS OF USE" onPress={() => void Linking.openURL(termsUrl(Platform.OS)!)} /> : null}
      <Btn small kind="ghost" label="PRIVACY POLICY" onPress={() => void Linking.openURL(PRIVACY_URL)} />
    </Screen>
  );
}
