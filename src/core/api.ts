import { SourcePointer } from "./study";
import { normalizePointer } from "./build";

/** "rejected" is a 400, 409, 413 or 422: the server refused this input and sent plain words saying why (carried in message). A 409 is a job already running for this account, so it never earns a "nothing was spent" promise. */
export type ApiErrorKind = "unreachable" | "unauthorized" | "limit" | "server" | "bad-response" | "rejected";

export class ApiError extends Error {
  constructor(public kind: ApiErrorKind, message: string, public status?: number) {
    super(message);
  }
}

/** `source` is where the app drew the build from: the monthly free allowance, a Pro plan, or a Finals Boost. */
export interface BuildRequest { requestId?: string; fingerprint: string; text: string; courseName: string; /** The class's own id, so two classes with the same name never share a set. */ courseId?: string | null; examDate: string | null; source?: "free" | "pro" | "boost" }
export type BuildReceipt =
  | { source: "free" | "pro" | "boost"; counted: true }
  | { source: null; counted: false };

export function buildReceipt(raw: unknown, requestId: string): BuildReceipt | null {
  const receipt = (raw as { receipt?: { requestId?: unknown; source?: unknown; counted?: unknown; replayed?: unknown } } | null)?.receipt;
  if (receipt?.requestId !== requestId || typeof receipt.replayed !== "boolean") return null;
  const { source, counted } = receipt;
  if (counted === true && (source === "free" || source === "pro" || source === "boost")) return { source, counted };
  return counted === false && source === null ? { source, counted } : null;
}

export type AskMode = "teachback" | "tutor" | "simpler";
export interface AskRequest { mode: AskMode; question: string; chunks: string[] }
export interface AskResponse { answer: string; sourcePointers: SourcePointer[] }

export interface UploadTicket { uploadUrl: string; pathname: string }
export interface ExtractResult { text: string; kind: "pdf" | "pptx"; units: number; reason?: "scanned" | "unreadable" }
export interface TranscribeRequest { pathname: string; filename: string; durationSeconds: number; tier: "free" | "pro" }
export interface TranscribeResult { text: string; durationSeconds: number }

/** What the server holds for this account after checking purchases with Google Play or the App Store. */
export interface ServerEntitlement {
  tier: "free" | "pro"; until: number | null; boostLeft: number;
  /** Study Builds this account paid from Pro this month on the server. Null from an older server. */
  proBuildsThisMonth?: number | null;
  /** The month the server counted in, as YYYY-MM in UTC. Null from an older server. */
  month?: string | null;
  /** Whether free accounts can read recordings. Null from an older server (treated as not known). */
  freeAudio?: boolean | null;
  limits?: { monthlyBuilds: number; monthlySyllabuses: number; monthlyAsks: number; monthlyTranscribeCeiling: number } | null;
}
export interface PurchaseClaim { platform: "google" | "apple"; productId: string; token: string }

export interface Api {
  /** POST /v1/entitlement. The server checks the purchase with the store and answers what the account now holds. */
  verifyPurchase(req: PurchaseClaim): Promise<ServerEntitlement>;
  /** GET /v1/entitlement. What the server currently holds for this account. */
  getEntitlement(): Promise<ServerEntitlement>;
  /** POST /v1/upload. A short lived signed address to upload one file to. Spends nothing. */
  requestUpload(req: { kind: "document" | "audio"; filename: string; size: number }): Promise<UploadTicket>;
  /** PUT of the file bytes straight to the signed address, not to the Finale server. */
  putUpload(uploadUrl: string, bytes: Uint8Array, contentType: string): Promise<void>;
  /** POST /v1/extract. Text out of an uploaded PDF or slide deck. Spends nothing. */
  extract(req: { pathname: string; filename: string }): Promise<ExtractResult>;
  /** POST /v1/transcribe. Text out of an uploaded recording. Counts minutes, never a Study Build. */
  transcribe(req: TranscribeRequest): Promise<TranscribeResult>;
  /** POST /v1/build. One call per Study Build. Returns the raw object; normalizeBuild validates it. */
  build(req: BuildRequest): Promise<unknown>;
  /** POST /v1/syllabus. Returns the raw object; mapSyllabusResponse validates it. */
  syllabus(text: string): Promise<unknown>;
  /** POST /v1/ask. */
  ask(req: AskRequest): Promise<AskResponse>;
  /** DELETE /v1/account. Removes the signed in student's account and everything the server holds for it. 404 counts as done. */
  deleteAccount(): Promise<void>;
}

