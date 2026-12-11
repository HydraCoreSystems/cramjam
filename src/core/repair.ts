import type { Course, MockSession, Settings, FocusSession } from "./store";
import type { Entitlement } from "./entitlement";
import type { FullBuild } from "./build";
import type { SrsCard } from "./srs";
import type { Answer, Mistake, MockReport, MockResult } from "./study";
import type { SkeletonItem } from "./syllabus";

/**
 * Everything read from the phone is checked here before the app uses it. A record that is the wrong shape is set
 * aside (quarantined) and the readable records around it are kept. A slice of the wrong type is set aside whole and
 * replaced by an empty one, so one bad value can never stop the app from opening. Quarantine is bounded, honestly:
 * the newest QUARANTINE_CAP set aside records per slice are kept, so beyond that the oldest set aside records can
 * be dropped. Readable student data is never dropped by this cap. Screen copy must not promise "nothing is deleted".
 */
export const QUARANTINE_CAP = 2000;
export interface Checked<T> { value: T; bad: unknown[]; wholeSliceBad: boolean }

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const isStr = (v: unknown): v is string => typeof v === "string";
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isStrArr = (v: unknown): v is string[] => Array.isArray(v) && v.every(isStr);
const KINDS = ["exam", "quiz", "assignment", "grading", "material", "officeHours", "topic", "note"];

function list<T>(raw: unknown, ok: (v: unknown) => T | null): Checked<T[]> {
  if (!Array.isArray(raw)) return { value: [], bad: raw == null ? [] : [raw], wholeSliceBad: raw != null };
  const value: T[] = []; const bad: unknown[] = [];
  for (const r of raw) { const v = ok(r); if (v) value.push(v); else bad.push(r); }
  return { value, bad, wholeSliceBad: false };
}

function item(v: unknown): SkeletonItem | null {
  if (!isObj(v) || !isStr(v.id) || !isStr(v.kind) || !KINDS.includes(v.kind) || !isStr(v.label)) return null;
  if (v.date != null && !isStr(v.date)) return null;
  if (v.weight != null && !isNum(v.weight)) return null;
  return { id: v.id, kind: v.kind as SkeletonItem["kind"], label: v.label, date: (v.date as string | null) ?? null, weight: (v.weight as number | null) ?? null, detail: isStr(v.detail) ? v.detail : "", include: v.include !== false };
}

export function checkCourses(raw: unknown): Checked<Course[]> {
  const bad: unknown[] = [];
  const out = list<Course>(raw, v => {
    if (!isObj(v) || !isStr(v.id) || !isStr(v.name) || !isNum(v.createdAt) || !Array.isArray(v.items)) return null;
    const items = list(v.items, item);
    // A course keeps every readable item. An unreadable item is set aside on its own.
    bad.push(...items.bad);
    return { id: v.id, name: v.name, createdAt: v.createdAt, items: items.value, ...(v.sample === true ? { sample: true } : {}) };
  });
  return { ...out, bad: [...out.bad, ...bad] };
}

const STATES = ["learning", "review", "relearning"];
const isNonNeg = (v: unknown): v is number => isNum(v) && v >= 0;
const isCount = (v: unknown): v is number => isNum(v) && Number.isInteger(v) && v >= 0;

/**
 * Strict constructors below rebuild every record field by field: no raw object is cast or spread, so an extra or
 * wrong typed field in storage can never ride into the app. Enum like fields whose full allowlist lives in study.ts
 * (answer mode, mistake reason, mock difficulty) must be non empty strings here rather than a guessed allowlist,
 * so a value this file has not seen is kept instead of quarantining a readable record.
 */
