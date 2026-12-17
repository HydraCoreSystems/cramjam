import { ApiError, Api, AskMode, PurchaseClaim, ServerEntitlement, describeApiError, buildReceipt } from "./api";
import { BuildResponseError, FullBuild, normalizeBuild, isTopicRequest } from "./build";
import { DeckError, exportDeck, readDeck } from "./deck";
import { SAMPLE_BUILD_ID, SAMPLE_BUILD_RAW, SAMPLE_COURSE_NAME, sampleItems } from "./sample";
import type { EventName } from "./telemetry";
import { Counter, counterNow, normalizeCounter, EMPTY_COUNTER, Gate, gate } from "./counter";
import { CounterStore, StringKV } from "./counterStore";
import { dayKey, monthKey } from "./dates";
import { Entitlement, NO_ENTITLEMENT, ActiveSubLike, PurchaseLike, PurchaseOutcome, PRO_MONTHLY_BUILDS, PRODUCT_SKUS, applyActiveSubscriptions, applyPurchase, isPro } from "./entitlement";
import { DailyNotification, PlannedNotification, planDailyNotifications, planDatedNotifications } from "./notifPlan";
import { upcomingTests } from "./plan";
import { BackupError, exportBackup, readBackup } from "./backup";
import { QUARANTINE_CAP, checkAnswers, checkBuild, checkPending, checkCourses, checkIndex, checkMeta, checkMistakes, checkMock, checkSrs, type Checked } from "./repair";
import { MAX_BUILD_CHARS, MAX_SYLLABUS_CHARS, MIN_BUILD_CHARS, capText } from "./limits";
import { chunkText, topChunks } from "./retrieve";
import { Rating, SrsCard, reviewCard, reviewNew } from "./srs";
import {
  Answer, Mistake, MistakeReason, MockDifficulty, MockReport, MockResult, Question, SECONDS_PER_QUESTION,
  addMistake, assembleMock, fingerprint, gradeMock, importSharedDeck, resolveRetest,
} from "./study";
import { SkeletonItem, SyllabusDraft, confirmSkeleton, draftProblems, guessCourseName, mapSyllabusResponse, parseSyllabus, SyllabusResponseError } from "./syllabus";

// Ports: everything the store needs from the outside world, injected so tests run without a phone.

export interface JsonKV {
  get<T>(key: string, fallback: T): Promise<T>;
  set(key: string, value: unknown): Promise<void>;
  remove(key: string): Promise<void>;
}
export interface AuthPort {
  supported(): boolean;
  current(): Promise<{ user: string } | null>;
  signIn(): Promise<{ user: string } | null>;
  signOut(): Promise<void>;
}
export interface NotifierPort {
  /** Replaces every Finale notification with exactly these. Resolves false when permission is denied. */
  sync(dated: PlannedNotification[], daily: DailyNotification[]): Promise<boolean>;
}
export interface Deps {
  kv: JsonKV;
  keychain: StringKV;
  appString: StringKV;
  api: Api;
  sha256: (s: string) => Promise<string>;
  now: () => number;
  newId: () => string;
  auth: AuthPort;
  notifier: NotifierPort;
  /** Counts a product event. Optional, never throws, never carries student content. */
  track?: (name: EventName, tag?: string) => void;
}

export interface Course { id: string; name: string; createdAt: number; items: SkeletonItem[]; /** The bundled sample class. Kept apart from every real total. */ sample?: boolean }
export interface Settings { warmupEnabled: boolean; warmupHour: number; dailyMinutes: number; tourSeen: boolean }
export interface FocusSession { at: number; minutes: number; goal: string }
export interface MockSession { id: string; courseId: string | null; questionIds: string[]; startedAt: number; limitSec: number; difficulty: MockDifficulty; results: Record<string, MockResult> }

export interface AppState {
  ready: boolean;
  counter: Counter;
  entitlement: Entitlement;
  proUsage: { month: string; used: number };
  user: { id: string } | null;
  courses: Course[];
  builds: Record<string, FullBuild>;
  srs: Record<string, SrsCard>;
  answers: Answer[];
  mistakes: Mistake[];
  activity: Record<string, number>;
  sessions: FocusSession[];
  mock: { active: MockSession | null; reports: MockReport[] };
  settings: Settings;
  /** True while the last attempt to save to this device failed. Shown to the student, retried on the next change. */
  saveFailed: boolean;
  /** Names of stored slices that had unreadable records at launch. The records are set aside, not deleted. */
  repaired: string[];
  /** Whether the server lets free accounts read recordings. Null until the server has said. */
  freeAudio: boolean | null;
  /** Monthly server ceilings as the server itself last reported them. Null until it has. */
  serverLimits: ServerEntitlement["limits"] | null;
}

export const DEFAULT_SETTINGS: Settings = { warmupEnabled: true, warmupHour: 18, dailyMinutes: 60, tourSeen: false };

export const initialState = (now: number): AppState => ({
  ready: false,
  counter: EMPTY_COUNTER,
  entitlement: NO_ENTITLEMENT,
  proUsage: { month: monthKey(now), used: 0 },
  user: null,
  courses: [],
  builds: {},
  srs: {},
  answers: [],
  mistakes: [],
  activity: {},
  sessions: [],
  mock: { active: null, reports: [] },
  settings: DEFAULT_SETTINGS,
  saveFailed: false,
  repaired: [],
  freeAudio: null,
  serverLimits: null,
});

/** `before` is the Boost balance when the spend was journaled. It is only used to tell "not yet applied" from "something else changed the balance since". */
type BuildSpend = { source: "free" | "pro" | "boost"; month: string; target: number; before?: number };
type PendingBuild = {
  requestId: string; id: string; fingerprint: string; courseId: string | null;
  examDate: string | null; startedAt: number; spend?: BuildSpend;
  /** The account this job belongs to. A job from another account is never recovered or spent here. */
  userId?: string | null;
};
const BUILD_RETRY_WINDOW = 7 * 24 * 60 * 60 * 1000;

const K = {
  pendingBuilds: "cj.v1.pendingBuilds",
  meta: "cj.v1.meta", courses: "cj.v1.courses", srs: "cj.v1.srs", answers: "cj.v1.answers", mistakes: "cj.v1.mistakes",
  mock: "cj.v1.mock", index: "cj.v1.builds", quarantine: (name: string) => `cj.v1.quarantine.${name}`, build: (id: string) => `cj.v1.build.${id}`, src: (id: string) => `cj.v1.src.${id}`,
};
type Slice = "meta" | "courses" | "srs" | "answers" | "mistakes" | "mock" | "builds";

const ANSWER_LOG_CAP = 5000;
/** The sample's own answers are kept apart and capped on their own, so practicing the sample can never push a real answer out. */
const SAMPLE_ANSWER_CAP = 300;
const ACTIVITY_KEEP_DAYS = 400;

// Result types ---------------------------------------------------------------

export type PaywallReason = "build" | "course" | "mock" | "pro-exhausted" | "server-build-limit" | "server-ask-limit";
export type BuildGateResult =
  | { allowed: true; source: "free" | "pro" | "boost" }
  | { allowed: false; reason: "build" | "pro-exhausted" };

export type BuildOutcome =
  | { status: "ok"; build: FullBuild; spent: "free" | "pro" | "boost" }
  | { status: "cached"; build: FullBuild }
  | { status: "paywall"; reason: PaywallReason }
  | { status: "needs-signin" }
  | { status: "error"; message: string }
  | { status: "invalid"; message: string }
  | { status: "busy" };

