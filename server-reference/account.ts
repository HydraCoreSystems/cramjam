/**
 * REFERENCE ONLY. DELETE /v1/account for the CramJam server. Wire `store` to whatever the server
 * keeps per student (quota counters, rate limit records, logs keyed by account). The server's
 * data model was not visible when this was written, so the store is an interface, not a guess.
 *
 * Behavior the app relies on:
 *   204 on success, and 204 again if the account is already gone (the call is idempotent)
 *   401 for a missing, bad or expired token (the app tells the student to sign in again)
 *   500 only if the delete itself fails; the app then deletes nothing locally
 */
import { AuthError, IdentityConfig, identityOf } from "./identity";

export interface AccountStore {
  /** Removes every record held for this account key. Resolves true if there was something to remove. Throws on failure. */
  deleteAccount(accountKey: string): Promise<boolean>;
}

export async function handleDeleteAccount(req: Request, cfg: IdentityConfig, store: AccountStore): Promise<Response> {
  if (req.method !== "DELETE") return new Response(null, { status: 405, headers: { Allow: "DELETE" } });
  let key: string;
  try { key = (await identityOf(req, cfg)).key; }
  catch (e) {
    if (e instanceof AuthError) return new Response(JSON.stringify({ error: "unauthorized" }), { status: 401, headers: { "Content-Type": "application/json" } });
    return new Response(JSON.stringify({ error: "server" }), { status: 500, headers: { "Content-Type": "application/json" } });
  }
  try { await store.deleteAccount(key); }
  catch { return new Response(JSON.stringify({ error: "delete_failed" }), { status: 500, headers: { "Content-Type": "application/json" } }); }
  return new Response(null, { status: 204 });
}

/*
 * Vercel wiring, api/v1/account.ts:
 *   export const DELETE = (req: Request) => handleDeleteAccount(req, {
 *     appleAudience: process.env.APPLE_AUDIENCE!,        // com.gatheringmoss.cramjam
 *     googleAudience: process.env.GOOGLE_WEB_CLIENT_ID!, // same ID as the app's repository variable
 *   }, myAccountStore);
 * And replace the existing auth check on /v1/build, /v1/syllabus and /v1/ask with identityOf(req, cfg).
 */
