import { generateKeyPairSync, sign } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { AuthError, IdentityConfig, _resetKeyCache, verifyIdentity } from "./identity";
import { handleDeleteAccount } from "./account";

const NOW = 1_800_000_000_000;
const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const other = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwkOf = (k: typeof publicKey, kid: string) => ({ ...(k.export({ format: "jwk" }) as object), kid, alg: "RS256", use: "sig" });
const b = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");

function token(claims: object, opts: { kid?: string; key?: typeof privateKey } = {}) {
  const head = b({ alg: "RS256", kid: opts.kid ?? "k1" });
  const body = b(claims);
  const sig = sign("RSA-SHA256", Buffer.from(`${head}.${body}`), opts.key ?? privateKey).toString("base64url");
  return `${head}.${body}.${sig}`;
}
const good = (iss: string, aud: string) => ({ iss, aud, sub: "123", iat: NOW / 1000 - 10, exp: NOW / 1000 + 3000 });
let fetches: string[] = [];
const cfg = (keys = [jwkOf(publicKey, "k1")]): IdentityConfig => ({
  appleAudience: "com.gatheringmoss.cramjam",
  googleAudience: "web-123.apps.googleusercontent.com",
  now: () => NOW,
  fetchImpl: (async (url: string) => { fetches.push(url); return new Response(JSON.stringify({ keys })); }) as unknown as typeof fetch,
});
beforeEach(() => { _resetKeyCache(); fetches = []; });

describe("Google ID tokens", () => {
  it("accepts a Google token for the Web client ID, as google:<sub>", async () => {
    const id = await verifyIdentity(token(good("https://accounts.google.com", "web-123.apps.googleusercontent.com")), cfg());
    expect(id).toEqual({ provider: "google", subject: "123", key: "google:123" });
  });
  it("accepts the bare accounts.google.com issuer", async () => {
    await expect(verifyIdentity(token(good("accounts.google.com", "web-123.apps.googleusercontent.com")), cfg())).resolves.toBeTruthy();
  });
  it("rejects the wrong audience, an expired token, a bad signature and an unknown issuer", async () => {
    await expect(verifyIdentity(token(good("https://accounts.google.com", "someone-else")), cfg())).rejects.toThrow("Wrong audience");
    await expect(verifyIdentity(token({ ...good("https://accounts.google.com", "web-123.apps.googleusercontent.com"), exp: NOW / 1000 - 3600 }), cfg())).rejects.toThrow("expired");
    await expect(verifyIdentity(token(good("https://accounts.google.com", "web-123.apps.googleusercontent.com"), { key: other.privateKey }), cfg())).rejects.toThrow("Bad signature");
    await expect(verifyIdentity(token(good("https://evil.example", "web-123.apps.googleusercontent.com")), cfg())).rejects.toThrow("Unknown issuer");
  });
  it("refreshes the key list once when the key ID is new", async () => {
    const c = cfg([jwkOf(publicKey, "k2")]);
    await expect(verifyIdentity(token(good("https://accounts.google.com", "web-123.apps.googleusercontent.com"), { kid: "k2" }), c)).resolves.toBeTruthy();
    expect(fetches.length).toBe(1);
  });
  it("still accepts Apple tokens, kept as apple:<sub> so the two accounts stay separate", async () => {
    const id = await verifyIdentity(token(good("https://appleid.apple.com", "com.gatheringmoss.cramjam")), cfg());
    expect(id.key).toBe("apple:123");
  });
  it("says so when Google sign in is not configured", async () => {
    await expect(verifyIdentity(token(good("https://accounts.google.com", "x")), { ...cfg(), googleAudience: "" })).rejects.toBeInstanceOf(AuthError);
  });
});

describe("DELETE /v1/account", () => {
  const del = (t?: string, method = "DELETE") => new Request("https://x/v1/account", { method, headers: t ? { Authorization: `Bearer ${t}` } : {} });
  const goodTok = () => token(good("https://accounts.google.com", "web-123.apps.googleusercontent.com"));
  it("deletes the account for the verified key and answers 204", async () => {
    const seen: string[] = [];
    const r = await handleDeleteAccount(del(goodTok()), cfg(), { deleteAccount: async k => { seen.push(k); return true; } });
    expect(r.status).toBe(204);
    expect(seen).toEqual(["google:123"]);
  });
  it("answers 204 again when there was nothing left to delete", async () => {
    expect((await handleDeleteAccount(del(goodTok()), cfg(), { deleteAccount: async () => false })).status).toBe(204);
  });
  it("answers 401 without deleting for a missing or bad token", async () => {
    let called = false;
    const store = { deleteAccount: async () => { called = true; return true; } };
    expect((await handleDeleteAccount(del(), cfg(), store)).status).toBe(401);
    expect((await handleDeleteAccount(del("a.b.c"), cfg(), store)).status).toBe(401);
    expect(called).toBe(false);
  });
  it("answers 500 when the delete itself fails, and 405 for other methods", async () => {
    expect((await handleDeleteAccount(del(goodTok()), cfg(), { deleteAccount: async () => { throw new Error("db"); } })).status).toBe(500);
    expect((await handleDeleteAccount(del(goodTok(), "POST"), cfg(), { deleteAccount: async () => true })).status).toBe(405);
  });
});
