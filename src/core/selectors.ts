import { FullBuild } from "./build";
import { FREE_BUILDS_PER_MONTH, counterNow } from "./counter";
import { DAY, monthKey } from "./dates";
import { PRO_MONTHLY_BUILDS, isPro } from "./entitlement";
import { CourseLike, DatedItem, finalsTarget, upcomingItems, upcomingTests } from "./plan";
import { SrsCard, dailyQueue, isDue, isShaky, streakFrom } from "./srs";
import { Answer, Question, dueRetests, latestAnswers, openMistakes, readiness, weakTopics } from "./study";
import type { AppState } from "./store";

/** The first run walkthrough opens by itself only on a brand new device: not seen yet, and no courses and no builds. */
export const showTour = (s: AppState): boolean =>
  s.ready && !s.settings.tourSeen && s.courses.length === 0 && Object.keys(s.builds).length === 0;

/** The bundled sample class is a look around. It is never part of a total, a plan, a reminder or a streak. */
export const isSampleBuild = (b: FullBuild) => b.origin === "sample";
export const realCourses = (s: AppState) => s.courses.filter(c => !c.sample);
export const sampleCourse = (s: AppState) => s.courses.find(c => c.sample) ?? null;

/** "all" means everything the student made or imported. The sample only appears when its own class is asked for. */
export const buildsOf = (s: AppState, courseId: string | null | "all"): FullBuild[] =>
  Object.values(s.builds).filter(b => (courseId === "all" ? !isSampleBuild(b) : b.courseId === courseId)).sort((a, b) => b.createdAt - a.createdAt);

/** Mock reports for the real classes. A sample mock leaves no report in the student's history. */
export const realReports = (s: AppState) => s.mock.reports.filter(r => !r.courseId || !s.courses.find(c => c.id === r.courseId)?.sample);

export const bankOf = (s: AppState, courseId: string | null | "all"): Question[] => buildsOf(s, courseId).flatMap(b => b.questions);
export const cardsOf = (s: AppState, courseId: string | null | "all") => buildsOf(s, courseId).flatMap(b => b.cards);

export function answersOf(s: AppState, courseId: string | null | "all"): Answer[] {
  const ids = new Set(bankOf(s, courseId).map(q => q.id));
  return s.answers.filter(a => ids.has(a.questionId));
}

/** 0 to 100, or null while no question for the course has been answered. Moved only by answers. */
export function courseReadiness(s: AppState, courseId: string | null | "all"): number | null {
  const a = latestAnswers(answersOf(s, courseId));
  if (!a.length) return null;
  // Questions not answered yet count as not shown, never as known: one correct answer out of 40 questions is a
  // readiness of about 3, not 100. The number grows as more of the bank is answered.
  const { answered, total } = readinessCoverage(s, courseId);
  const share = total > 0 ? Math.min(1, answered / total) : 1;
  return Math.round(readiness(a) * share);
}

/**
 * How much of the question bank the readiness number rests on. Readiness is computed from the questions answered so far,
 * so a high number on 3 of 40 questions is shown as exactly that, never as readiness for the whole exam.
 */
export function readinessCoverage(s: AppState, courseId: string | null | "all"): { answered: number; total: number } {
  const bank = bankOf(s, courseId);
  const ids = new Set(bank.map(q => q.id));
  const answered = latestAnswers(answersOf(s, courseId)).filter(a => ids.has(a.questionId)).length;
  return { answered, total: bank.length };
}
export const coverageText = (c: { answered: number; total: number }) => `from ${c.answered} of ${c.total} question${c.total === 1 ? "" : "s"} answered so far`;

export function weakFor(s: AppState, courseId: string | null | "all"): string[] {
  const bank = bankOf(s, courseId);
  const shaky = new Set<string>();
  const cards = cardsOf(s, courseId);
  for (const c of cards) { const st = s.srs[c.id]; if (st && isShaky(st)) shaky.add(c.topic); }
  return weakTopics(answersOf(s, courseId), s.mistakes, bank, [...shaky]);
}

export interface DueInfo { dueCards: number; newCards: number; openMistakes: number; retestsDue: number; shakyCards: number }

export function dueInfo(s: AppState, courseId: string | null | "all", now: number): DueInfo {
  const cards = cardsOf(s, courseId);
  const q = dailyQueue(cards.map(c => c.id), s.srs, now);
  const ids = new Set(bankOf(s, courseId).map(x => x.id));
  const mine = s.mistakes.filter(m => ids.has(m.questionId));
  return {
    dueCards: q.filter(x => x.kind === "due").length,
    newCards: q.filter(x => x.kind === "new").length,
    openMistakes: openMistakes(mine).length,
    retestsDue: dueRetests(mine, now).length,
    shakyCards: cards.filter(c => { const st = s.srs[c.id]; return st && isShaky(st); }).length,
  };
}

export const streakOf = (s: AppState, now: number) => streakFrom(s.activity, now);

/** Courses for plans and reminders. The sample class is included only when its own plan is asked for. */
export const coursesLike = (s: AppState, courseId?: string | null): CourseLike[] => s.courses.filter(c => !c.sample || c.id === courseId);

export interface AllowanceView { text: string; low: boolean; pro: boolean; boosts: number }

/** One line for the student. Free shows the free count; Pro shows nothing numeric until it is nearly used up. */
export function allowanceView(s: AppState, now: number): AllowanceView {
  const pro = isPro(s.entitlement, now);
  const boosts = s.entitlement.boosts;
  const extra = boosts > 0 ? ` + ${boosts} Boost build${boosts === 1 ? "" : "s"}` : "";
  if (pro) {
    const left = Math.max(0, PRO_MONTHLY_BUILDS - (s.proUsage.month >= monthKey(now) ? s.proUsage.used : 0));
    const low = left <= 5;
    return { pro, boosts, low, text: low ? `FinaleIt Pro. ${left} base build${left === 1 ? "" : "s"} left this month${extra}` : `FinaleIt Pro${extra}` };
  }
  const left = Math.max(0, FREE_BUILDS_PER_MONTH - counterNow(s.counter, now).builds);
  return { pro, boosts, low: left + boosts === 0, text: `${left} of ${FREE_BUILDS_PER_MONTH} free Study Builds left this month${extra}` };
}

export type HomeModel =
  | { kind: "loading" }
  | { kind: "empty" }
  | { kind: "finals"; target: DatedItem }
  | { kind: "normal"; next: DatedItem | null; upcoming: DatedItem[] };

export function homeModel(s: AppState, now: number): HomeModel {
  if (!s.ready) return { kind: "loading" };
  const courses = realCourses(s);
  if (!courses.length && !Object.values(s.builds).some(b => !isSampleBuild(b))) return { kind: "empty" };
  const f = finalsTarget(courses, now);
  if (f) return { kind: "finals", target: f };
  const tests = upcomingTests(courses, now);
  return { kind: "normal", next: tests[0] ?? null, upcoming: upcomingItems(courses, now).filter(i => i.at - now < 60 * DAY).slice(0, 8) };
}

export const srsCardsOf = (s: AppState, courseId: string | null | "all"): SrsCard[] => cardsOf(s, courseId).map(c => s.srs[c.id]).filter((x): x is SrsCard => !!x);
export const dueNow = (cards: SrsCard[], now: number) => cards.filter(c => isDue(c, now)).length;
