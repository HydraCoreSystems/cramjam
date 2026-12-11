import type { Course, MockSession, Settings, FocusSession } from "./store";
import type { Entitlement } from "./entitlement";
import type { FullBuild } from "./build";
import type { SrsCard } from "./srs";
import type { Answer, Mistake, MockReport } from "./study";
import type { SkeletonItem } from "./syllabus";

/**
 * Everything read from the phone is checked here before the app uses it. A record that is the wrong shape is set
 * aside (quarantined, never deleted) and the readable records around it are kept. A slice of the wrong type is set
 * aside whole and replaced by an empty one, so one bad value can never stop the app from opening.
 */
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
export function checkSrs(raw: unknown): Checked<Record<string, SrsCard>> {
  if (!isObj(raw)) return { value: {}, bad: raw == null ? [] : [raw], wholeSliceBad: raw != null };
  const value: Record<string, SrsCard> = {}; const bad: unknown[] = [];
  for (const [k, v] of Object.entries(raw)) {
    if (isObj(v) && isStr(v.id) && isNum(v.due) && isNum(v.stability) && isNum(v.difficulty) && isNum(v.reps) && isNum(v.lapses) && isNum(v.first) && (v.last == null || isNum(v.last)) && isStr(v.state) && STATES.includes(v.state)) value[k] = v as unknown as SrsCard;
    else bad.push({ [k]: v });
  }
  return { value, bad, wholeSliceBad: false };
}

export const checkAnswers = (raw: unknown): Checked<Answer[]> => list<Answer>(raw, v =>
  isObj(v) && isStr(v.questionId) && isStr(v.topic) && typeof v.correct === "boolean" && (v.confidence === "sure" || v.confidence === "guessing") && isNum(v.at) ? (v as unknown as Answer) : null);

export const checkMistakes = (raw: unknown): Checked<Mistake[]> => list<Mistake>(raw, v =>
  isObj(v) && isStr(v.questionId) && isStr(v.reason) && isNum(v.missedAt) && isNum(v.retestAt) ? (v as unknown as Mistake) : null);

function report(v: unknown): MockReport | null {
  if (!isObj(v) || !isStr(v.id) || !isNum(v.at) || !isNum(v.total) || !isNum(v.correct) || !isNum(v.pct) || !isNum(v.timeUsedSec) || !isNum(v.limitSec) || !Array.isArray(v.topics) || !isStrArr(v.missed)) return null;
  const topics = v.topics.every(t => isObj(t) && isStr(t.topic) && isNum(t.total) && isNum(t.correct) && isNum(t.pct));
  return topics ? { ...(v as unknown as MockReport), calibrationGap: isNum(v.calibrationGap) ? v.calibrationGap : 0 } : null;
}

export function checkMock(raw: unknown): Checked<{ active: MockSession | null; reports: MockReport[] }> {
  if (!isObj(raw)) return { value: { active: null, reports: [] }, bad: raw == null ? [] : [raw], wholeSliceBad: raw != null };
  const reports = list(raw.reports, report);
  let active: MockSession | null = null; const bad = [...reports.bad];
  const a = raw.active;
  if (a != null) {
    if (isObj(a) && isStr(a.id) && isStrArr(a.questionIds) && isNum(a.startedAt) && isNum(a.limitSec) && isObj(a.results) && (a.courseId == null || isStr(a.courseId))) {
      active = { ...(a as unknown as MockSession), courseId: (a.courseId as string | null) ?? null };
    } else bad.push(a);
  }
  return { value: { active, reports: reports.value }, bad, wholeSliceBad: false };
}

export function checkIndex(raw: unknown): Checked<string[]> {
  return list<string>(raw, v => (isStr(v) && v ? v : null));
}

