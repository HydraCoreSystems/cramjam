import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { Platform } from "react-native";
import { File } from "expo-file-system";
import { extractDocxText } from "../core/docx";
import { extractTextFromImage, isSupported as ocrSupported } from "expo-text-extractor";
import { createAudioPlayer } from "expo-audio";
import { FileSource, IntakeResult, audioContentType, docKindOf, isLegacySlides, legacySlidesMessage, readDocumentRemote, transcribeRemote } from "../core/intakeRemote";
import { makeApi } from "./apiFactory";

export type { IntakeResult };

/** A picked file as the shared intake code sees it. Bytes are read only when the upload happens. */
const asSource = (a: { uri: string; name?: string | null; size?: number | null }): FileSource => {
  const file = new File(a.uri);
  return { name: a.name ?? "file", size: a.size ?? file.size ?? 0, read: () => file.bytes() };
};

const stripHtml = (s: string) =>
  s.replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<br\s*\/?>|<\/(p|div|li|tr|h\d)>/gi, "\n").replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"')
    .replace(/[ \t]+/g, " ").replace(/\n\s*\n\s*\n+/g, "\n\n").trim();

async function ocr(uris: string[]): Promise<IntakeResult> {
  if (!ocrSupported) return { ok: false, message: "Reading text from photos is not available on this device." };
  const pages: string[] = [];
  for (const uri of uris) {
    try {
      const lines = await extractTextFromImage(uri);
      if (lines.length) pages.push(lines.join("\n"));
    } catch {
      // A bad page is skipped; the others still count.
    }
  }
  const text = pages.join("\n\n").trim();
  if (!text) return { ok: false, message: "No readable text was found in the photo. Try better light, hold the camera steady, and fill the frame with the page." };
  return { ok: true, text, label: `${uris.length} photo${uris.length > 1 ? "s" : ""} read on this device` };
}

/** Photos of notes, a whiteboard, or a printed syllabus. Text is read on the device; only text leaves it. */
export async function fromPhoto(source: "camera" | "library"): Promise<IntakeResult> {
  // On Android the library opens the system photo picker, which needs no storage permission, so none is asked for.
  const needsLibraryPermission = source === "library" && Platform.OS !== "android";
  const perm = source === "camera" ? await ImagePicker.requestCameraPermissionsAsync() : needsLibraryPermission ? await ImagePicker.requestMediaLibraryPermissionsAsync() : { granted: true };
  if (!perm.granted) return { ok: false, message: source === "camera" ? "Camera access is off. You can turn it on in Settings, or choose a photo from your library." : "Photo access is off. You can turn it on in Settings." };
  const res = source === "camera"
    ? await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], quality: 1 })
    : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsMultipleSelection: true, quality: 1 });
  if (res.canceled) return { ok: false, message: "", cancelled: true };
  return ocr(res.assets.map(a => a.uri));
}

/**
 * Picks a file and reads its text on the device. Plain text, Markdown, HTML and CSV are read
 * directly, .docx is unzipped and read in JS, and photos or screenshots go through on device text recognition. PDFs and .pptx
 * decks are uploaded by signed address and read on the server. Legacy .doc, .ppt, Keynote and Pages files are refused plainly.
 */
export const DOC_MIME = "application/msword";
export const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
/** "application/*" resolves to nothing in expo-document-picker's iOS code, so Word types are listed explicitly. */
export const PPTX_MIME = "application/vnd.openxmlformats-officedocument.presentationml.presentation";
export const FILE_PICKER_TYPES = ["text/*", "application/pdf", "image/*", DOC_MIME, DOCX_MIME, PPTX_MIME, "application/*"];

/** PDFs and slide decks are read on the server, so they need the account. Everything else is read on the phone. */
export const REMOTE_PICKER_TYPES = ["application/pdf", PPTX_MIME];
export const LOCAL_PICKER_TYPES = ["text/*", "image/*", DOC_MIME, DOCX_MIME];