export interface ApiOptions {
  base: string;
  getToken: () => Promise<string | null>;
  fetchImpl?: typeof fetch;
  timeoutMs?: { build: number; syllabus: number; ask: number; account?: number; upload?: number; extract?: number; transcribe?: number };
}

// The server allows its provider 100 seconds for a build, a syllabus and an ask alike, so the phone must wait
// longer than that on all three: hanging up at 60 seconds left the server finishing, and counting, a job the
// student was told had failed. Transcription keeps its longer window. Function limits are the server desk's record.
const DEFAULT_TIMEOUT: { build: number; syllabus: number; ask: number; account?: number; upload?: number; extract?: number; transcribe?: number } = { build: 120_000, syllabus: 120_000, ask: 120_000, account: 30_000, upload: 300_000, extract: 60_000, transcribe: 300_000 };

export function createApi(opts: ApiOptions): Api {
  const f: typeof fetch = opts.fetchImpl ?? ((...a) => fetch(...a));
  const timeouts = opts.timeoutMs ?? DEFAULT_TIMEOUT;

  async function post(path: string, body: unknown, timeoutMs: number, method: "POST" | "DELETE" | "GET" = "POST", okEmpty = false): Promise<unknown> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let res: Response;
    try {
      const token = await opts.getToken();
      res = await f(`${opts.base}${path}`, {
        method,
        headers: { "Content-Type": "application/json", Accept: "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        ...(method === "POST" ? { body: JSON.stringify(body) } : {}),
        signal: controller.signal,
      });
    } catch (e) {
      const aborted = (e as { name?: string })?.name === "AbortError";
      throw new ApiError("unreachable", aborted ? "The server took too long to answer." : "The server could not be reached.");
    } finally {
      clearTimeout(timer);
    }
    if (res.status === 401 || res.status === 403) throw new ApiError("unauthorized", "Sign in again to continue.", res.status);
    if (res.status === 402 || res.status === 429) throw new ApiError("limit", "An allowance has been reached.", res.status);
    if (res.status === 400 || res.status === 413 || res.status === 409 || res.status === 422) {
      const said = (await res.json().catch(() => null)) as { error?: unknown } | null;
      throw new ApiError("rejected", typeof said?.error === "string" && said.error ? said.error : "The server could not accept that input.", res.status);
    }
    if (okEmpty && res.status === 404) return null;
    if (!res.ok) throw new ApiError("server", `The server had a problem (${res.status}).`, res.status);
    if (okEmpty) return null;
    try {
      return await res.json();
    } catch {
      throw new ApiError("bad-response", "The server sent back something FinaleIt could not read.", res.status);
    }
  }

  const entitlementOf = (raw: unknown): ServerEntitlement => {
    const r = raw as { tier?: unknown; until?: unknown; boostLeft?: unknown; proBuildsThisMonth?: unknown; month?: unknown; freeAudio?: unknown; limits?: unknown } | null;
    if ((r?.tier !== "free" && r?.tier !== "pro") || typeof r.boostLeft !== "number") throw new ApiError("bad-response", "The server sent back something FinaleIt could not read.");
    return { tier: r.tier, until: typeof r.until === "number" ? r.until : null, boostLeft: Math.max(0, Math.floor(r.boostLeft)),
      proBuildsThisMonth: typeof r.proBuildsThisMonth === "number" && r.proBuildsThisMonth >= 0 ? Math.floor(r.proBuildsThisMonth) : null,
      month: typeof r.month === "string" && /^\d{4}-\d{2}$/.test(r.month) ? r.month : null,
      freeAudio: typeof r.freeAudio === "boolean" ? r.freeAudio : null,
      limits: (() => { const l = r.limits as Record<string, unknown> | null; const ks = ["monthlyBuilds","monthlySyllabuses","monthlyAsks","monthlyTranscribeCeiling"] as const;
        return l && ks.every(k => typeof l[k] === "number" && (l[k] as number) > 0) ? Object.fromEntries(ks.map(k => [k, l[k]])) as ServerEntitlement["limits"] : null; })() };
  };

  return {
    verifyPurchase: async req => entitlementOf(await post("/v1/entitlement", req, timeouts.account ?? 30_000)),
    getEntitlement: async () => entitlementOf(await post("/v1/entitlement", undefined, timeouts.account ?? 30_000, "GET")),
    requestUpload: async req => {
      const raw = (await post("/v1/upload", req, timeouts.upload ?? 300_000)) as { uploadUrl?: unknown; pathname?: unknown } | null;
      if (typeof raw?.uploadUrl !== "string" || typeof raw?.pathname !== "string") throw new ApiError("bad-response", "The upload address came back empty.");
      return { uploadUrl: raw.uploadUrl, pathname: raw.pathname };
    },
    async putUpload(uploadUrl, bytes, contentType) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeouts.upload ?? 300_000);
      try {
        const res = await f(uploadUrl, { method: "PUT", headers: { "Content-Type": contentType }, body: bytes as unknown as BodyInit, signal: controller.signal });
        if (!res.ok) throw new ApiError("server", `The upload was refused (${res.status}).`, res.status);
      } catch (e) {
        if (e instanceof ApiError) throw e;
        throw new ApiError("unreachable", "The file could not be sent.");
      } finally {
        clearTimeout(timer);
      }
    },
    extract: async req => {
      const raw = (await post("/v1/extract", req, timeouts.extract ?? 60_000)) as Partial<ExtractResult> | null;
      const kind = raw?.kind === "pdf" || raw?.kind === "pptx" ? raw.kind : null;
      if (!kind || typeof raw?.text !== "string" || typeof raw?.units !== "number") throw new ApiError("bad-response", "The file reader answered with something unreadable.");
      return { text: raw.text, kind, units: raw.units, ...(raw.reason === "scanned" || raw.reason === "unreadable" ? { reason: raw.reason } : {}) };
    },
    transcribe: async req => {
      const raw = (await post("/v1/transcribe", req, timeouts.transcribe ?? 300_000)) as { text?: unknown; durationSeconds?: unknown } | null;
      if (typeof raw?.text !== "string" || !raw.text.trim()) throw new ApiError("bad-response", "The transcript came back empty.");
      return { text: raw.text, durationSeconds: typeof raw.durationSeconds === "number" ? raw.durationSeconds : req.durationSeconds };
    },
    build: req => post("/v1/build", req, timeouts.build),
    syllabus: text => post("/v1/syllabus", { text }, timeouts.syllabus),
    async deleteAccount() { await post("/v1/account", undefined, timeouts.account ?? 30_000, "DELETE", true); },
    async ask(req) {
      const raw = (await post("/v1/ask", req, timeouts.ask)) as { answer?: unknown; sourcePointers?: unknown } | null;
      const answer = typeof raw?.answer === "string" ? raw.answer.trim() : "";
      if (!answer) throw new ApiError("bad-response", "The answer came back empty.");
      const list = Array.isArray(raw?.sourcePointers) ? raw.sourcePointers : [];
      return { answer, sourcePointers: list.map(normalizePointer).filter((p): p is SourcePointer => !!p) };
    },
  };
}