export type SyllabusOutcome =
  | { ok: true; draft: SyllabusDraft; dropped: number; truncated: boolean; buildsSpent: 0 }
  | { ok: false; message: string; draft: SyllabusDraft; buildsSpent: 0; needsSignIn?: boolean };

export type CourseOutcome =
  | { ok: true; course: Course }
  | { ok: false; reason: "paywall" }
  | { ok: false; reason: "invalid"; problems: string[] };

export type AskOutcome =
  | { status: "ok"; answer: string; pointers: { label: string; quote?: string }[] }
  | { status: "needs-signin" }
  | { status: "paywall"; reason: PaywallReason }
  | { status: "error"; message: string };

function claimOf(p: { productId: string; purchaseToken?: string | null; platform?: string | null }): PurchaseClaim | null {
  if (!p.purchaseToken || p.purchaseToken.length < 10 || !(PRODUCT_SKUS as readonly string[]).includes(p.productId)) return null;
  const platform = p.platform === "android" ? "google" : p.platform === "ios" ? "apple" : null;
  return platform ? { platform, productId: p.productId, token: p.purchaseToken } : null;
}

export class AppStore {
  private s: AppState;
  private listeners = new Set<() => void>();
  private counter: CounterStore;
  private dirty = new Set<Slice>();
  private dirtyBuilds = new Set<string>();
  private chain: Promise<void> = Promise.resolve();
  private building = false;

  constructor(private d: Deps) {
    this.s = initialState(d.now());
    this.counter = new CounterStore(d.keychain, d.appString, d.now);
  }

  subscribe = (fn: () => void) => { this.listeners.add(fn); return () => { this.listeners.delete(fn); }; };
  getState = () => this.s;

  // Loading and saving --------------------------------------------------------

  private readonly quarantinedBuilds = new Set<string>();

  async init(): Promise<void> {
    const now = this.d.now();
    // Startup reads fail soft: a storage, keychain or sign in failure leaves the app running
    // signed out with empty data, never aborts it.
    const kv = { get: async <T,>(key: string, fallback: T): Promise<T> => { try { return (await this.d.kv.get<T>(key, fallback)) ?? fallback; } catch { return fallback; } } };
    const [metaRaw, coursesRaw, srsRaw, answersRaw, mistakesRaw, mockRaw, indexRaw, counter, user] = await Promise.all([
      kv.get<unknown>(K.meta, null),
      kv.get<unknown>(K.courses, null),
      kv.get<unknown>(K.srs, null),
      kv.get<unknown>(K.answers, null),
      kv.get<unknown>(K.mistakes, null),
      kv.get<unknown>(K.mock, null),
      kv.get<unknown>(K.index, null),
      this.counter.load().catch(() => this.counter.value),
      Promise.resolve().then(() => this.d.auth.current()).catch(() => null),
    ]);
    // Every slice is checked. Unreadable records are set aside under a quarantine key, readable ones are kept.
    const repaired: string[] = [];
    /** Slices whose bad records are safely set aside, so the cleaned version can be written back. */
    const writeBack = new Set<string>();
    const take = async <T,>(name: string, c: Checked<T>): Promise<T> => {
      if (c.bad.length || c.wholeSliceBad) { repaired.push(name); if (await this.quarantine(name, c.bad)) writeBack.add(name); }
      return c.value;
    };
    const meta = await take("meta", checkMeta(metaRaw));
    const courses = await take("courses", checkCourses(coursesRaw));
    const srs = await take("srs", checkSrs(srsRaw));
    const answers = await take("answers", checkAnswers(answersRaw));
    const mistakes = await take("mistakes", checkMistakes(mistakesRaw));
    const mock = await take("mock", checkMock(mockRaw));
    const index = await take("builds", checkIndex(indexRaw));
    // The record of unfinished builds is checked at launch like every other slice. A damaged entry is set aside and
    // the rest are kept, so a good journaled spend is never lost to a bad neighbor.
    const pendingRaw = await kv.get<unknown>(K.pendingBuilds, null);
    const pendingChecked = checkPending(pendingRaw);
    if (pendingChecked.bad.length || pendingChecked.wholeSliceBad) {
      repaired.push("pendingBuilds");
      if (await this.quarantine("pendingBuilds", pendingChecked.bad)) await this.d.kv.set(K.pendingBuilds, pendingChecked.value).catch(() => undefined);
    }
    const loaded = await Promise.all(index.map(async id => {
      const c = checkBuild(await kv.get<unknown>(K.build(id), null));
      // A set stored under one id that says it is another is set aside, not trusted under either name.
      if (c.value && c.value.id !== id) { c.bad.push(c.value); c.value = null; }
      if (!c.value) this.quarantinedBuilds.add(id);
      return take(`build.${id}`, c);
    }));
    const builds: Record<string, FullBuild> = {};
    for (const b of loaded) if (b) builds[b.id] = b;
    const month = monthKey(now);
    const proUsage = meta.proUsage && meta.proUsage.month >= month ? meta.proUsage : { month, used: 0 };
    this.s = {
      ...this.s,
      ready: true,
      counter,
      entitlement: { ...NO_ENTITLEMENT, ...meta.entitlement },
      proUsage,
      user: user ? { id: user.user } : null,
      courses, builds, srs, answers, mistakes, mock,
      activity: meta.activity,
      sessions: meta.sessions,
      settings: { ...DEFAULT_SETTINGS, ...meta.settings },
      repaired,
    };
    this.migrateSample();
    // Cleaned slices are written back once, so a bad record is not set aside again on every launch. Only done for
    // slices whose bad records were kept in quarantine first.
    for (const name of writeBack) {
      if (name.startsWith("build.")) this.dirtyBuilds.add(name.slice(6));
      else this.dirty.add(name as Slice);
    }
    if (writeBack.size) { this.dirty.add("builds"); this.chain = this.chain.then(() => this.writeDirty()).catch(() => undefined); }
    this.emit();
    void this.syncNotifications();
  }

  /**
   * A sample class made by an older version has no sample flag, so it would count in the plan, the home screen and the
   * reminders. It is found through its sample study set, never by its name alone, and flagged so every real total
   * leaves it out and one remove action takes it away.
   */
  private migrateSample() {
    const sampleBuilds = Object.values(this.s.builds).filter(b => b.origin === "sample");
    if (!sampleBuilds.length) return;
    const ids = new Set(sampleBuilds.map(b => b.courseId).filter((x): x is string => !!x));
    if (!this.s.courses.some(c => ids.has(c.id) && !c.sample)) return;
    this.s = { ...this.s, courses: this.s.courses.map(c => (ids.has(c.id) && !c.sample ? { ...c, sample: true } : c)) };
    this.dirty.add("courses");
  }

  /** Keeps what could not be read, so nothing is lost. Merges with what was set aside before. */
  private async quarantine(name: string, bad: unknown[]): Promise<boolean> {
    try {
      const key = K.quarantine(name);
      const before = await this.d.kv.get<unknown[]>(key, []);
      await this.d.kv.set(key, [...(Array.isArray(before) ? before : []), ...bad].slice(-QUARANTINE_CAP));
      return true;
    } catch { return false; /* setting aside never blocks opening the app */ }
  }

  private emit() { for (const l of this.listeners) l(); }

  private commit(patch: Partial<AppState>, dirty: Slice[], buildIds: string[] = []) {
    this.s = { ...this.s, ...patch };
    dirty.forEach(x => this.dirty.add(x));
    buildIds.forEach(id => this.dirtyBuilds.add(id));
    this.emit();
    this.chain = this.chain.then(() => this.writeDirty()).catch(() => undefined);
  }

