/** Only text goes up, capped per call. The server stays the authority on its own bounds. */
export const MAX_BUILD_CHARS = 60_000;
/** The one syllabus limit, the same number on the server (maxSyllabusTextChars). Paste, PDF and deck text all pass through it. */
export const MAX_SYLLABUS_CHARS = 30_000;
/** Below this there is not enough material to build a study set from. */
export const MIN_BUILD_CHARS = 200;

export interface Capped { text: string; truncated: boolean; originalLength: number }

/** Cuts at the last paragraph or sentence break before the cap, never mid word. */
export function capText(text: string, max: number): Capped {
  const t = text.trim();
  if (t.length <= max) return { text: t, truncated: false, originalLength: t.length };
  const head = t.slice(0, max);
  const cut = Math.max(head.lastIndexOf("\n\n"), head.lastIndexOf(". "), head.lastIndexOf("\n"));
  return { text: (cut > max * 0.6 ? head.slice(0, cut + 1) : head).trim(), truncated: true, originalLength: t.length };
}

/** File intake bounds. The server enforces the same numbers; the app checks first so nothing is uploaded for a file that would be refused. */
export const MAX_DOC_BYTES = 20 * 1024 * 1024;
export const MAX_DOC_PAGES = 200;
export const MAX_AUDIO_BYTES = 25 * 1024 * 1024;
export const MAX_AUDIO_MINUTES = 60;
/** In app recording stops here, comfortably under both the 60 minute and the 25 MB limit. */
export const RECORD_STOP_MINUTES = 45;