export function checkSrs(raw: unknown): Checked<Record<string, SrsCard>> {
  if (!isObj(raw)) return { value: {}, bad: raw == null ? [] : [raw], wholeSliceBad: raw != null };
  const value: Record<string, SrsCard> = {}; const bad: unknown[] = [];
  for (const [k, v] of Object.entries(raw)) {
    // The id must be the key it is stored under, and no count or interval may be negative.
    if (isObj(v) && v.id === k && isNonNeg(v.due) && isNonNeg(v.stability) && isNonNeg(v.difficulty) && isCount(v.reps) && isCount(v.lapses) && isNonNeg(v.first) && (v.last == null || isNonNeg(v.last)) && isStr(v.state) && STATES.includes(v.state))
      value[k] = { id: k, due: v.due, stability: v.stability, difficulty: v.difficulty, reps: v.reps, lapses: v.lapses, first: v.first, last: (v.last ?? null) as SrsCard["last"], state: v.state as SrsCard["state"] };
    else bad.push({ [k]: v });
  }
  return { value, bad, wholeSliceBad: false };
}

export const checkAnswers = (raw: unknown): Checked<Answer[]> => list<Answer>(raw, v => {
  if (!isObj(v) || !isStr(v.questionId) || !v.questionId || !isStr(v.topic) || typeof v.correct !== "boolean" || (v.confidence !== "sure" && v.confidence !== "guessing") || !isNonNeg(v.at)) return null;
  if (v.mode != null && !(isStr(v.mode) && v.mode)) return null;
  // Answers stored before the mode was recorded were drill answers; they stay readable.
  return { questionId: v.questionId, topic: v.topic, correct: v.correct, confidence: v.confidence, at: v.at, mode: (isStr(v.mode) && v.mode ? v.mode : "drill") as Answer["mode"] };
});

export const checkMistakes = (raw: unknown): Checked<Mistake[]> => list<Mistake>(raw, v =>
  isObj(v) && isStr(v.questionId) && !!v.questionId && isStr(v.reason) && !!v.reason && isNonNeg(v.missedAt) && isNonNeg(v.retestAt)
    ? { questionId: v.questionId, reason: v.reason as Mistake["reason"], missedAt: v.missedAt, retestAt: v.retestAt } : null);

function report(v: unknown): MockReport | null {
  if (!isObj(v) || !isStr(v.id) || !v.id || !isNonNeg(v.at) || !isCount(v.total) || !isCount(v.correct) || v.correct > v.total
    || !isNum(v.pct) || v.pct < 0 || v.pct > 100 || !isNonNeg(v.timeUsedSec) || !isNonNeg(v.limitSec)
    || !Array.isArray(v.topics) || !isStrArr(v.missed) || !(v.courseId == null || isStr(v.courseId))
    || !(v.calibrationGap == null || isNum(v.calibrationGap))) return null;
  const topics: MockReport["topics"] = [];
  for (const t of v.topics) {
    if (!isObj(t) || !isStr(t.topic) || !isCount(t.total) || !isCount(t.correct) || t.correct > t.total || !isNum(t.pct) || t.pct < 0 || t.pct > 100) return null;
    topics.push({ topic: t.topic, total: t.total, correct: t.correct, pct: t.pct });
  }
  return { id: v.id, courseId: (v.courseId as string | null) ?? null, at: v.at, total: v.total, correct: v.correct, pct: v.pct,
    timeUsedSec: v.timeUsedSec, limitSec: v.limitSec, topics, missed: [...v.missed], calibrationGap: isNum(v.calibrationGap) ? v.calibrationGap : 0 };
}

function mockResult(key: string, v: unknown): MockResult | null {
  if (!isObj(v) || v.questionId !== key || typeof v.correct !== "boolean" || (v.confidence !== "sure" && v.confidence !== "guessing")
    || !(v.timedOut == null || typeof v.timedOut === "boolean")
    || !(v.response == null || isStr(v.response) || isStrArr(v.response))) return null;
  return { questionId: key, response: (v.response ?? null) as MockResult["response"], correct: v.correct, confidence: v.confidence, timedOut: v.timedOut === true };
}

