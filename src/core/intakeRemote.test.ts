import { describe, expect, it } from "vitest";
import { BOOST_TEN, PLAN_MONTHLY } from "./entitlement";
import { Api, ApiError, createApi, describeApiError } from "./api";
import { FileSource, readDocumentRemote, transcribeRemote } from "./intakeRemote";
import { harness, material } from "./testkit";

const file = (name: string, size = 1000): FileSource => ({ name, size, read: async () => new Uint8Array([1, 2, 3]) });

/** A stub Api that records every network step. Nothing here is live. */
function stubApi(over: Partial<Api> = {}) {
  const log: string[] = [];
  const api = {
    requestUpload: async (r: any) => { log.push(`upload ${r.kind}`); return { uploadUrl: "https://blob.test/put", pathname: "up/a/b.x" }; },
    putUpload: async () => { log.push("put"); },
    extract: async () => { log.push("extract"); return { text: "Real text from the file", kind: "pdf" as const, units: 7 }; },
    transcribe: async (r: any) => { log.push(`transcribe ${r.tier} ${r.durationSeconds}`); return { text: "Today we cover glycolysis.", durationSeconds: r.durationSeconds }; },
    build: async () => ({}), syllabus: async () => ({}), ask: async () => ({ answer: "x", sourcePointers: [] }), deleteAccount: async () => {}, verifyPurchase: async () => ({ tier: "free", until: null, boostLeft: 0 }), getEntitlement: async () => ({ tier: "free", until: null, boostLeft: 0 }),
    ...over,
  } as Api;
  return { api, log };
}

describe("PDF and slide intake", () => {
  it("PDF success: text, label with file name and page count", async () => {
    const { api, log } = stubApi();
    expect(await readDocumentRemote(api, file("notes.pdf"), "pdf")).toEqual({ ok: true, text: "Real text from the file", label: "notes.pdf, 7 pages" });
    expect(log).toEqual(["upload document", "put", "extract"]);
  });
  it("PPTX success counts slides", async () => {
    const { api } = stubApi({ extract: async () => ({ text: "Slide 1\nATP", kind: "pptx" as const, units: 1 }) });
    expect(await readDocumentRemote(api, file("deck.pptx"), "pptx")).toEqual({ ok: true, text: "Slide 1\nATP", label: "deck.pptx, 1 slide" });
  });
  it("no text layer: says the file appears to be pictures of pages and steers to photos or paste, never an empty success", async () => {
    const { api } = stubApi({ extract: async () => ({ text: "", kind: "pdf" as const, units: 4, reason: "scanned" as const }) });
    const r = await readDocumentRemote(api, file("scan.pdf"), "pdf");
    expect(r.ok).toBe(false);
    expect(r.ok === false && r.message).toContain("appears to be pictures of pages");
    expect(r.ok === false && r.message).toMatch(/photos .* or paste/);
  });
  it("an unreadable file with empty text is a failure, not an empty success", async () => {
    const { api } = stubApi({ extract: async () => ({ text: "  ", kind: "pdf" as const, units: 4, reason: "unreadable" as const }) });
    expect((await readDocumentRemote(api, file("x.pdf"), "pdf")).ok).toBe(false);
  });
  it("over 20 MB is refused before anything is uploaded", async () => {
    const { api, log } = stubApi();
    const r = await readDocumentRemote(api, file("big.pdf", 21 * 1024 * 1024), "pdf");
    expect(r.ok === false && r.message).toContain("20 MB");
    expect(log).toEqual([]);
  });
  it("a server refusal (corrupt or locked file) shows the server's plain words and says nothing was spent", async () => {
    const { api } = stubApi({ extract: async () => { throw new ApiError("rejected", "That PDF is locked with a password. Remove the lock and pick it again.", 400); } });
    const r = await readDocumentRemote(api, file("locked.pdf"), "pdf");
    expect(r.ok === false && r.message).toBe("That PDF is locked with a password. Remove the lock and pick it again. Nothing was spent.");
  });
  it("an unreachable server fails plainly and spends nothing", async () => {
    const { api } = stubApi({ putUpload: async () => { throw new ApiError("unreachable", "x"); } });
    const r = await readDocumentRemote(api, file("a.pdf"), "pdf");
    expect(r.ok === false && r.message).toContain("Nothing was spent");
  });
  it("reading a file never calls build, so no Study Build can be spent", async () => {
    const h = harness();
    await h.store.init();
    await readDocumentRemote(h.deps.api, file("a.pdf"), "pdf");
    expect(h.buildCalls).toHaveLength(0);
    expect(h.store.getState().counter.builds).toBe(0);
  });
});