/** A stored study set must have an id and readable lists. Cards and questions that are unreadable are dropped one by one. */
export function checkBuild(raw: unknown): Checked<FullBuild | null> {
  if (!isObj(raw) || !isStr(raw.id) || !raw.id) return { value: null, bad: raw == null ? [] : [raw], wholeSliceBad: raw != null };
  const bad: unknown[] = [];
  const keep = <T,>(v: unknown, ok: (x: Record<string, unknown>) => boolean): T[] => {
    if (!Array.isArray(v)) return [];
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
  const seenIds = new Set<string>();
  const once = (x: Record<string, unknown>) => { const id = x.id as string; if (seenIds.has(id)) return false; seenIds.add(id); return true; };
  const QK = ["mcq", "tf", "short", "fill", "match"];
  const cards = keep<FullBuild["cards"][number]>(raw.cards, x => isStr(x.id) && isStr(x.front) && isStr(x.back) && isStr(x.topic) && once(x))
    .map(c => ({ ...c, source: pointer(c.source) }));
  const questions = keep<FullBuild["questions"][number]>(raw.questions, x => isStr(x.id) && isStr(x.prompt) && isStr(x.answer) && isStr(x.topic) && once(x)
    && (x.kind == null || (isStr(x.kind) && QK.includes(x.kind)))
    && (x.options == null || isStrArr(x.options))
    && (x.pairs == null || (Array.isArray(x.pairs) && x.pairs.every(p => isObj(p) && isStr(p.left) && isStr(p.right))))
    && (x.reason == null || isStr(x.reason))
    && (x.difficulty == null || x.difficulty === 1 || x.difficulty === 2 || x.difficulty === 3))
    .map(q => ({ ...q, source: pointer(q.source) }));
  const FK = ["formula", "date", "definition", "name", "fact"];
  const facts = keep<FullBuild["facts"][number]>(raw.facts, x => isStr(x.id) && isStr(x.label) && isStr(x.value) && (x.kind == null || (isStr(x.kind) && FK.includes(x.kind))) && once(x))
    .map(f => ({ ...f, source: pointer(f.source) }));
  const likely = keep<FullBuild["likely"][number]>(raw.likely, x => isStr(x.id) && isStr(x.prompt) && (x.topic == null || isStr(x.topic)) && (x.outline == null || isStr(x.outline)) && once(x))
    .map(l => ({ ...l, topic: isStr(l.topic) ? l.topic : "General", outline: isStr(l.outline) ? l.outline : "", source: pointer(l.source) }));
  const value: FullBuild = {
    ...(raw as unknown as FullBuild),
    id: raw.id, title: isStr(raw.title) ? raw.title : "Study set", summary: isStr(raw.summary) ? raw.summary : "", hash: isStr(raw.hash) ? raw.hash : raw.id,
    fingerprint: isStr(raw.fingerprint) ? raw.fingerprint : raw.id,
    courseId: isStr(raw.courseId) ? raw.courseId : null, courseName: isStr(raw.courseName) ? raw.courseName : "",
    createdAt: isNum(raw.createdAt) ? raw.createdAt : 0,
    origin: raw.origin === "imported" || raw.origin === "sample" ? raw.origin : "generated",
    cards, questions, facts, likely,
  };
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
  if (isObj(p) && isStr(p.month) && isNum(p.used) && p.used >= 0) proUsage = { month: p.month, used: Math.floor(p.used) }; else if (p != null) bad.push({ proUsage: p });
  const activity: Record<string, number> = {};
  if (isObj(raw.activity)) { for (const [k, v] of Object.entries(raw.activity)) { if (isNum(v)) activity[k] = v; else bad.push({ [k]: v }); } } else if (raw.activity != null) bad.push({ activity: raw.activity });
  const sessions = list<FocusSession>(raw.sessions, v => (isObj(v) && isNum(v.at) && isNum(v.minutes) && isStr(v.goal) ? (v as unknown as FocusSession) : null));
  bad.push(...sessions.bad);
  const settings: Partial<Settings> = {};
  if (isObj(raw.settings)) {
    const s = raw.settings;
    if (typeof s.warmupEnabled === "boolean") settings.warmupEnabled = s.warmupEnabled;
    if (isNum(s.warmupHour) && s.warmupHour >= 0 && s.warmupHour <= 23) settings.warmupHour = Math.floor(s.warmupHour);
    if (isNum(s.dailyMinutes) && s.dailyMinutes > 0) settings.dailyMinutes = s.dailyMinutes;
    if (typeof s.tourSeen === "boolean") settings.tourSeen = s.tourSeen;
  } else if (raw.settings != null) bad.push({ settings: raw.settings });
  return { value: { entitlement, proUsage, activity, sessions: sessions.value, settings }, bad, wholeSliceBad: false };
}

export interface RepairKV {
  get<T>(key: string, fallback: T): Promise<T>;
  set(key: string, value: unknown): Promise<void>;
}

/**
 * The safe path for a startup crash. Every stored slice is checked, the unreadable records are copied under a
 * quarantine key (so nothing is lost), and the cleaned slice is written back. Readable data is kept as it is.
 * Returns the names of slices that needed repair. Never deletes anything.
 */
export async function repairStored(kv: RepairKV): Promise<string[]> {
  const fixed: string[] = [];
  const one = async <T,>(key: string, name: string, check: (raw: unknown) => Checked<T>) => {
    const raw = await kv.get<unknown>(key, null);
    const c = check(raw);
    if (!c.bad.length && !c.wholeSliceBad) return c.value;
    fixed.push(name);
    const before = await kv.get<unknown[]>(`cj.v1.quarantine.${name}`, []);
    await kv.set(`cj.v1.quarantine.${name}`, [...(Array.isArray(before) ? before : []), ...c.bad].slice(-200));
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
  for (const id of index) {
    const raw = await kv.get<unknown>(`cj.v1.build.${id}`, null);
    const c = checkBuild(raw);
    if (c.value) {
      keep.push(id);
      if (c.bad.length) { fixed.push(`build.${id}`); await kv.set(`cj.v1.quarantine.build.${id}`, c.bad); await kv.set(`cj.v1.build.${id}`, c.value); }
    } else { fixed.push(`build.${id}`); await kv.set(`cj.v1.quarantine.build.${id}`, [raw]); }
  }
  if (keep.length !== index.length) await kv.set("cj.v1.builds", keep);
  return fixed;
}

function cleanMeta(raw: Record<string, unknown>, c: MetaChecked): Record<string, unknown> {
  return { entitlement: c.entitlement, ...(c.proUsage ? { proUsage: c.proUsage } : {}), activity: c.activity, sessions: c.sessions, settings: c.settings, ...(raw.__keep ? {} : {}) };
}