export function checkMock(raw: unknown): Checked<{ active: MockSession | null; reports: MockReport[] }> {
  if (!isObj(raw)) return { value: { active: null, reports: [] }, bad: raw == null ? [] : [raw], wholeSliceBad: raw != null };
  const reports = list(raw.reports, report);
  let active: MockSession | null = null; const bad = [...reports.bad];
  const a = raw.active;
  if (a != null) {
    if (isObj(a) && isStr(a.id) && !!a.id && isStrArr(a.questionIds) && a.questionIds.every(q => !!q) && isNonNeg(a.startedAt) && isNonNeg(a.limitSec)
      && isObj(a.results) && (a.courseId == null || isStr(a.courseId)) && isStr(a.difficulty) && !!a.difficulty) {
      // Each result is checked on its own: a null or wrong typed result is set aside, never handed to finishMock,
      // and the rest of the mock in progress is kept. A result for a question not in this mock is set aside too.
      const results: Record<string, MockResult> = {};
      for (const [k, v] of Object.entries(a.results)) {
        const r = a.questionIds.includes(k) ? mockResult(k, v) : null;
        if (r) results[k] = r; else bad.push({ mockResult: { [k]: v } });
      }
      active = { id: a.id, courseId: (a.courseId as string | null) ?? null, questionIds: [...a.questionIds], startedAt: a.startedAt,
        limitSec: a.limitSec, difficulty: a.difficulty as MockSession["difficulty"], results };
    } else bad.push(a);
  }
  return { value: { active, reports: reports.value }, bad, wholeSliceBad: false };
}

export function checkIndex(raw: unknown): Checked<string[]> {
  const c = list<string>(raw, v => (isStr(v) && v ? v : null));
  const seen = new Set<string>(); const value: string[] = []; const bad = [...c.bad];
  for (const id of c.value) { if (seen.has(id)) bad.push(id); else { seen.add(id); value.push(id); } }
  return { value, bad, wholeSliceBad: c.wholeSliceBad };
}