  private async writeDirty(): Promise<void> {
    const dirty = [...this.dirty];
    const builds = [...this.dirtyBuilds];
    this.dirty.clear();
    this.dirtyBuilds.clear();
    const s = this.s;
    const { kv } = this.d;
    const jobs: Promise<void>[] = [];
    for (const slice of dirty) {
      if (slice === "meta") jobs.push(kv.set(K.meta, { entitlement: s.entitlement, proUsage: s.proUsage, activity: s.activity, sessions: s.sessions, settings: s.settings }));
      if (slice === "courses") jobs.push(kv.set(K.courses, s.courses));
      if (slice === "srs") jobs.push(kv.set(K.srs, s.srs));
      if (slice === "answers") jobs.push(kv.set(K.answers, s.answers));
      if (slice === "mistakes") jobs.push(kv.set(K.mistakes, s.mistakes));
      if (slice === "mock") jobs.push(kv.set(K.mock, s.mock));
      if (slice === "builds") jobs.push((async () => {
        const stored = checkIndex(await kv.get<unknown>(K.index, null)).value;
        const deleted = new Set(builds.filter(id => !s.builds[id] && !this.quarantinedBuilds.has(id)));
        await kv.set(K.index, [...new Set([...stored.filter(id => !deleted.has(id)), ...Object.keys(s.builds)])]);
      })());
    }
    for (const id of builds) {
      const b = s.builds[id];
      jobs.push(b ? kv.set(K.build(id), b) : this.quarantinedBuilds.has(id) ? Promise.resolve() : kv.remove(K.build(id)));
    }
    try {
      await Promise.all(jobs);
      if (this.s.saveFailed) { this.s = { ...this.s, saveFailed: false }; this.emit(); }
    } catch {
      // Keep everything in memory and try again with the next change.
      dirty.forEach(x => this.dirty.add(x));
      builds.forEach(x => this.dirtyBuilds.add(x));
      this.markSaveFailed();
    }
  }

  private markSaveFailed() {
    if (!this.s.saveFailed) { this.s = { ...this.s, saveFailed: true }; this.emit(); }
  }

  /** Resolves when every change so far is on disk. */
  async flush(): Promise<void> { await this.chain; }

  // Allowance and gates -------------------------------------------------------

  isPro(): boolean { return isPro(this.s.entitlement, this.d.now()); }

  /** Where the next Study Build would be paid from, or why it is blocked. */
  /** Pro builds used this calendar month. A count from an earlier month reads as zero, even if the app stayed open across midnight. */
  proUsed(): number {
    const u = this.s.proUsage;
    return u.month >= monthKey(this.d.now()) ? u.used : 0;
  }

  buildGate(): BuildGateResult {
    const e = this.s.entitlement;
    const pro = this.isPro();
    if (pro) {
      if (this.proUsed() < PRO_MONTHLY_BUILDS) return { allowed: true, source: "pro" };
    } else if (gate("build", this.s.counter, false, this.d.now()).allowed) {
      return { allowed: true, source: "free" };
    }
    if (e.boosts > 0) return { allowed: true, source: "boost" };
    return { allowed: false, reason: pro ? "pro-exhausted" : "build" };
  }
  courseGate(): Gate { return gate("course", this.s.counter, this.isPro(), this.d.now()); }
  mockGate(): Gate { return gate("mock", this.s.counter, this.isPro(), this.d.now()); }

  // Account -------------------------------------------------------------------

  async signIn(): Promise<boolean> {
    const r = await this.d.auth.signIn().catch(() => null);
    if (!r) return false;
    this.commit({ user: { id: r.user } }, []);
    this.d.track?.("signin_ok");
    return true;
  }

  async signOut(): Promise<void> {
    await this.d.auth.signOut().catch(() => undefined);
    this.commit({ user: null }, []);
  }

  /** True when there is an account on this device. Anything that goes through Finale's server needs one. */
  isSignedIn(): Promise<boolean> { return this.signedIn(); }

  private async signedIn(): Promise<boolean> {
    if (this.s.user) return true;
    const cur = await this.d.auth.current().catch(() => null);
    if (cur) { this.commit({ user: { id: cur.user } }, []); return true; }
    return false;
  }

  // Syllabus First ------------------------------------------------------------

  /** Reads a syllabus through the server. Never spends a Study Build, on either tier. */
  async parseSyllabusText(text: string): Promise<SyllabusOutcome> {
    const capped = capText(text, MAX_SYLLABUS_CHARS);
    const guess = guessCourseName(capped.text);
    if (!(await this.signedIn())) return { ok: false, message: describeApiError(new ApiError("unauthorized", "Sign in to read your syllabus.", 401), "syllabus"), draft: parseSyllabus(guess).draft, buildsSpent: 0, needsSignIn: true };
    try {
      const raw = await this.d.api.syllabus(capped.text);
      const mapped = mapSyllabusResponse(raw, this.d.newId);
      const { draft } = parseSyllabus(guess, mapped);
      return { ok: true, draft, dropped: mapped.dropped, truncated: capped.truncated, buildsSpent: 0 };
    } catch (e) {
      const message = e instanceof SyllabusResponseError ? e.message : describeApiError(e, "syllabus");
      return { ok: false, message, draft: parseSyllabus(guess).draft, buildsSpent: 0, ...(e instanceof ApiError && e.kind === "unauthorized" ? { needsSignIn: true } : {}) };
    }
  }

  /**
   * Adds the bundled sample class and study set. It needs no account, makes no server call and spends nothing,
   * so a new student can see the loop before signing in. Opening it twice adds it once.
   */
  addSample(): { courseId: string; buildId: string } {
    const now = this.d.now();
    let course = this.s.courses.find(c => c.sample); // flagged only: a real same-name class is never adopted
    if (!course) {
      course = { id: this.d.newId(), name: SAMPLE_COURSE_NAME, createdAt: now, items: sampleItems(now, this.d.newId), sample: true };
      this.commit({ courses: [...this.s.courses, course] }, ["courses"]);
      void this.syncNotifications();
    }
    if (!this.s.builds[SAMPLE_BUILD_ID]) {
      const build = normalizeBuild(SAMPLE_BUILD_RAW, { id: SAMPLE_BUILD_ID, hash: SAMPLE_BUILD_ID, courseId: course.id, courseName: course.name, now, origin: "sample" });
      this.commit({ builds: { ...this.s.builds, [SAMPLE_BUILD_ID]: build } }, ["builds"], [SAMPLE_BUILD_ID]);
    }
    this.d.track?.("sample_opened");
    return { courseId: course.id, buildId: SAMPLE_BUILD_ID };
  }

  /** Saves the course only after the student accepts the confirmed skeleton. */
  async confirmCourse(draft: SyllabusDraft): Promise<CourseOutcome> {
    const problems = draftProblems(draft);
    if (problems.length) return { ok: false, reason: "invalid", problems: problems.map(p => p.message) };
    const confirmed = confirmSkeleton(draft, true);
    if (!confirmed) return { ok: false, reason: "invalid", problems: ["Nothing to save."] };
    if (!this.courseGate().allowed) return { ok: false, reason: "paywall" };
    const course: Course = { id: this.d.newId(), name: confirmed.courseName, createdAt: this.d.now(), items: confirmed.items };
    // A Pro student's course is paid for by Pro. Counting it would spend the free allowance they never used,
    // and they would find it gone if the subscription lapsed.
    if (!this.isPro()) this.counter.value = await this.counter.bump("courses");
    this.commit({ courses: [...this.s.courses, course], counter: this.counter.value }, ["courses"]);
    void this.syncNotifications();
    this.d.track?.("course_saved");
    return { ok: true, course };
  }

