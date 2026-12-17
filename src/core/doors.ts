/**
 * The doors that need an account: PDFs and slide decks, recorded lectures, audio files, and the Study Build itself.
 * Every screen runs them through here, so the same rules hold everywhere and can be tested without a screen:
 * the account is checked BEFORE a picker or the microphone opens, and a rejected sign in (a 401) always ends in the
 * sign in control with the same job waiting to run again.
 */
export type DoorResult = { ok: true; text: string; label: string } | { ok: false; message: string; cancelled?: boolean; needsSignIn?: boolean; retry?: () => Promise<DoorResult> };

export interface DoorHost {
  isSignedIn(): Promise<boolean>;
  /** Show the sign in control and keep this job for when it finishes. */
  needSignIn(job: (() => Promise<DoorResult>) | null, notice: string): void;
  /** The job's result, for the screen to take. */
  result(r: DoorResult): void;
}

export const SIGN_IN_FIRST = "Sign in below. FinaleIt opens the picker or recorder as soon as you are signed in. Nothing has been uploaded or spent.";

/** Free accounts get recording only when the server has said so. Unknown, signed out or an older server all count as closed. */
export function freeAudioClosed(tier: "free" | "pro", freeAudio: boolean | null | undefined): boolean {
  return tier === "free" && freeAudio !== true;
}

/** Runs a job that needs the account. Local jobs (photos, text, Word files) pass `remote: false` and never ask. */
export async function runDoor(host: DoorHost, remote: boolean, job: () => Promise<DoorResult>): Promise<void> {
  if (remote && !(await host.isSignedIn())) { host.needSignIn(job, SIGN_IN_FIRST); return; }
  host.result(await job());
}

/** Called when the sign in control finishes. Runs the waiting job, or reports that there was none. */
export async function finishSignIn(host: DoorHost, pending: (() => Promise<DoorResult>) | null): Promise<boolean> {
  if (!pending) return false;
  host.result(await pending());
  return true;
}
