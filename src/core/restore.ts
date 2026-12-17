import type { ActiveSubLike } from "./entitlement";
import type { AppStore } from "./store";

export interface RestoreOutcome {
  /** Whether the store (Apple or Google) answered. */
  storeAnswered: boolean;
  /** What the server check came back as. */
  server: "checked" | "offline" | "signed-out";
  /** Plain words for the student. */
  message: string;
}

/**
 * Restore asks the store and Finale's server independently. A store that is slow, signed out or throwing never stops
 * the server's record (Boost packs, Pro dates) from being read, and a server that is down never discards what the
 * store said. Both answers are told to the student in plain words.
 */
export async function restoreEverything(store: AppStore, fetchSubs: () => Promise<ActiveSubLike[]>, platform: string, storeName: string): Promise<RestoreOutcome> {
  let subs: ActiveSubLike[] = [];
  let storeAnswered = true;
  // Found means the entitlement code actually granted Pro from the store answer, never a bare row count: the
  // store can hand back inactive, expired, unknown or tokenless rows, and none of those is a restored plan.
  // Recording the answer is authoritative for Pro, so reading Pro right after it cannot leak an older plan in.
  let found = false;
  try { subs = await fetchSubs(); await store.recordActiveSubscriptions(subs); found = store.isPro(); } catch { storeAnswered = false; subs = []; }
  let server: RestoreOutcome["server"];
  try { server = await store.verifyActiveSubscriptions(subs, platform); } catch { server = "offline"; }
  const message = storeAnswered
    ? server === "checked" ? `Your purchases were checked with ${storeName} and FinaleIt's server.`
      : server === "signed-out" ? (found
        ? `Your subscription was restored from ${storeName}. Sign in to bring back Boost packs you bought, because FinaleIt keeps those with your account.`
        : `${storeName} found no subscription on this phone. Sign in to bring back Boost packs you bought, because FinaleIt keeps those with your account.`)
      : (found
        ? `Your subscription was restored from ${storeName}, but FinaleIt's server could not be reached to check Boost packs. Try again when you are online.`
        : `${storeName} found no subscription on this phone, and FinaleIt's server could not be reached to check Boost packs. Try again when you are online.`)
    : server === "checked" ? `${storeName} did not answer, so a subscription could not be restored from it. FinaleIt's server was checked and your Boost packs are up to date.`
      : server === "signed-out" ? `${storeName} did not answer and you are not signed in. Try again in a moment, and sign in to bring back Boost packs.`
      : `Neither ${storeName} nor FinaleIt's server could be reached. Nothing changed. Try again in a moment.`;
  return { storeAnswered, server, message };
}