  updateCourseItems(courseId: string, items: SkeletonItem[]) {
    this.commit({ courses: this.s.courses.map(c => (c.id === courseId ? { ...c, items } : c)) }, ["courses"]);
    void this.syncNotifications();
  }

  /** Deleting a course keeps its builds as shared style decks. The courses counter never goes back down. */
  deleteCourse(courseId: string) {
    if (this.s.courses.find(c => c.id === courseId)?.sample) return this.removeSample();
    const builds = { ...this.s.builds };
    const touched: string[] = [];
    for (const b of Object.values(builds)) if (b.courseId === courseId) { builds[b.id] = { ...b, courseId: null }; touched.push(b.id); }
    this.commit({ courses: this.s.courses.filter(c => c.id !== courseId), builds }, ["courses"], touched);
    void this.syncNotifications();
  }

  // Study Build ---------------------------------------------------------------

  nextExamDate(courseId: string | null): string | null {
    if (!courseId) return null;
    const c = this.s.courses.find(x => x.id === courseId);
    if (!c) return null;
    const t = upcomingTests([c], this.d.now()).find(x => x.item.kind === "exam") ?? upcomingTests([c], this.d.now())[0];
    return t ? t.item.date : null;
  }

  async runBuild(input: { text: string; courseId: string | null }): Promise<BuildOutcome> {
    if (this.building) return { status: "busy" };
    const capped = capText(input.text, MAX_BUILD_CHARS);
    if (capped.text.length < MIN_BUILD_CHARS && !isTopicRequest(capped.text)) {
      return { status: "invalid", message: "Add a little more material first. A page of notes or more works best." };
    }
    this.building = true;
    try {
      const hash = await this.d.sha256(fingerprint(capped.text));
      const course = this.s.courses.find(c => c.id === input.courseId) ?? null;
      const courseId = course?.id ?? null;
      const examDate = this.nextExamDate(courseId);
      const id = (await this.d.sha256(`${fingerprint(capped.text)}\n${courseId ?? ""}\n${examDate ?? ""}`)).slice(0, 12);
      const signedIn = await this.signedIn();
      const key = await this.d.sha256(JSON.stringify([this.s.user?.id, capped.text, courseId, examDate]));
      const rawPending = await this.d.kv.get<unknown>(K.pendingBuilds, {});
      const checkedPending = checkPending(rawPending, this.d.now());
      // Entries that are not a usable job are set aside, never trusted and never allowed to wedge a build.
      if (checkedPending.bad.length || checkedPending.wholeSliceBad) {
        // The cleaned record replaces the stored one on the next save, so a bad entry must be safely set aside first.
        const kept = await this.quarantine("pendingBuilds", checkedPending.bad.length ? checkedPending.bad : [rawPending]);
        if (!kept) return this.buildSaveError("FinaleIt could not set aside a damaged build record. Free up space and try again.");
      }
      const pending = checkedPending.value as Record<string, PendingBuild>;
      const now = this.d.now();
      for (const [jobKey, job] of Object.entries(pending)) {
        if (job && now - job.startedAt >= BUILD_RETRY_WINDOW && !job.spend) delete pending[jobKey];
      }
      let job: PendingBuild | undefined = pending[key];
      const retry = !!job;
      const legacy = this.s.builds[hash.slice(0, 12)];
      const hit = this.s.builds[id] ?? (legacy && legacy.courseId === courseId ? legacy : undefined);
      if (hit && !job) return { status: "cached", build: hit };
      // The account comes first. A signed out phone cannot know the student's allowance, so it must not be told
      // the allowance is spent. The gate is asked again with the account in place, and a free build that is
      // still allowed runs straight after signing in.
      if (!signedIn) { this.d.track?.("needs_signin"); return { status: "needs-signin" }; }
      const gate = this.buildGate();
      if (!retry && !gate.allowed) {
        this.d.track?.("paywall_shown", gate.reason);
        return { status: "paywall", reason: gate.reason };
      }
      if (!job) {
        job = { requestId: await this.d.sha256(JSON.stringify([key, this.d.newId(), now])), id, fingerprint: hash, courseId, examDate, startedAt: now, userId: this.s.user?.id ?? null };
        pending[key] = job;
      }
      const verified = await this.savePendingBuilds(pending);
      if (!verified || !/^[A-Za-z0-9_-]{8,80}$/.test(job.requestId)) {
        return this.buildSaveError("FinaleIt could not save this build request. Free up space and try again.");
      }

      // A journaled spend already has a validated receipt and a verified set on disk.
      // Recover it locally, including after the server's retry window has expired.
      for (const [jobKey, other] of Object.entries(pending)) {
        if (!other.spend) continue;
        // Only this account's own jobs. A job from another account stays untouched for when that account is back.
        if ((other.userId ?? this.s.user?.id ?? null) !== (this.s.user?.id ?? null)) continue;
        const stored = this.s.builds[other.id] ?? checkBuild(await this.d.kv.get<unknown>(K.build(other.id), null)).value;
        const saved = stored && stored.id === other.id ? stored : null;
        if (!saved || !(await this.applyBuildSpend(other.spend))) return this.buildSaveError();
        delete pending[jobKey];
        if (!(await this.savePendingBuilds(pending))) return this.buildSaveError();
        this.commit({ builds: { ...this.s.builds, [saved.id]: saved } }, []);
        if (jobKey === key) return { status: "ok", build: saved, spent: other.spend.source };
      }
      const source = gate.allowed ? gate.source : undefined;
      this.d.track?.("build_started", source);
      let raw: unknown;
      try {
        raw = await this.d.api.build({ requestId: job.requestId, fingerprint: hash, text: capped.text, courseName: course?.name ?? "", courseId, examDate, source });
      } catch (e) {
        // A refusal on a retry cannot disprove an earlier ambiguous outcome.
        if (!retry && e instanceof ApiError && (e.kind === "limit" || e.kind === "unauthorized" ||
          (e.kind === "rejected" && e.status !== 409))) {
          delete pending[key];
          await this.savePendingBuilds(pending);
        }
        if (e instanceof ApiError && e.kind === "limit") { this.d.track?.("paywall_shown", "server-build-limit"); return { status: "paywall", reason: "server-build-limit" }; }
        if (e instanceof ApiError && e.kind === "unauthorized") { this.d.track?.("needs_signin", "expired"); return { status: "needs-signin" }; }
        this.d.track?.("build_failed", e instanceof ApiError ? e.kind : "error");
        return { status: "error", message: describeApiError(e, "build") };
      }

      const receipt = buildReceipt(raw, job.requestId);
      if (!receipt) {
        return { status: "error", message: describeApiError(new ApiError("bad-response", ""), "build") };
      }
      let build: FullBuild;
      try {
        build = normalizeBuild(raw, { id, hash, courseId, courseName: course?.name ?? "", now, origin: "generated", sourceText: isTopicRequest(capped.text) ? undefined : capped.text });
      } catch {
        return { status: "error", message: describeApiError(new ApiError("bad-response", ""), "build") };
      }

      if (!hit) {
        const save = this.chain.then(() => this.persistBuild(id, build, capped.text));
        this.chain = save.then(() => undefined);
        if (!(await save)) return this.buildSaveError();
      }
      if (receipt.source) {
        if (!job.spend) {
          const free = counterNow(this.counter.value, this.d.now());
          const month = monthKey(this.d.now());
          job.spend = receipt.source === "free" ? { source: "free", month: free.month, target: free.builds + 1 }
            : receipt.source === "pro" ? { source: "pro", month: this.s.proUsage.month > month ? this.s.proUsage.month : month, target: this.proUsed() + 1 }
              : { source: "boost", month, target: Math.max(0, this.s.entitlement.boosts - 1), before: this.s.entitlement.boosts };
          if (!(await this.savePendingBuilds(pending))) return this.buildSaveError();
        }
        if (!(await this.applyBuildSpend(job.spend))) return this.buildSaveError();
      }
      delete pending[key];
      if (!(await this.savePendingBuilds(pending))) return this.buildSaveError();
      this.commit({ builds: { ...this.s.builds, [id]: hit ?? build } }, []);
      this.d.track?.("build_ok", receipt.source ?? undefined);
      return receipt.source ? { status: "ok", build: hit ?? build, spent: receipt.source } : { status: "cached", build: hit ?? build };
    } catch {
      return this.buildSaveError();
    } finally {
      this.building = false;
    }
  }

