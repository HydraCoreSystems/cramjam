/**
 * REFERENCE ONLY. Drop-in token verification for the CramJam server (Vercel functions, Web standard
 * Request and Response, Node 20+, no dependencies). Written without access to the live server code,
 * so wire it in by hand. It is not imported by the app.
 *
 * Accepts the two identity tokens the app sends as `Authorization: Bearer <token>`:
 *   Apple:  iss https://appleid.apple.com,  aud = the iOS bundle ID
 *   Google: iss https://accounts.google.com (or accounts.google.com), aud = the OAuth Web client ID
 * Accounts stay separate across platforms (Phil's ruling): the account key is "apple:<sub>" or "google:<sub>".
 */
import { createPublicKey, verify as cryptoVerify, KeyObject } from "node:crypto";

export interface IdentityConfig {
  appleAudience: string;        // com.gatheringmoss.cramjam
  googleAudience: string;       // GOOGLE_WEB_CLIENT_ID, the OAuth Web client ID
  fetchImpl?: typeof fetch;
  now?: () => number;           // ms
  clockSkewSec?: number;
}
export interface Identity { provider: "apple" | "google"; subject: string; key: string }
export class AuthError extends Error {}

const APPLE_ISS = "https://appleid.apple.com";
const GOOGLE_ISS = ["https://accounts.google.com", "accounts.google.com"];
const JWKS_URL = { apple: "https://appleid.apple.com/auth/keys", google: "https://www.googleapis.com/oauth2/v3/certs" } as const;

interface Jwk { kid: string; kty: string; n?: string; e?: string; alg?: string; use?: string }
const cache: Record<string, { at: number; keys: Jwk[] }> = {};
const CACHE_MS = 60 * 60 * 1000;

const b64u = (s: string) => Buffer.from(s, "base64url");
const parse = <T,>(s: string): T => JSON.parse(b64u(s).toString("utf8")) as T;

async function keysFor(provider: "apple" | "google", cfg: IdentityConfig, force = false): Promise<Jwk[]> {
  const now = (cfg.now ?? Date.now)();
  const hit = cache[provider];
  if (!force && hit && now - hit.at < CACHE_MS) return hit.keys;
  const res = await (cfg.fetchImpl ?? fetch)(JWKS_URL[provider]);
  if (!res.ok) throw new AuthError(`Could not load ${provider} signing keys`);
  const body = (await res.json()) as { keys?: Jwk[] };
  cache[provider] = { at: now, keys: body.keys ?? [] };
  return cache[provider].keys;
}
export const _resetKeyCache = () => { for (const k of Object.keys(cache)) delete cache[k]; };

/** Verifies an Apple or Google ID token and returns who it is. Throws AuthError on anything wrong. */
export async function verifyIdentity(token: string, cfg: IdentityConfig): Promise<Identity> {
  const parts = token.split(".");
  if (parts.length !== 3) throw new AuthError("Malformed token");
  let header: { alg?: string; kid?: string };
  let claims: { iss?: string; aud?: string | string[]; sub?: string; exp?: number; iat?: number };
  try { header = parse(parts[0]); claims = parse(parts[1]); } catch { throw new AuthError("Malformed token"); }
  if (header.alg !== "RS256" || !header.kid) throw new AuthError("Unsupported token");

  const provider: "apple" | "google" | null =
    claims.iss === APPLE_ISS ? "apple" : GOOGLE_ISS.includes(claims.iss ?? "") ? "google" : null;
  if (!provider) throw new AuthError("Unknown issuer");
  const audience = provider === "apple" ? cfg.appleAudience : cfg.googleAudience;
  if (!audience) throw new AuthError(`${provider} sign in is not configured on the server`);
  const auds = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!auds.includes(audience)) throw new AuthError("Wrong audience");
  if (!claims.sub) throw new AuthError("No subject");
  const nowSec = Math.floor((cfg.now ?? Date.now)() / 1000);
  const skew = cfg.clockSkewSec ?? 60;
  if (typeof claims.exp !== "number" || claims.exp + skew < nowSec) throw new AuthError("Token expired");
  if (typeof claims.iat === "number" && claims.iat - skew > nowSec) throw new AuthError("Token issued in the future");

  let jwk = (await keysFor(provider, cfg)).find(k => k.kid === header.kid);
  if (!jwk) jwk = (await keysFor(provider, cfg, true)).find(k => k.kid === header.kid); // key rotation
  if (!jwk || jwk.kty !== "RSA") throw new AuthError("Unknown signing key");
  const pub: KeyObject = createPublicKey({ key: jwk as never, format: "jwk" });
  const ok = cryptoVerify("RSA-SHA256", Buffer.from(`${parts[0]}.${parts[1]}`), pub, b64u(parts[2]));
  if (!ok) throw new AuthError("Bad signature");
  return { provider, subject: claims.sub, key: `${provider}:${claims.sub}` };
}

/** Pulls the Bearer token off a request and verifies it. */
export async function identityOf(req: Request, cfg: IdentityConfig): Promise<Identity> {
  const h = req.headers.get("authorization") ?? "";
  const m = /^Bearer (.+)$/.exec(h);
  if (!m) throw new AuthError("Missing bearer token");
  return verifyIdentity(m[1], cfg);
}