/** A stored study set must have an id and readable lists. Cards and questions that are unreadable are dropped one by one. */
export function checkBuild(raw: unknown): Checked<FullBuild | null> {
  if (!isObj(raw) || !isStr(raw.id) || !raw.id) return { value: null, bad: raw == null ? [] : [raw], wholeSliceBad: raw != null };
  const bad: unknown[] = [];
  const keep = <T,>(name: string, v: unknown, ok: (x: Record<string, unknown>) => boolean): T[] => {
    // A list that is present but not a list is set aside whole, never silently dropped. A missing list is just empty.
    if (v === undefined) return [];
    if (!Array.isArray(v)) { bad.push({ [name]: v }); return []; }
    return v.filter(x => { const good = isObj(x) && ok(x); if (!good) bad.push(x); return good; }) as T[];
  };
  /** An optional source pointer is rebuilt field by field. One that is the wrong shape is dropped, and the original is set aside. */
  const pointer = (v: unknown): FullBuild["cards"][number]["source"] => {
    if (v == null || v === "") return undefined;
    if (!isObj(v)) { bad.push({ source: v }); return undefined; }
    const out: Record<string, unknown> = {};
    out.label = isStr(v.label) ? v.label : "";
    if (isStr(v.quote)) out.quote = v.quote;
    if (isNum(v.start)) out.start = v.start;
    if (isNum(v.end)) out.end = v.end;
    return out as unknown as FullBuild["cards"][number]["source"];
  };
  /** A record is rebuilt from its known fields only, so an extra or wrong typed field never rides in. */
  const withSource = <T extends object>(base: T, source: ReturnType<typeof pointer>): T & { source?: NonNullable<ReturnType<typeof pointer>> } => (source ? { ...base, source } : base);
  // One id set per record type: a card and a question may honestly share an id, and neither drops the other.
  // The id is claimed only after every other check passes, so a bad record never blocks a readable one with its id.
  const onceIn = () => { const seen = new Set<string>(); return (x: Record<string, unknown>) => { const id = x.id as string; if (seen.has(id)) return false; seen.add(id); return true; }; };
  const onceCard = onceIn(), onceQuestion = onceIn(), onceFact = onceIn(), onceLikely = onceIn();
  const QK = ["mcq", "tf", "short", "fill", "match"];
  const cards = keep<FullBuild["cards"][number]>("cards", raw.cards, x => isStr(x.id) && isStr(x.front) && isStr(x.back) && isStr(x.topic) && onceCard(x))
    .map(c => withSource({ id: c.id, front: c.front, back: c.back, topic: c.topic }, pointer(c.source)));
  const questions = keep<FullBuild["questions"][number]>("questions", raw.questions, x => isStr(x.id) && isStr(x.prompt) && isStr(x.answer) && isStr(x.topic)
    && (x.kind == null || (isStr(x.kind) && QK.includes(x.kind)))
    && (x.options == null || (isStrArr(x.options) && x.options.length > 0))
    && (x.kind !== "mcq" || (isStrArr(x.options) && x.options.some(o => o.trim().toLowerCase() === String(x.answer).trim().toLowerCase())))
    && (x.pairs == null || (Array.isArray(x.pairs) && x.pairs.every(p => isObj(p) && isStr(p.left) && isStr(p.right))))
    && (x.reason == null || isStr(x.reason))
    && (x.difficulty == null || x.difficulty === 1 || x.difficulty === 2 || x.difficulty === 3) && onceQuestion(x))
    .map(q => withSource({
      id: q.id, topic: q.topic, prompt: q.prompt, answer: q.answer,
      ...(q.kind != null ? { kind: q.kind } : {}), ...(q.options != null ? { options: q.options } : {}), ...(q.pairs != null ? { pairs: (q.pairs as { left: string; right: string }[]).map(x => ({ left: x.left, right: x.right })) } : {}),
      ...(q.reason != null ? { reason: q.reason } : {}), ...(q.difficulty != null ? { difficulty: q.difficulty } : {}),
    }, pointer(q.source)));
  const FK = ["formula", "date", "definition", "name", "fact"];
  const facts = keep<FullBuild["facts"][number]>("facts", raw.facts, x => isStr(x.id) && isStr(x.label) && isStr(x.value) && (x.kind == null || (isStr(x.kind) && FK.includes(x.kind))) && onceFact(x))
    .map(f => withSource({ id: f.id, kind: (f.kind ?? "fact") as FullBuild["facts"][number]["kind"], label: f.label, value: f.value }, pointer(f.source)));
  const likely = keep<FullBuild["likely"][number]>("likely", raw.likely, x => isStr(x.id) && isStr(x.prompt) && (x.topic == null || isStr(x.topic)) && (x.outline == null || isStr(x.outline)) && onceLikely(x))
    .map(l => withSource({ id: l.id, prompt: l.prompt, topic: isStr(l.topic) ? l.topic : "General", outline: isStr(l.outline) ? l.outline : "" }, pointer(l.source)));
  const value: FullBuild = {
    id: raw.id, title: isStr(raw.title) ? raw.title : "Study set", summary: isStr(raw.summary) ? raw.summary : "", hash: isStr(raw.hash) ? raw.hash : raw.id,
    fingerprint: isStr(raw.fingerprint) ? raw.fingerprint : raw.id,
    courseId: isStr(raw.courseId) ? raw.courseId : null, courseName: isStr(raw.courseName) ? raw.courseName : "",
    createdAt: isNum(raw.createdAt) ? raw.createdAt : 0,
    origin: raw.origin === "imported" || raw.origin === "sample" ? raw.origin : "generated",
    cards, questions, facts, likely,
  };
  return { value, bad, wholeSliceBad: false };
}

/** No honest allowance count, Boost balance or journaled target comes near this. */
const MAX_SPEND_TARGET = 100000;