  private async savePendingBuilds(pending: Record<string, PendingBuild>): Promise<boolean> {
    const { kv } = this.d;
    try {
      await kv.set(K.pendingBuilds, pending);
      return JSON.stringify(await kv.get<unknown>(K.pendingBuilds, null)) === JSON.stringify(pending);
    } catch {
      return false;
    }
  }

  private buildSaveError(message = "This phone could not finish saving your Study Build or its allowance. Free up space, then retry within 7 days with the material, class and exam date unchanged."): BuildOutcome {
    this.markSaveFailed();
    return { status: "error", message };
  }

  /**
   * Writes the source, the set and the index entry, then reads all three back and compares the content, not just
   * the shape: the source must come back word for word and the set exactly as written. The stored index is merged,
   * never rebuilt from memory alone, so an id set aside at launch is not dropped from the index by a later build.
   * On any throw or mismatch the half written set and source are removed and the index is put back as it was,
   * best effort, so nothing points at a set that is not there. False when any of it did not stick.
   */
  private async persistBuild(id: string, build: FullBuild, text: string): Promise<boolean> {
    const { kv } = this.d;
    let before: string[] | undefined;
    const undo = async () => {
      if (!before) return;
      await kv.remove(K.build(id)).catch(() => undefined);
      await kv.remove(K.src(id)).catch(() => undefined);
      await kv.set(K.index, before).catch(() => undefined);
    };
    try {
      before = checkIndex(await kv.get<unknown>(K.index, null)).value;
      await kv.set(K.src(id), text);
      await kv.set(K.build(id), build);
      const ids = Array.from(new Set([...before, ...Object.keys(this.s.builds), id]));
      await kv.set(K.index, ids);
      const [srcBack, back, idx] = await Promise.all([
        kv.get<unknown>(K.src(id), null), kv.get<FullBuild | null>(K.build(id), null), kv.get<unknown>(K.index, null),
      ]);
      const kept = srcBack === text && !!back && JSON.stringify(back) === JSON.stringify(build) && JSON.stringify(idx) === JSON.stringify(ids);
      if (!kept) await undo();
      return kept;
    } catch {
      await undo();
      return false;
    }
  }

  /** Reapply an absolute journal target after an interrupted write, without spending twice. */
  private async applyBuildSpend(spend: BuildSpend): Promise<boolean> {
    const { source, month, target } = spend;
    if (source === "free") {
      const current = normalizeCounter(this.counter.value, month);
      if (current.month > month) return true;
      const next = { ...current, month, builds: Math.max(current.builds, target) };
      const kept = await this.counter.saveBuildSpend(next);
      this.commit({ counter: this.counter.value }, []);
      return kept;
    }
    if (source === "pro" && this.s.proUsage.month > month) return true;
    const want = source === "pro" ? { month, used: Math.max(this.s.proUsage.month === month ? this.s.proUsage.used : 0, target) } : null;
    // Boost is applied only while the balance is still exactly what it was when the spend was journaled. If a purchase
    // or a restore changed it since, the server's own decrement is already part of what came back, and a later larger
    // balance is never clamped down to an old target.
    const boosts = source === "boost" && spend.before !== undefined && this.s.entitlement.boosts === spend.before ? target : this.s.entitlement.boosts;
    this.commit(want ? { proUsage: want } : { entitlement: { ...this.s.entitlement, boosts } }, ["meta"]);
    for (let attempt = 0; attempt < 2; attempt++) {
      if (attempt) this.commit({}, ["meta"]);
      await this.flush();
      const meta = await this.d.kv.get<{ proUsage?: { month?: unknown; used?: unknown }; entitlement?: { boosts?: unknown } } | null>(K.meta, null).catch(() => null);
      if (want ? meta?.proUsage?.month === month && meta?.proUsage?.used === want.used : meta?.entitlement?.boosts === boosts) return true;
    }
    return false;
  }

  async sourceText(buildId: string): Promise<string | null> {
    // A source stored as anything but text is not handed to chunking or a backup as if it were text.
    const t = await this.d.kv.get<unknown>(K.src(buildId), null).catch(() => null);
    return typeof t === "string" ? t : null;
  }

  /**
   * One action removes the sample: its class, its study set and its source, its cards' review state, its answers and
   * mistakes, and any mock taken on it. Nothing else changes and nothing is given back or taken off an allowance,
   * because the sample never spent one.
   */
  removeSample() {
    const sampleCourses = new Set(this.s.courses.filter(c => c.sample).map(c => c.id));
    const sampleBuilds = Object.values(this.s.builds).filter(b => b.origin === "sample" || (b.courseId && sampleCourses.has(b.courseId)));
    const cardIds = new Set(sampleBuilds.flatMap(b => b.cards.map(c => c.id)));
    const questionIds = new Set(sampleBuilds.flatMap(b => b.questions.map(q => q.id)));
    const builds = { ...this.s.builds };
    for (const b of sampleBuilds) { delete builds[b.id]; void this.d.kv.remove(K.src(b.id)); }
    const srs = Object.fromEntries(Object.entries(this.s.srs).filter(([id]) => !cardIds.has(id)));
    const a = this.s.mock.active;
    const activeIsSample = !!a && (a.courseId ? sampleCourses.has(a.courseId) : a.questionIds.every(id => questionIds.has(id)));
    this.commit({
      courses: this.s.courses.filter(c => !c.sample),
      builds, srs,
      answers: this.s.answers.filter(x => !questionIds.has(x.questionId)),
      mistakes: this.s.mistakes.filter(m => !questionIds.has(m.questionId)),
      mock: { active: activeIsSample ? null : a, reports: this.s.mock.reports.filter(r => !(r.courseId && sampleCourses.has(r.courseId))) },
    }, ["courses", "builds", "srs", "answers", "mistakes", "mock"], sampleBuilds.map(b => b.id));
    void this.syncNotifications();
  }

  deleteBuild(buildId: string) {
    if (this.s.builds[buildId]?.origin === "sample") return this.removeSample();
    const builds = { ...this.s.builds };
    delete builds[buildId];
    void this.d.kv.remove(K.src(buildId));
    this.commit({ builds }, ["builds"], [buildId]);
  }

  // Deck sharing --------------------------------------------------------------

  async exportDeckFile(buildId: string): Promise<string | null> {
    const b = this.s.builds[buildId];
    return b ? exportDeck(b, this.d.now(), this.d.sha256) : null;
  }