describe("audio transcription intake", () => {
  it("success returns the transcript and a label", async () => {
    const { api, log } = stubApi();
    expect(await transcribeRemote(api, file("lecture.m4a"), 125, "free")).toEqual({ ok: true, text: "Today we cover glycolysis.", label: "lecture.m4a, 2 min transcribed" });
    expect(log).toEqual(["upload audio", "put", "transcribe free 125"]);
  });
  it("over 60 minutes names the limit and the parts workaround, with no upload", async () => {
    const { api, log } = stubApi();
    const r = await transcribeRemote(api, file("long.m4a"), 3601, "pro");
    expect(r.ok === false && r.message).toContain("60 minutes");
    expect(r.ok === false && r.message).toContain("parts");
    expect(log).toEqual([]);
  });
  it("over 25 MB is refused before upload", async () => {
    const { api, log } = stubApi();
    const r = await transcribeRemote(api, file("huge.wav", 26 * 1024 * 1024), 600, "pro");
    expect(r.ok === false && r.message).toContain("25 MB");
    expect(log).toEqual([]);
  });
  it("an unsupported format and an unknown length are refused with no upload", async () => {
    const { api, log } = stubApi();
    expect((await transcribeRemote(api, file("a.flac"), 60, "pro")).ok).toBe(false);
    expect((await transcribeRemote(api, file("a.mp3"), 0, "pro")).ok).toBe(false);
    expect(log).toEqual([]);
  });
  it("silence (server 400) fails in plain words and nothing is spent", async () => {
    const { api } = stubApi({ transcribe: async () => { throw new ApiError("rejected", "No speech was found in that recording. Nothing was spent.", 400); } });
    const r = await transcribeRemote(api, file("quiet.mp3"), 60, "free");
    expect(r.ok === false && r.message).toBe("No speech was found in that recording. Nothing was spent.");
  });
  it("the free minute cap (402) and a provider failure (502) each say nothing was spent", async () => {
    const cap = stubApi({ transcribe: async () => { throw new ApiError("limit", "x", 402); } });
    const r1 = await transcribeRemote(cap.api, file("a.mp3"), 60, "free");
    expect(r1.ok === false && r1.message).toContain("free transcription minutes");
    expect(r1.ok === false && r1.message).toContain("Nothing was spent");
    const down = stubApi({ transcribe: async () => { throw new ApiError("server", "x", 502); } });
    const r2 = await transcribeRemote(down.api, file("a.mp3"), 60, "pro");
    expect(r2.ok === false && r2.message).toContain("Nothing was spent");
  });
  it("transcribing never touches a Study Build", async () => {
    const h = harness();
    await h.store.init();
    await transcribeRemote(h.deps.api, file("a.mp3"), 60, "free");
    expect(h.buildCalls).toHaveLength(0);
    expect(h.store.getState().counter.builds).toBe(0);
    expect(material("x").length).toBeGreaterThan(0);
  });
});