/** The kept record of Study Builds that were started and not finished. Each entry must be a complete, plausible job. */
export function checkPending(raw: unknown, now: number = Date.now()): Checked<Record<string, unknown>> {
  if (raw == null) return { value: {}, bad: [], wholeSliceBad: false };
  if (!isObj(raw)) return { value: {}, bad: [raw], wholeSliceBad: true };
  const value: Record<string, unknown> = {}; const bad: unknown[] = [];
  const spendOk = (s: unknown) => s === undefined || (isObj(s) && (s.source === "free" || s.source === "pro" || s.source === "boost") && isStr(s.month) && /^\d{4}-\d{2}$/.test(s.month) && isNum(s.target) && s.target >= 0 && s.target <= MAX_SPEND_TARGET && (s.before === undefined || (isNum(s.before) && s.before >= 0 && s.before <= MAX_SPEND_TARGET)));
  for (const [k, v] of Object.entries(raw)) {
    const ok = isObj(v) && isStr(v.requestId) && /^[A-Za-z0-9_-]{8,80}$/.test(v.requestId) && isStr(v.id) && v.id.length > 0 && isStr(v.fingerprint) && v.fingerprint.length > 0
      && (v.courseId === null || isStr(v.courseId)) && (v.examDate === null || isStr(v.examDate)) && isNum(v.startedAt) && v.startedAt > 0 && v.startedAt <= now + 24 * 60 * 60 * 1000
      && (v.userId === undefined || v.userId === null || isStr(v.userId)) && spendOk(v.spend);
    if (ok) value[k] = v; else bad.push({ [k]: v });
  }
  return { value, bad, wholeSliceBad: false };
}

export interface MetaChecked {
  entitlement: Partial<Entitlement>; proUsage: { month: string; used: number } | null;
  activity: Record<string, number>; sessions: FocusSession[]; settings: Partial<Settings>;
}
export function checkMeta(raw: unknown): Checked<MetaChecked> {
  const empty: MetaChecked = { entitlement: {}, proUsage: null, activity: {}, sessions: [], settings: {} };
  if (!isObj(raw)) return { value: empty, bad: raw == null ? [] : [raw], wholeSliceBad: raw != null };
  const bad: unknown[] = [];
  const e = raw.entitlement;
  const entitlement: Partial<Entitlement> = {};
  if (isObj(e)) {
    if (e.until === null || isNum(e.until)) entitlement.until = e.until as number | null; else if ("until" in e) bad.push({ until: e.until });
    if (isNum(e.boosts) && e.boosts >= 0) entitlement.boosts = Math.floor(e.boosts); else if ("boosts" in e) bad.push({ boosts: e.boosts });
    if (isStrArr(e.credited)) entitlement.credited = e.credited; else if ("credited" in e) bad.push({ credited: e.credited });
  } else if (e != null) bad.push({ entitlement: e });
  let proUsage: MetaChecked["proUsage"] = null;
  const p = raw.proUsage;
  if (isObj(p) && isStr(p.month) && /^\d{4}-\d{2}$/.test(p.month) && isNum(p.used) && p.used >= 0) proUsage = { month: p.month, used: Math.floor(p.used) }; else if (p != null) bad.push({ proUsage: p });
  const activity: Record<string, number> = {};
  if (isObj(raw.activity)) { for (const [k, v] of Object.entries(raw.activity)) { if (isNonNeg(v)) activity[k] = v; else bad.push({ [k]: v }); } } else if (raw.activity != null) bad.push({ activity: raw.activity });
  const sessions = list<FocusSession>(raw.sessions, v => (isObj(v) && isNonNeg(v.at) && isNonNeg(v.minutes) && isStr(v.goal) ? { at: v.at, minutes: v.minutes, goal: v.goal } : null));
  bad.push(...sessions.bad);
  const settings: Partial<Settings> = {};
  if (isObj(raw.settings)) {
    const s = raw.settings;
    // A bad setting is set aside like any other bad record, so the cleaned meta is written back once.
    if (typeof s.warmupEnabled === "boolean") settings.warmupEnabled = s.warmupEnabled; else if ("warmupEnabled" in s) bad.push({ warmupEnabled: s.warmupEnabled });
    if (isNum(s.warmupHour) && s.warmupHour >= 0 && s.warmupHour <= 23) settings.warmupHour = Math.floor(s.warmupHour); else if ("warmupHour" in s) bad.push({ warmupHour: s.warmupHour });
    if (isNum(s.dailyMinutes) && s.dailyMinutes > 0 && s.dailyMinutes <= 1440) settings.dailyMinutes = s.dailyMinutes; else if ("dailyMinutes" in s) bad.push({ dailyMinutes: s.dailyMinutes });
    if (typeof s.tourSeen === "boolean") settings.tourSeen = s.tourSeen; else if ("tourSeen" in s) bad.push({ tourSeen: s.tourSeen });
  } else if (raw.settings != null) bad.push({ settings: raw.settings });
  return { value: { entitlement, proUsage, activity, sessions: sessions.value, settings }, bad, wholeSliceBad: false };
}

