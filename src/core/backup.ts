import { checkAnswers, checkBuild, checkCourses, checkMeta, checkMistakes, checkMock, checkSrs } from "./repair";
import type { FullBuild } from "./build";
import type { AppState } from "./store";

export const BACKUP_FORMAT = "finale-backup";
export const BACKUP_VERSION = 1;
export class BackupError extends Error {}

/** Everything the student made on this device. Never the counter, entitlement, Pro usage or
 * sign in: a backup must not reset an allowance or carry a purchase to another account.
 * Source text travels only when the student chooses it. */
export interface BackupPayload {
  courses: AppState["courses"]; builds: FullBuild[]; sources: Record<string, string>;
  srs: AppState["srs"]; answers: AppState["answers"]; mistakes: AppState["mistakes"];
  mock: { reports: AppState["mock"]["reports"] }; settings: AppState["settings"];
  activity: AppState["activity"]; sessions: AppState["sessions"];
}
export interface BackupFile { format: typeof BACKUP_FORMAT; version: number; exportedAt: number; checksum: string; payload: BackupPayload }

export async function exportBackup(s: AppState, sources: Record<string, string>, includeSources: boolean, now: number, sha256: (x: string) => Promise<string>): Promise<string> {
  const builds = Object.values(s.builds).filter(b => b.origin !== "sample");
  // Nothing the sample class produced travels: not its set, its cards' review state, its answers or mistakes, nor a mock on it.
  const sampleBuilds = Object.values(s.builds).filter(b => b.origin === "sample");
  const sampleQ = new Set(sampleBuilds.flatMap(b => b.questions.map(q => q.id)));
  const sampleC = new Set(sampleBuilds.flatMap(b => b.cards.map(c => c.id)));
  const sampleCourses = new Set(s.courses.filter(c => c.sample).map(c => c.id));
  const payload: BackupPayload = {
    courses: s.courses.filter(c => !c.sample), builds,
    sources: includeSources ? Object.fromEntries(builds.filter(b => sources[b.id]).map(b => [b.id, sources[b.id]])) : {},
    srs: Object.fromEntries(Object.entries(s.srs).filter(([id]) => !sampleC.has(id))),
    answers: s.answers.filter(a => !sampleQ.has(a.questionId)),
    mistakes: s.mistakes.filter(m => !sampleQ.has(m.questionId)),
    mock: { reports: s.mock.reports.filter(r => !(r.courseId && sampleCourses.has(r.courseId))) },
    settings: s.settings, activity: s.activity, sessions: s.sessions,
  };
  const file: BackupFile = { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: now, checksum: await sha256(JSON.stringify(payload)), payload };
  return JSON.stringify(file);
}

/** Verifies format, version and checksum, then runs every slice through the same repair checks
 * as launch. Any bad record refuses the whole import, so a damaged file never half replaces data. */
export async function readBackup(text: string, sha256: (x: string) => Promise<string>): Promise<BackupPayload> {
  let raw: unknown; try { raw = JSON.parse(text); } catch { throw new BackupError("That file is not a FinaleIt backup."); }
  const f = raw as Partial<BackupFile> | null;
  if (!f || f.format !== BACKUP_FORMAT || !f.payload || typeof f.checksum !== "string") throw new BackupError("That file is not a FinaleIt backup.");
  if (typeof f.version !== "number" || f.version > BACKUP_VERSION) throw new BackupError("This backup was made by a newer version of FinaleIt. Update the app to open it.");
  if ((await sha256(JSON.stringify(f.payload))) !== f.checksum) throw new BackupError("This backup file is damaged or was edited, so nothing was imported.");
  const p = f.payload as BackupPayload;
  const courses = checkCourses(p.courses), srs = checkSrs(p.srs), answers = checkAnswers(p.answers);
  const mistakes = checkMistakes(p.mistakes), mock = checkMock({ active: null, reports: p.mock?.reports });
  const meta = checkMeta({ settings: p.settings, activity: p.activity, sessions: p.sessions });
  const builds = Array.isArray(p.builds) ? p.builds.map(b => checkBuild(b)) : [];
  if (!Array.isArray(p.builds) || [courses, srs, answers, mistakes, mock, meta].some(c => c.bad.length || c.wholeSliceBad) || builds.some(c => !c.value || c.bad.length || c.wholeSliceBad))
    throw new BackupError("This backup holds records FinaleIt could not read, so nothing was imported.");
  // The checked records are what imports, never the raw file slices: an extra or wrong typed field that the
  // repair checks rebuilt away cannot ride back in through a backup.
  return { courses: courses.value, builds: builds.map(c => c.value as FullBuild),
    sources: p.sources && typeof p.sources === "object" ? Object.fromEntries(Object.entries(p.sources).filter(([,v]) => typeof v === "string")) : {},
    srs: srs.value, answers: answers.value, mistakes: mistakes.value, mock: { reports: mock.value.reports },
    settings: meta.value.settings as BackupPayload["settings"], activity: meta.value.activity, sessions: meta.value.sessions };
}