/**
 * Plain words for the student. "Nothing was spent" is only printed where it is proved: a refusal before any work,
 * or a failure before the study set was made. A build whose answer never reached the phone is different: the
 * server may have finished it, so those messages say what is true. Asking again returns the same set and counts once.
 */
export function describeApiError(e: unknown, what: "build" | "syllabus" | "ask" | "account" | "extract" | "transcribe"): string {
  if (what === "build") {
    const retry = "FinaleIt can't tell whether this Study Build was counted. Try again within 7 days with the material, class and exam date unchanged. After 7 days a retry may count as a new build.";
    if (e instanceof ApiError && e.kind === "rejected") {
      return e.status === 409 ? `${e.message} ${retry}` : e.message;
    }
    if (e instanceof ApiError && (e.kind === "limit" || e.kind === "unauthorized")) return e.message;
    const detail = e instanceof ApiError && e.kind === "bad-response"
      ? "FinaleIt couldn't confirm the study set. The server must support build receipts."
      : "FinaleIt didn't get a confirmed answer from the server.";
    return `${detail} ${retry}`;
  }
  if (e instanceof ApiError && e.kind === "rejected" && e.status === 409 && what !== "account") {
    return `${e.message} Try again in a moment.`;
  }
  if (e instanceof ApiError && e.kind === "rejected" && what !== "account") return /nothing was (uploaded or )?spent/i.test(e.message) ? e.message : `${e.message} Nothing was spent.`;
  if (what === "extract" || what === "transcribe") return describeFileError(e, what);
  if (!(e instanceof ApiError)) return what === "account" ? "Something went wrong. Nothing was deleted. Try again." : "Something went wrong. Nothing was spent. Try again.";
  if (what === "account") {
    return e.kind === "unauthorized" ? "Your sign in has expired. Sign in again, then delete your account. Nothing was deleted."
      : e.kind === "unreachable" ? "FinaleIt can't reach its server right now, so your account can't be deleted yet. Nothing was deleted. Try again when you're online."
      : "The server had a problem. Nothing was deleted. Try again in a moment.";
  }
  switch (e.kind) {
    case "unreachable":
      return what === "syllabus"
        ? "FinaleIt can't reach its server right now, so the syllabus can't be read. You can add the dates by hand instead. No Study Build is used."
        : "FinaleIt can't reach its server right now, so this can't be answered. Your saved material still works.";
    case "unauthorized":
      return "FinaleIt needs you signed in for this, or your sign in has expired. Sign in, then retry. Nothing was spent.";
    case "limit":
      return "You've reached an allowance for now. Nothing was spent.";
    case "bad-response":
      return "The server sent back something FinaleIt couldn't use. Nothing was spent. Try again in a moment.";
    default:
      return "The server had a problem. Nothing was spent. Try again in a moment.";
  }
}