  /** Opening a friend's deck spends no Study Build and creates no course. */
  async importDeckFile(text: string): Promise<{ ok: true; build: FullBuild; buildsSpent: 0; existed: boolean } | { ok: false; message: string }> {
    try {
      const file = await readDeck(text, this.d.sha256);
      const id = `i${file.checksum.slice(0, 11)}`;
      const existing = this.s.builds[id];
      if (existing) return { ok: true, ...importSharedDeck(existing), build: existing, existed: true };
      const build = normalizeBuild(file.payload, { id, hash: file.checksum, courseId: null, courseName: "", now: this.d.now(), origin: "imported" });
      this.commit({ builds: { ...this.s.builds, [id]: build } }, ["builds"], [id]);
      return { ok: true, build, buildsSpent: 0, existed: false };
    } catch (e) {
      return { ok: false, message: e instanceof DeckError || e instanceof BuildResponseError ? e.message : "That file could not be opened as a deck." };
    }
  }

  // Cards, answers, mistakes --------------------------------------------------

  private examCap(courseId: string | null): number | null {
    const c = courseId ? this.s.courses.find(x => x.id === courseId) : null;
    if (!c) return null;
    return upcomingTests([c], this.d.now())[0]?.at ?? null;
  }

  private bumpActivity(n = 1): Record<string, number> {
    const key = dayKey(this.d.now());
    const a = { ...this.s.activity, [key]: (this.s.activity[key] ?? 0) + n };
    const keys = Object.keys(a).sort();
    for (const k of keys.slice(0, Math.max(0, keys.length - ACTIVITY_KEEP_DAYS))) delete a[k];
    return a;
  }

  reviewCard(cardId: string, rating: Rating) {
    const now = this.d.now();
    const build = Object.values(this.s.builds).find(b => b.cards.some(c => c.id === cardId));
    const sample = build?.origin === "sample";
    const opts = { capAt: sample ? undefined : this.examCap(build?.courseId ?? null) };
    const prev = this.s.srs[cardId];
    const next = prev ? reviewCard(prev, rating, now, opts) : reviewNew(cardId, rating, now, opts);
    // Sample practice never counts toward the student's streak.
    this.commit({ srs: { ...this.s.srs, [cardId]: next }, ...(sample ? {} : { activity: this.bumpActivity() }) }, sample ? ["srs"] : ["srs", "meta"]);
  }

  /**
   * Logs one answered question. A correct answer clears an open mistake. A wrong answer on a
   * question already in the Mistake Book restarts its weekly clock. A first wrong answer returns
   * needsReason, and the student picks the tag with markMistake.
   */
  recordAnswer(q: Question, correct: boolean, confidence: "sure" | "guessing", mode: Answer["mode"]): { needsReason: boolean } {
    const now = this.d.now();
    const answer: Answer = { questionId: q.id, topic: q.topic, correct, confidence, at: now, mode };
    const answers = this.capAnswers([...this.s.answers, answer]);
    const known = this.s.mistakes.find(m => m.questionId === q.id);
    const sample = this.isSampleQuestion(q.id);
    const patch: Partial<AppState> = sample ? { answers } : { answers, activity: this.bumpActivity() };
    const dirty: Slice[] = sample ? ["answers"] : ["answers", "meta"];
    if (known) {
      patch.mistakes = resolveRetest(this.s.mistakes, q.id, correct, now);
      dirty.push("mistakes");
    }
    this.commit(patch, dirty);
    return { needsReason: !correct && !known };
  }

  /**
   * Real and sample answers are capped separately and then merged back in their original order. There is no final
   * combined slice: a student with a full real log who practices the sample keeps every real answer the real cap
   * allows, and sample practice can never evict one. The whole log can therefore hold ANSWER_LOG_CAP real answers
   * plus SAMPLE_ANSWER_CAP sample answers.
   */
  private capAnswers(all: Answer[]): Answer[] {
    const sample = new Set(Object.values(this.s.builds).filter(b => b.origin === "sample").flatMap(b => b.questions.map(q => q.id)));
    if (!sample.size) return all.slice(-ANSWER_LOG_CAP);
    const at = all.map((a, i) => ({ a, i }));
    const keep = new Set([
      ...at.filter(x => !sample.has(x.a.questionId)).slice(-ANSWER_LOG_CAP),
      ...at.filter(x => sample.has(x.a.questionId)).slice(-SAMPLE_ANSWER_CAP),
    ].map(x => x.i));
    return all.filter((_, i) => keep.has(i));
  }

  private isSampleQuestion(id: string): boolean {
    return Object.values(this.s.builds).some(b => b.origin === "sample" && b.questions.some(q => q.id === id));
  }
  private isSampleScope(courseId: string | null, bank: Question[]): boolean {
    if (courseId && this.s.courses.find(c => c.id === courseId)?.sample) return true;
    return bank.length > 0 && bank.every(q => this.isSampleQuestion(q.id));
  }

  markMistake(questionId: string, reason: MistakeReason) {
    this.commit({ mistakes: addMistake(this.s.mistakes, questionId, reason, this.d.now()) }, ["mistakes"]);
  }

  /** A backup file of everything made on this phone. Never allowances, purchases or sign in. */
  async exportBackupFile(includeSources: boolean): Promise<string> {
    const sources: Record<string, string> = {};
    if (includeSources) for (const id of Object.keys(this.s.builds)) { const t = await this.d.kv.get<string>(K.src(id), ""); if (t) sources[id] = t; }
    return exportBackup(this.s, sources, includeSources, this.d.now(), this.d.sha256);
  }

  /**
   * Adds a backup's contents to what is here. Nothing already on the phone is replaced or removed, and no allowance,
   * purchase or sign in is touched. The file is fully checked first, so a damaged file changes nothing at all.
   */
  async importBackupFile(text: string): Promise<{ ok: true; added: { courses: number; builds: number } } | { ok: false; message: string }> {
    let p;
    try { p = await readBackup(text, this.d.sha256); } catch (e) { return { ok: false, message: e instanceof BackupError ? e.message : "That file could not be read, so nothing was imported." }; }
    const haveC = new Set(this.s.courses.map(c => c.id));
    const courses = p.courses.filter(c => !haveC.has(c.id));
    const newBuilds = p.builds.filter(b => !this.s.builds[b.id]);
    const builds = { ...this.s.builds }; for (const b of newBuilds) builds[b.id] = b;
    const keyOf = (a: { questionId: string; at: number }) => `${a.questionId}:${a.at}`;
    const haveA = new Set(this.s.answers.map(keyOf));
    const haveM = new Set(this.s.mistakes.map(m => `${m.questionId}:${m.missedAt}`));
    const haveR = new Set(this.s.mock.reports.map(r => r.id));
    // Review state comes back for any card this phone has no state for yet, whether the set is new here or already here.
    const cardIdsHere = new Set(Object.values(builds).flatMap(b => b.cards.map(c => c.id)));
    const srs = { ...this.s.srs }; for (const [k, v] of Object.entries(p.srs)) if (!srs[k] && cardIdsHere.has(k)) srs[k] = v;
    // Settings are the student's own choices: taken only on a phone still on the defaults, never over choices made
    // here. Seeing the tour is not a choice, so tourSeen never blocks a restore and this phone keeps its own.
    const cur = this.s.settings;
    const untouched = cur.warmupEnabled === DEFAULT_SETTINGS.warmupEnabled && cur.warmupHour === DEFAULT_SETTINGS.warmupHour && cur.dailyMinutes === DEFAULT_SETTINGS.dailyMinutes;
    const settings = untouched ? { ...DEFAULT_SETTINGS, ...p.settings, tourSeen: cur.tourSeen } : cur;
    const activity = { ...this.s.activity }; for (const [day, n] of Object.entries(p.activity)) activity[day] = Math.max(activity[day] ?? 0, n);
    const haveS = new Set(this.s.sessions.map(x => x.at));
    const sessions = [...this.s.sessions, ...p.sessions.filter(x => !haveS.has(x.at))].slice(-500);
    for (const b of newBuilds) { const src = p.sources[b.id]; if (src) await this.d.kv.set(K.src(b.id), src).catch(() => this.markSaveFailed()); }
    this.commit({
      courses: [...this.s.courses, ...courses], builds, srs,
      answers: this.capAnswers([...this.s.answers, ...p.answers.filter(a => !haveA.has(keyOf(a)))]),
      mistakes: [...this.s.mistakes, ...p.mistakes.filter(m => !haveM.has(`${m.questionId}:${m.missedAt}`))],
      mock: { active: this.s.mock.active, reports: [...this.s.mock.reports, ...p.mock.reports.filter(r => !haveR.has(r.id))] },
      settings, activity, sessions,
    }, ["courses", "builds", "srs", "answers", "mistakes", "mock", "meta"], newBuilds.map(b => b.id));
    await this.flush();
    void this.syncNotifications();
    return { ok: true, added: { courses: courses.length, builds: newBuilds.length } };
  }