describe("real client wiring (stubbed fetch)", () => {
  it("maps 400 and 413 to rejected with the server's words, and 402 to limit", async () => {
    const mk = (status: number, body: unknown) => createApi({ base: "https://s.test", getToken: async () => "t", fetchImpl: (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch });
    await expect(mk(413, { error: "That file is over the 20 MB limit." }).extract({ pathname: "p", filename: "a.pdf" })).rejects.toMatchObject({ kind: "rejected", message: "That file is over the 20 MB limit." });
    await expect(mk(400, { error: "bad" }).requestUpload({ kind: "document", filename: "a.pdf", size: 1 })).rejects.toMatchObject({ kind: "rejected" });
    await expect(mk(402, {}).transcribe({ pathname: "p", filename: "a.m4a", durationSeconds: 60, tier: "free" })).rejects.toMatchObject({ kind: "limit" });
    expect(describeApiError(new ApiError("limit", "x", 402), "transcribe")).toContain("free transcription minutes");
  });
  it("PUTs the bytes to the signed address with the given content type", async () => {
    let seen: any = null;
    const api = createApi({ base: "https://s.test", getToken: async () => "t", fetchImpl: (async (url: string, init: any) => { seen = { url, method: init.method, type: init.headers["Content-Type"] }; return new Response(null, { status: 200 }); }) as unknown as typeof fetch });
    await api.putUpload("https://blob.test/put?sig=1", new Uint8Array([1]), "application/pdf");
    expect(seen).toEqual({ url: "https://blob.test/put?sig=1", method: "PUT", type: "application/pdf" });
  });
});

describe("runBuild sends source for each tier", () => {
  it("free, pro and boost", async () => {
    const free = harness();
    await free.store.init();
    await free.store.runBuild({ text: material("a"), courseId: null });
    expect(free.buildCalls[0].source).toBe("free");

    const pro = harness();
    await pro.store.init();
    await pro.store.recordPurchase({ productId: PLAN_MONTHLY, transactionId: "t1", expirationDateIOS: new Date(2026, 11, 20).getTime() });
    await pro.store.runBuild({ text: material("b"), courseId: null });
    expect(pro.buildCalls[0].source).toBe("pro");

    const boost = harness();
    await boost.store.init();
    for (let i = 0; i < 5; i++) await boost.store.runBuild({ text: material(`f${i}`), courseId: null });
    await boost.store.recordPurchase({ productId: BOOST_TEN, transactionId: "t2" });
    await boost.store.runBuild({ text: material("g"), courseId: null });
    expect(boost.buildCalls.at(-1)?.source).toBe("boost");
  });
});

describe("cold doors: the same file finishes after sign in", () => {
  it("a PDF that gets a 401 returns a retry that uses the same file and works once signed in", async () => {
    let signed = false;
    const { api, log } = stubApi({ requestUpload: async () => { if (!signed) throw new ApiError("unauthorized", "x", 401); log.push("upload ok"); return { uploadUrl: "https://blob.test/put", pathname: "up/a/b.x" }; } });
    const r = await readDocumentRemote(api, file("syllabus.pdf"), "pdf");
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.needsSignIn).toBe(true);
    expect(typeof r.retry).toBe("function");
    signed = true;
    expect(await r.retry!()).toMatchObject({ ok: true, label: "syllabus.pdf, 7 pages" });
  });
  it("a deck and a recording do the same", async () => {
    let signed = false;
    const deny = async () => { if (!signed) throw new ApiError("unauthorized", "x", 401); return { uploadUrl: "https://blob.test/put", pathname: "up/a/b.x" }; };
    const { api } = stubApi({ requestUpload: deny });
    const deck = await readDocumentRemote(api, file("slides.pptx"), "pptx");
    const rec = await transcribeRemote(api, file("lecture.m4a"), 600, "pro");
    for (const r of [deck, rec]) { expect(r.ok).toBe(false); if (!r.ok) { expect(r.needsSignIn).toBe(true); expect(r.retry).toBeDefined(); } }
    signed = true;
    expect((await (deck as any).retry()).ok).toBe(true);
    expect((await (rec as any).retry()).ok).toBe(true);
  });
  it("free audio the server will not take: the server's plain words reach the student, and nothing is spent", async () => {
    const msg = "Lecture transcription is not part of the free plan yet, so nothing was uploaded or spent. You can paste the lecture text instead.";
    const { api, log } = stubApi({ requestUpload: async () => { throw new ApiError("rejected", msg, 422); } });
    const r = await transcribeRemote(api, file("lecture.m4a"), 600, "free");
    expect(r).toMatchObject({ ok: false, message: msg });
    expect(log).toEqual([]);
  });
});