/** Reading a file or a recording never costs a Study Build; these say so in plain words. */
function describeFileError(e: unknown, what: "extract" | "transcribe"): string {
  const noun = what === "extract" ? "file" : "recording";
  if (!(e instanceof ApiError)) return `Something went wrong reading that ${noun}. Nothing was spent. Try again.`;
  switch (e.kind) {
    case "rejected":
      // The server said why in plain words, and it only says "nothing was uploaded or spent" when that is so.
      return /nothing was (uploaded|spent)/i.test(e.message) ? e.message : `${e.message} Nothing was spent.`;
    case "unreachable":
      return `FinaleIt can't reach its server right now, so the ${noun} can't be read. Nothing was spent. You can paste the text instead.`;
    case "unauthorized":
      return "FinaleIt needs you signed in for this, or your sign in has expired. Sign in, then retry. Nothing was spent.";
    case "limit":
      return what === "transcribe" ? "This month's transcription allowance is used up, and it starts over next month. Nothing was spent." : "You've reached an allowance for now. Nothing was spent.";
    case "bad-response":
      return `The server sent back something FinaleIt couldn't use. Nothing was spent. Try again in a moment.`;
    default:
      return what === "transcribe" && e.status === 503 ? "Lecture transcription isn't switched on for this account right now. Nothing was spent. You can paste the text instead."
        : what === "transcribe" ? "Transcription isn't available right now. Nothing was spent. Try again in a moment." : "Reading files isn't available right now. Nothing was spent. Try again in a moment, or paste the text.";
  }
}
