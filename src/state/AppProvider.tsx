import * as Crypto from "expo-crypto";
import { PropsWithChildren, createContext, useContext, useEffect, useMemo, useSyncExternalStore } from "react";
import { Platform } from "react-native";
import { AppState, AppStore, Deps } from "../core/store";
import { appStorage } from "../lib/storage";
import { accountAuth } from "../services/account";
import { makeApi } from "../services/apiFactory";
import { activeSubscriptions, iapAvailable, listenForPurchases } from "../services/iap";
import { keychain } from "../services/keychain";
import { notifier } from "../services/notifications";
import { startTelemetry, track } from "../services/telemetry";

const sha256 = (s: string) => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, s);

function realDeps(): Deps {
  return {
    kv: appStorage,
    keychain: { get: k => keychain.get(k), set: (k, v) => keychain.set(k, v) },
    appString: { get: k => appStorage.getString(k), set: (k, v) => appStorage.setString(k, v) },
    api: makeApi(),
    sha256,
    now: () => Date.now(),
    newId: () => Crypto.randomUUID(),
    auth: accountAuth,
    notifier,
    track: (name, tag) => track(name, tag),
  };
}

const Ctx = createContext<AppStore | null>(null);

export function AppProvider({ children }: PropsWithChildren) {
  const store = useMemo(() => new AppStore(realDeps()), []);
  useEffect(() => {
    let off = () => undefined as void;
    (async () => {
      // Startup must never abort the app: every native call below fails soft into a signed out,
      // empty state (init) or simply skips the optional piece (store listener, Pro refresh).
      try { await startTelemetry(); } catch { /* analytics never blocks the app */ }
      try { await store.init(); } catch { /* init also guards itself; this is the last backstop */ }
      // Store check first, then the server check. The server check runs even when the store is unavailable or has
      // no active subscription, so a Boost only reinstall or a lapsed Pro with Boost left still gets its record back.
      let subs: Awaited<ReturnType<typeof activeSubscriptions>> = [];
      try {
        if (iapAvailable()) {
          off = listenForPurchases(p => store.recordPurchase(p), () => undefined);
          subs = await activeSubscriptions();
          await store.recordActiveSubscriptions(subs);
        }
      } catch { /* store unavailable or offline: the saved entitlement keeps working until its own end date */ }
      try { await store.verifyActiveSubscriptions(subs, Platform.OS); } catch { /* offline: nothing changes */ }
    })();
    return () => { off(); };
  }, [store]);
  return <Ctx.Provider value={store}>{children}</Ctx.Provider>;
}

export function useStore(): AppStore {
  const s = useContext(Ctx);
  if (!s) throw new Error("useStore outside AppProvider");
  return s;
}

export function useApp(): { store: AppStore; state: AppState; now: number } {
  const store = useStore();
  const state = useSyncExternalStore(store.subscribe, store.getState, store.getState);
  // The clock is read on every render on purpose: countdown labels and "due now" depend on it.
  // eslint-disable-next-line react-hooks/purity
  return { store, state, now: Date.now() };
}

export const IS_IOS = Platform.OS === "ios";