  /** Removes one bad generated card. Its review state goes with it; nothing else moves. */
  deleteCard(cardId: string): boolean {
    const b = Object.values(this.s.builds).find(x => x.cards.some(c => c.id === cardId));
    if (!b) return false;
    const srs = { ...this.s.srs }; delete srs[cardId];
    this.commit({ builds: { ...this.s.builds, [b.id]: { ...b, cards: b.cards.filter(c => c.id !== cardId) } }, srs }, ["builds", "srs"], [b.id]);
    return true;
  }
  /** Removes one bad generated question and its mistakes. Past answers stay as history. */
  deleteQuestion(questionId: string): boolean {
    const b = Object.values(this.s.builds).find(x => x.questions.some(q => q.id === questionId));
    if (!b || this.s.mock.active?.questionIds.includes(questionId)) return false;
    this.commit({ builds: { ...this.s.builds, [b.id]: { ...b, questions: b.questions.filter(q => q.id !== questionId) } }, mistakes: this.s.mistakes.filter(m => m.questionId !== questionId) }, ["builds", "mistakes"], [b.id]);
    void this.syncNotifications();
    return true;
  }

  // Mock exam -----------------------------------------------------------------

  async startMock(bank: Question[], courseId: string | null, length: number, difficulty: MockDifficulty): Promise<{ ok: true; session: MockSession } | { ok: false; reason: "paywall" | "empty" }> {
    if (this.s.mock.active) return { ok: true, session: this.s.mock.active };
    if (!bank.length) return { ok: false, reason: "empty" };
    // A mock on the sample class is a look around: it needs no allowance and spends none.
    const sample = this.isSampleScope(courseId, bank);
    if (!sample && !this.mockGate().allowed) return { ok: false, reason: "paywall" };
    const now = this.d.now();
    const recent = this.s.answers.filter(a => a.mode === "mock").slice(-60).map(a => a.questionId);
    const qs = assembleMock(bank, length, difficulty, now, recent);
    const session: MockSession = { id: this.d.newId(), courseId, questionIds: qs.map(q => q.id), startedAt: now, limitSec: qs.length * SECONDS_PER_QUESTION[difficulty], difficulty, results: {} };
    // The free mock is counted when it starts, so a free student cannot restart it for another go.
    // A Pro student's mock is never counted against the free allowance.
    if (!this.isPro() && !sample) this.counter.value = await this.counter.bump("mocks");
    this.commit({ counter: this.counter.value, mock: { ...this.s.mock, active: session } }, ["mock"]);
    return { ok: true, session };
  }

  answerMock(questionId: string, response: MockResult["response"], correct: boolean, confidence: "sure" | "guessing") {
    const a = this.s.mock.active;
    if (!a) return;
    const result: MockResult = { questionId, response, correct, confidence, timedOut: false };
    this.commit({ mock: { ...this.s.mock, active: { ...a, results: { ...a.results, [questionId]: result } } } }, ["mock"]);
  }

  finishMock(questions: Question[]): MockReport | null {
    const a = this.s.mock.active;
    if (!a) return null;
    const now = this.d.now();
    const used = Math.min(a.limitSec, Math.round((now - a.startedAt) / 1000));
    const ordered = a.questionIds.map(id => questions.find(q => q.id === id)).filter((q): q is Question => !!q);
    const results = Object.values(a.results);
    const report = gradeMock(a.id, a.courseId, now, ordered, results, used, a.limitSec);
    const answers = this.capAnswers([
      ...this.s.answers,
      ...results.filter(r => r.response != null).map((r): Answer => ({ questionId: r.questionId, topic: ordered.find(q => q.id === r.questionId)?.topic ?? "", correct: r.correct, confidence: r.confidence, at: now, mode: "mock" })),
    ]);
    const sample = (!!a.courseId && !!this.s.courses.find(c => c.id === a.courseId)?.sample) || (a.questionIds.length > 0 && a.questionIds.every(id => this.isSampleQuestion(id)));
    // A sample mock keeps no report in the student's history and adds nothing to the streak. Its answers are
    // the sample's own and stay out of every real total.
    this.commit({ mock: { active: null, reports: sample ? this.s.mock.reports : [...this.s.mock.reports, report] }, answers, ...(sample ? {} : { activity: this.bumpActivity(results.length) }) }, sample ? ["mock", "answers"] : ["mock", "answers", "meta"]);
    return report;
  }

  /** Tags a miss from a mock report so it joins the Mistake Book. */
  tagMockMiss(questionId: string, reason: MistakeReason) { this.markMistake(questionId, reason); }

  // Learning modes (server) ---------------------------------------------------

  private async courseChunks(courseId: string | null): Promise<string[]> {
    const builds = Object.values(this.s.builds).filter(b => (courseId ? b.courseId === courseId : b.origin !== "sample"));
    const parts: string[] = [];
    for (const b of builds) {
      const src = await this.sourceText(b.id);
      parts.push(...chunkText(src ?? b.summary));
    }
    return parts;
  }

  async ask(mode: AskMode, input: { text: string; topic?: string; courseId: string | null }): Promise<AskOutcome> {
    // The sample class has no notes of the student's own. Asking about it would send bundled text to the server and
    // use a real allowance, so it is turned away here, before anything is sent.
    if (input.courseId && this.s.courses.find(c => c.id === input.courseId)?.sample) {
      return { status: "error", message: "The sample class is only for looking around, so there is nothing of yours to ask about. Make a study set from your own notes and ask about that. Nothing was sent and nothing was spent." };
    }
    if (!(await this.signedIn())) return { status: "needs-signin" };
    const pool = await this.courseChunks(input.courseId);
    const query = `${input.topic ?? ""} ${input.text}`;
    const chunks = topChunks(pool, query, mode === "tutor" ? 4 : 5);
    const question = mode === "teachback" ? `Topic: ${input.topic ?? "(not named)"}\n\nStudent explanation:\n${input.text}` : input.text;
    try {
      const r = await this.d.api.ask({ mode, question, chunks });
      return { status: "ok", answer: r.answer, pointers: r.sourcePointers };
    } catch (e) {
      if (e instanceof ApiError && e.kind === "limit") return { status: "paywall", reason: "server-ask-limit" };
      return { status: "error", message: describeApiError(e, "ask") };
    }
  }

  // Purchases -----------------------------------------------------------------