export async function fromFile(kind: "any" | "remote" | "local" = "any"): Promise<IntakeResult> {
  const res = await DocumentPicker.getDocumentAsync({ type: kind === "remote" ? REMOTE_PICKER_TYPES : kind === "local" ? LOCAL_PICKER_TYPES : FILE_PICKER_TYPES, copyToCacheDirectory: true, multiple: false });
  if (res.canceled || !res.assets?.[0]) return { ok: false, message: "", cancelled: true };
  const a = res.assets[0];
  const name = a.name ?? "file";
  const mime = a.mimeType ?? "";
  const lower = name.toLowerCase();
  if (mime.startsWith("image/")) return ocr([a.uri]);
  // PDFs and slide decks are read on the server (the file is sent for reading and not kept).
  const docKind = docKindOf(name, mime);
  if (docKind) return readDocumentRemote(makeApi(), asSource({ uri: a.uri, name, size: a.size }), docKind);
  if (isLegacySlides(name, mime)) return { ok: false, message: legacySlidesMessage(name) };
  if (mime === DOCX_MIME || lower.endsWith(".docx")) {
    try {
      const text = await extractDocxText(await new File(a.uri).bytes());
      if (!text) return { ok: false, message: `${name} has no text in it.` };
      return { ok: true, text, label: name };
    } catch {
      return { ok: false, message: `${name} could not be read as a Word document. Save a copy as a .docx or text file, take a photo of the pages, or paste the text here.` };
    }
  }
  if (mime === DOC_MIME || /\.(doc|pages|rtf)$/.test(lower)) {
    return { ok: false, message: `${name} needs a reader FinaleIt doesn't have yet. Save a copy as a .docx or text file, take a photo of the pages, or paste the text here.` };
  }
  try {
    const raw = await new File(a.uri).text();
    const text = /\.html?$/.test(lower) || mime === "text/html" ? stripHtml(raw) : raw.trim();
    if (!text) return { ok: false, message: `${name} has no text in it.` };
    return { ok: true, text, label: name };
  } catch {
    return { ok: false, message: `${name} could not be read as text.` };
  }
}

/** Audio file extensions the picker is offered. */
export const AUDIO_PICKER_TYPES = ["audio/*", "video/mp4", "video/webm", "application/octet-stream"];

/** How long an audio file is, in seconds, read by loading it in a player. 0 when it cannot be told. */
export async function audioSeconds(uri: string): Promise<number> {
  const player = createAudioPlayer({ uri });
  try {
    for (let i = 0; i < 40; i++) {
      if (player.duration > 0) return player.duration;
      await new Promise(r => setTimeout(r, 150));
    }
    return 0;
  } finally {
    player.remove();
  }
}

/** Transcribes a recording made in the app or a file already on the phone. */
export async function transcribeFile(a: { uri: string; name: string; size?: number | null }, seconds: number, tier: "free" | "pro"): Promise<IntakeResult> {
  return transcribeRemote(makeApi(), asSource(a), seconds, tier);
}

/** Picks an existing audio file and transcribes it. Only the intake flow calls this. */
export async function fromAudioFile(tier: "free" | "pro"): Promise<IntakeResult> {
  const res = await DocumentPicker.getDocumentAsync({ type: AUDIO_PICKER_TYPES, copyToCacheDirectory: true, multiple: false });
  if (res.canceled || !res.assets?.[0]) return { ok: false, message: "", cancelled: true };
  const a = res.assets[0];
  const name = a.name ?? "recording";
  if (!audioContentType(name)) return { ok: false, message: `${name} is an audio format FinaleIt can't read. Use an mp3, m4a, wav, mp4, or webm file.` };
  const seconds = await audioSeconds(a.uri).catch(() => 0);
  return transcribeFile({ uri: a.uri, name, size: a.size }, seconds, tier);
}

/** A deck file picked from Files, read as text. */
export async function pickDeckText(): Promise<{ ok: true; text: string } | { ok: false; cancelled: boolean }> {
  const res = await DocumentPicker.getDocumentAsync({ type: ["application/json", "text/*", "application/octet-stream", "*/*"], copyToCacheDirectory: true, multiple: false });
  if (res.canceled || !res.assets?.[0]) return { ok: false, cancelled: true };
  try { return { ok: true, text: await new File(res.assets[0].uri).text() }; } catch { return { ok: false, cancelled: false }; }
}
