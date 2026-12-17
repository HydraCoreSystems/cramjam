import { Api, ApiError, describeApiError } from "./api";
import { MAX_AUDIO_BYTES, MAX_AUDIO_MINUTES, MAX_DOC_BYTES } from "./limits";

/** What every input path hands back: text for the draft, plus a label saying where it came from. */
export type IntakeResult = { ok: true; text: string; label: string } | { ok: false; message: string; cancelled?: boolean; needsSignIn?: boolean; /** Runs the same job again with the same file. Set with needsSignIn, so signing in finishes the job without choosing the file again. */ retry?: () => Promise<IntakeResult> };

/** A picked or recorded file, described without any native types so this file runs under vitest. */
export interface FileSource { name: string; size: number; read(): Promise<Uint8Array> }

export type DocKind = "pdf" | "pptx";

const lowerExt = (name: string) => name.toLowerCase().split(".").pop() ?? "";
export const docKindOf = (name: string, mime = ""): DocKind | null => {
  const ext = lowerExt(name);
  if (ext === "pdf" || mime === "application/pdf") return "pdf";
  if (ext === "pptx" || mime === "application/vnd.openxmlformats-officedocument.presentationml.presentation") return "pptx";
  return null;
};
/** Old PowerPoint and Keynote stay refused, with the one wording. */
export const isLegacySlides = (name: string, mime = "") => /\.(ppt|key)$/i.test(name) || mime === "application/vnd.ms-powerpoint" || mime === "application/x-iwork-keynote-sffkey";
export const legacySlidesMessage = (name: string) => `${name} is an older slide format FinaleIt can't open. Export as PDF or PPTX, or paste the text.`;

export const AUDIO_EXTENSIONS = ["mp3", "mp4", "m4a", "wav", "webm", "mpeg", "mpga"] as const;
export const audioContentType = (name: string): string | null => {
  const ext = lowerExt(name);
  if (!(AUDIO_EXTENSIONS as readonly string[]).includes(ext)) return null;
  return ext === "wav" ? "audio/wav" : ext === "webm" ? "audio/webm" : ext === "mp3" || ext === "mpeg" || ext === "mpga" ? "audio/mpeg" : "audio/mp4";
};

const mb = (n: number) => `${Math.round(n / 1024 / 1024)} MB`;

async function sendFile(api: Api, kind: "document" | "audio", f: FileSource, contentType: string): Promise<string> {
  const ticket = await api.requestUpload({ kind, filename: f.name, size: f.size });
  await api.putUpload(ticket.uploadUrl, await f.read(), contentType);
  return ticket.pathname;
}

/** A PDF or slide deck: uploaded by signed address, read on the server, text comes back. Nothing is spent on either tier. */
export async function readDocumentRemote(api: Api, f: FileSource, kind: DocKind): Promise<IntakeResult> {
  if (f.size > MAX_DOC_BYTES) return { ok: false, message: `${f.name} is over the ${mb(MAX_DOC_BYTES)} limit. Split it into smaller files, or paste the text.` };
  const contentType = kind === "pdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.presentationml.presentation";
  try {
    const pathname = await sendFile(api, "document", f, contentType);
    const out = await api.extract({ pathname, filename: f.name });
    if (out.reason === "scanned") {
      return { ok: false, message: `${f.name} appears to be pictures of pages, so there is no text in it to read. Take photos of the pages instead, or paste the text.` };
    }
    if (!out.text.trim()) {
      return { ok: false, message: `${f.name} could not be read. Take photos of the pages, or paste the text.` };
    }
    const noun = out.kind === "pdf" ? "page" : "slide";
    return { ok: true, text: out.text, label: `${f.name}, ${out.units} ${noun}${out.units === 1 ? "" : "s"}` };
  } catch (e) {
    return { ok: false, message: describeApiError(e, "extract"), ...(e instanceof ApiError && e.kind === "unauthorized" ? { needsSignIn: true, retry: () => readDocumentRemote(api, f, kind) } : {}) };
  }
}

/** A recording or audio file: uploaded, transcribed, text comes back. Counts minutes, never a Study Build. */
export async function transcribeRemote(api: Api, f: FileSource, durationSeconds: number, tier: "free" | "pro"): Promise<IntakeResult> {
  const contentType = audioContentType(f.name);
  if (!contentType) return { ok: false, message: `${f.name} is an audio format FinaleIt can't read. Use an mp3, m4a, wav, mp4, or webm file.` };
  if (f.size > MAX_AUDIO_BYTES) return { ok: false, message: `${f.name} is over the ${mb(MAX_AUDIO_BYTES)} limit for one transcription. Split it into parts and transcribe each one. The text from each part gathers in your draft.` };
  if (!(durationSeconds > 0)) return { ok: false, message: `FinaleIt couldn't tell how long ${f.name} is, so it can't be transcribed. Nothing was spent.` };
  if (durationSeconds > MAX_AUDIO_MINUTES * 60) {
    return { ok: false, message: `${f.name} is longer than ${MAX_AUDIO_MINUTES} minutes, the limit for one transcription. Split it into parts and transcribe each one. The text from each part gathers in your draft.` };
  }
  try {
    const pathname = await sendFile(api, "audio", f, contentType);
    const out = await api.transcribe({ pathname, filename: f.name, durationSeconds, tier });
    const mins = Math.max(1, Math.round(out.durationSeconds / 60));
    return { ok: true, text: out.text.trim(), label: `${f.name}, ${mins} min transcribed` };
  } catch (e) {
    return { ok: false, message: describeApiError(e, "transcribe"), ...(e instanceof ApiError && e.kind === "unauthorized" ? { needsSignIn: true, retry: () => transcribeRemote(api, f, durationSeconds, tier) } : {}) };
  }
}