export interface RepairKV {
  get<T>(key: string, fallback: T): Promise<T>;
  set(key: string, value: unknown): Promise<void>;
  remove?(key: string): Promise<void>;
}

/**
 * The safe path for a startup crash. Every stored slice is checked, the unreadable records are copied under a
 * quarantine key, and the cleaned slice is written back. Readable data is kept as it is.
 * Returns the names of slices that needed repair. Quarantine keeps the newest QUARANTINE_CAP records per slice.
 */
export async function repairStored(kv: RepairKV): Promise<string[]> {
  const fixed: string[] = [];
  const one = async <T,>(key: string, name: string, check: (raw: unknown) => Checked<T>) => {
    const raw = await kv.get<unknown>(key, null);
    const c = check(raw);
    if (!c.bad.length && !c.wholeSliceBad) return c.value;
    fixed.push(name);
    const before = await kv.get<unknown[]>(`cj.v1.quarantine.${name}`, []);
    await kv.set(`cj.v1.quarantine.${name}`, [...(Array.isArray(before) ? before : []), ...c.bad].slice(-QUARANTINE_CAP));
    await kv.set(key, name === "meta" ? raw && isObj(raw) ? cleanMeta(raw, c.value as MetaChecked) : {} : c.value);
    return c.value;
  };
  await one("cj.v1.meta", "meta", checkMeta);
  await one("cj.v1.courses", "courses", checkCourses);
  await one("cj.v1.srs", "srs", checkSrs);
  await one("cj.v1.answers", "answers", checkAnswers);
  await one("cj.v1.mistakes", "mistakes", checkMistakes);
  await one("cj.v1.mock", "mock", checkMock);
  const index = await one("cj.v1.builds", "builds", checkIndex);
  const keep: string[] = [];
  const setAside = async (name: string, records: unknown[]) => {
    if (!records.length) return;
    const before = await kv.get<unknown[]>(`cj.v1.quarantine.${name}`, []);
    await kv.set(`cj.v1.quarantine.${name}`, [...(Array.isArray(before) ? before : []), ...records].slice(-QUARANTINE_CAP));
  };
  for (const id of index) {
    const raw = await kv.get<unknown>(`cj.v1.build.${id}`, null);
    const c = checkBuild(raw);
    // Same rule as launch: a set stored under one id that says it is another is set aside, not trusted.
    if (c.value && c.value.id !== id) { c.bad.push(c.value); c.value = null; }
    if (c.value) {
      keep.push(id);
      if (c.bad.length) { fixed.push(`build.${id}`); await setAside(`build.${id}`, c.bad); await kv.set(`cj.v1.build.${id}`, c.value); }
    } else {
      fixed.push(`build.${id}`);
      // A missing set has nothing to set aside; its index entry simply goes. Anything present is merged into
      // quarantine, never written over what an earlier repair set aside.
      if (raw != null) await setAside(`build.${id}`, c.bad.length ? c.bad : [raw]);
    }
  }
  if (keep.length !== index.length) await kv.set("cj.v1.builds", keep);
  for (const id of keep) {
    const src = await kv.get<unknown>(`cj.v1.src.${id}`, null);
    if (src == null || typeof src === "string") continue;
    fixed.push(`src.${id}`); await setAside(`src.${id}`, [src]);
    if (kv.remove) await kv.remove(`cj.v1.src.${id}`); else await kv.set(`cj.v1.src.${id}`, "");
  }
  return fixed;
}

function cleanMeta(raw: Record<string, unknown>, c: MetaChecked): Record<string, unknown> {
  return { entitlement: c.entitlement, ...(c.proUsage ? { proUsage: c.proUsage } : {}), activity: c.activity, sessions: c.sessions, settings: c.settings, ...(raw.__keep ? {} : {}) };
}