  /**
   * Records a purchase or restore result as the Entitlement and waits until it is on disk, then asks the server to
   * check it with the store. The server's answer is what lets builds count as Pro or Boost, so it replaces the local
   * guess. A purchase the store refuses to confirm is taken back. If the server cannot be reached, a subscription keeps
   * its local access and is checked again at the next launch; a Boost throws so the transaction stays unfinished and
   * the store hands it back, because finishing it would consume the purchase with nothing credited.
   */
  async recordPurchase(p: PurchaseLike): Promise<PurchaseOutcome> {
    const before = this.s.entitlement;
    const out = applyPurchase(before, p, this.d.now());
    if (out.changed) { this.commit({ entitlement: out.entitlement }, ["meta"]); this.d.track?.("purchase_ok", out.kind === "boost" ? "boost" : "plan"); }
    await this.flush();
    const claim = claimOf(p);
    if (out.kind === "ignored" || !claim) return out;
    try {
      this.reconcile(await this.d.api.verifyPurchase(claim));
      await this.flush();
    } catch (e) {
      if (e instanceof ApiError && e.kind === "rejected") {
        this.commit({ entitlement: before }, ["meta"]);
        await this.flush();
        return { entitlement: before, kind: "ignored", changed: false };
      }
      if (out.kind === "boost") throw e;
    }
    return out;
  }

  /**
   * Launch and restore: ask the server to check each active subscription, then take its answer. When the server cannot
   * check (offline, or Google checking is not switched on yet) the local entitlement from the store is left alone.
   */
  async verifyActiveSubscriptions(subs: ActiveSubLike[], platform: string): Promise<"checked" | "offline" | "signed-out"> {
    const claims = subs.filter(x => x.isActive !== false).map(x => claimOf({ productId: x.productId, purchaseToken: x.purchaseToken ?? x.purchaseTokenAndroid ?? null, platform })).filter((c): c is PurchaseClaim => !!c);
    let view: ServerEntitlement | null = null;
    let unverifiable = false;
    for (const c of claims) {
      try { view = await this.d.api.verifyPurchase(c); }
      catch (e) { if (!(e instanceof ApiError && e.kind === "rejected")) unverifiable = true; }
    }
    // Signed in, with or without an active subscription: ask what the server holds. A reinstall with only a Boost
    // pack, or a lapsed Pro with Boost left, has no subscription to send but still has an account record.
    // A claim the server could not check does not stop the account record from being read: Boost packs and limits
    // are taken from it, while Pro access stays as the store last said until a claim can be checked.
    let fromRecord = false;
    if (!view && await this.signedIn()) {
      try { view = await this.d.api.getEntitlement(); fromRecord = unverifiable; }
      catch (e) { if (e instanceof ApiError && e.kind === "unauthorized") return "signed-out"; unverifiable = true; }
    }
    if (view) { this.reconcile(view, fromRecord); await this.flush(); return fromRecord ? "offline" : "checked"; }
    return unverifiable ? "offline" : (await this.signedIn()) ? "checked" : "signed-out";
  }

  /** The server's record replaces the local Pro date and Boost count. */
  private reconcile(v: ServerEntitlement, keepPro = false) {
    const next: Entitlement = { ...this.s.entitlement, until: keepPro ? this.s.entitlement.until : v.tier === "pro" ? v.until : null, boosts: v.boostLeft };
    const patch: Partial<AppState> = {};
    if (next.until !== this.s.entitlement.until || next.boosts !== this.s.entitlement.boosts) patch.entitlement = next;
    // The server's Pro count is the authority for the month it counted in. It is taken, up or down, only when that is
    // the same month this phone is in. Around midnight at the end of a month the phone's month and the server's (UTC)
    // can differ for a few hours; then the count belongs to another month for this phone and is left alone, and the
    // server's own ceiling still holds the line.
    const phoneMonth = monthKey(this.d.now());
    if (v.tier === "pro" && v.proBuildsThisMonth != null && (v.month != null || this.s.proUsage.month <= phoneMonth)) {
      patch.proUsage = { month: v.month ?? phoneMonth, used: v.proBuildsThisMonth };
    }
    if (v.freeAudio != null && v.freeAudio !== this.s.freeAudio) patch.freeAudio = v.freeAudio;
    if (v.limits) patch.serverLimits = v.limits;
    if (Object.keys(patch).length) this.commit(patch, ["meta"]);
  }

  /** The store answered with the active subscriptions. Authoritative for Pro. */
  async recordActiveSubscriptions(subs: ActiveSubLike[]): Promise<void> {
    const next = applyActiveSubscriptions(this.s.entitlement, subs, this.d.now());
    if (next.until !== this.s.entitlement.until) this.commit({ entitlement: next }, ["meta"]);
    await this.flush();
  }

  // Misc ----------------------------------------------------------------------

  logFocus(minutes: number, goal: string) {
    this.commit({ sessions: [...this.s.sessions, { at: this.d.now(), minutes, goal }].slice(-500) }, ["meta"]);
  }

  setSettings(patch: Partial<Settings>) {
    this.commit({ settings: { ...this.s.settings, ...patch } }, ["meta"]);
    void this.syncNotifications();
  }

  async syncNotifications(): Promise<void> {
    try {
      const now = this.d.now();
      const real = this.s.courses.filter(c => !c.sample);
      const dated = planDatedNotifications(real, now);
      const daily = planDailyNotifications({ warmupEnabled: this.s.settings.warmupEnabled, warmupHour: this.s.settings.warmupHour, hasUpcomingTest: upcomingTests(real, now).length > 0, hasQuestions: Object.values(this.s.builds).some(b => b.origin !== "sample" && b.questions.length > 0) });
      await this.d.notifier.sync(dated, daily);
    } catch {
      // Notifications are a convenience. A failure never blocks studying.
    }
  }

  /**
   * Delete everything on this device: courses, builds, source text, cards, answers, mistakes,
   * settings, and the sign in. The free allowance count and any purchases stay, so deleting
   * cannot reset what was used or lose what was paid for.
   */
  /**
   * Deletes the student's account on the server first, then everything on this device. If the server
   * can't be reached or refuses, nothing is deleted anywhere and the reason comes back in plain words.
   * A student who never signed in has no server account, so only the device is wiped.
   */
  async deleteAccount(): Promise<{ ok: true } | { ok: false; message: string }> {
    if (await this.signedIn()) {
      try { await this.d.api.deleteAccount(); }
      catch (e) { return { ok: false, message: describeApiError(e, "account") }; }
    }
    await this.deleteEverything();
    return { ok: true };
  }

  async deleteEverything(): Promise<void> {
    await this.flush();
    const ids = Object.keys(this.s.builds);
    await Promise.all([
      ...ids.flatMap(id => [this.d.kv.remove(K.build(id)), this.d.kv.remove(K.src(id))]),
      this.d.kv.remove(K.courses), this.d.kv.remove(K.srs), this.d.kv.remove(K.answers), this.d.kv.remove(K.mistakes),
      this.d.kv.remove(K.mock), this.d.kv.remove(K.index), this.d.kv.remove(K.pendingBuilds),
    ]);
    await this.d.auth.signOut().catch(() => undefined);
    const fresh = initialState(this.d.now());
    this.s = { ...fresh, ready: true, counter: this.s.counter, entitlement: this.s.entitlement, proUsage: this.s.proUsage, freeAudio: this.s.freeAudio };
    this.dirty.add("meta");
    this.emit();
    this.chain = this.chain.then(() => this.writeDirty()).catch(() => undefined);
    await this.flush();
    void this.syncNotifications();
  }
}

