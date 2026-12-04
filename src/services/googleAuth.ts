import { Platform } from "react-native";
import { AuthPort } from "../core/store";
import { tokenStale } from "../core/jwt";
import { keychain } from "./keychain";

const TOKEN_KEY = "cj.google.token";
const USER_KEY = "cj.google.user";

/**
 * The OAuth Web client ID from Google Cloud. It is a public identifier, not a secret. The build
 * workflow supplies it as EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID. Google puts it in the token's audience,
 * and the server checks that audience.
 */
export const GOOGLE_WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID ?? "";

type Gsi = typeof import("@react-native-google-signin/google-signin");
let loaded: Gsi | null = null;
let configured = false;
// Loaded only on Android. The library is not linked into iOS builds at all.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const gsi = (): Gsi => (loaded ??= require("@react-native-google-signin/google-signin") as Gsi);
function ready(): Gsi["GoogleSignin"] {
  const { GoogleSignin } = gsi();
  if (!configured) { GoogleSignin.configure({ webClientId: GOOGLE_WEB_CLIENT_ID }); configured = true; }
  return GoogleSignin;
}

const safe = async <T,>(fn: () => Promise<T>, fallback: T): Promise<T> => { try { return await fn(); } catch { return fallback; } };

export const googleSupported = () => Platform.OS === "android" && GOOGLE_WEB_CLIENT_ID.length > 0;

async function clear() {
  await safe(() => keychain.remove(TOKEN_KEY), undefined);
  await safe(() => keychain.remove(USER_KEY), undefined);
}

/**
 * Android's account: Google sign in. The Google ID token goes to the server as a Bearer header,
 * the same slot the Apple identity token fills on iOS. Google ID tokens last about an hour, so a
 * stale one is renewed silently when Google will do it.
 */
export const googleAuth: AuthPort & { getToken(): Promise<string | null> } = {
  supported: googleSupported,

  async current() {
    if (!googleSupported()) return null;
    const user = await safe(() => keychain.get(USER_KEY), null);
    return user ? { user } : null;
  },

  async signIn() {
    if (!googleSupported()) return null;
    try {
      const res = await ready().signIn();
      if (res.type !== "success" || !res.data.idToken) return null;
      await keychain.set(USER_KEY, res.data.user.id);
      await keychain.set(TOKEN_KEY, res.data.idToken);
      return { user: res.data.user.id };
    } catch {
      return null; // cancelled or failed
    }
  },

  async signOut() {
    await clear();
    if (googleSupported()) await safe(async () => { await ready().signOut(); }, undefined);
  },

  async getToken() {
    const token = await safe(() => keychain.get(TOKEN_KEY), null);
    if (!token) return null;
    if (!tokenStale(token, Date.now())) return token;
    if (!googleSupported()) return token;
    try {
      const G = ready();
      const silent = await G.signInSilently();
      const fresh = silent.type === "success" && silent.data.idToken ? silent.data.idToken : (await G.getTokens()).idToken;
      if (fresh) { await keychain.set(TOKEN_KEY, fresh); return fresh; }
    } catch {
      // Keep the stored token. The server will say if it is no longer good.
    }
    return token;
  },
};
