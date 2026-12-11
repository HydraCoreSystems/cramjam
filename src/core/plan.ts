import { DAY, HOUR, daysUntil, dayKey, parseItemDate, startOfDay } from "./dates";
import { SkeletonItem, isDatedKind, isTestKind } from "./syllabus";

export interface CourseLike { id: string; name: string; items: SkeletonItem[] }

/** A dated item with its moment resolved. */
export interface DatedItem {
  courseId: string;
  courseName: string;
  item: SkeletonItem;
  at: number;
  hasTime: boolean;
  daysLeft: number;
}

/** All dated items from every course that have not passed, soonest first. */
export function upcomingItems(courses: CourseLike[], now: number): DatedItem[] {
  const out: DatedItem[] = [];
  for (const c of courses) {
    for (const item of c.items) {
      if (!isDatedKind(item.kind) || !item.date) continue;
      const p = parseItemDate(item.date);
      if (!p) continue;
      const daysLeft = daysUntil(p.ms, now);
      if (daysLeft < 0 || (daysLeft === 0 && p.ms < now - 3 * HOUR)) continue;
      out.push({ courseId: c.id, courseName: c.name, item, at: p.ms, hasTime: p.hasTime, daysLeft });
    }
  }
  return out.sort((a, b) => a.at - b.at);
}

export const upcomingTests = (courses: CourseLike[], now: number) => upcomingItems(courses, now).filter(i => isTestKind(i.item.kind));

/** Weight used when the syllabus gave none. The screen says so. */
export const ASSUMED_WEIGHT = { exam: 20, quiz: 5 } as const;

export interface GradeMath { weight: number; assumed: boolean; per10: number }
export function gradeMath(item: SkeletonItem): GradeMath {
  const assumed = item.weight == null;
  const weight = item.weight ?? (item.kind === "exam" ? ASSUMED_WEIGHT.exam : ASSUMED_WEIGHT.quiz);
  return { weight, assumed, per10: Math.round(weight) / 10 };
}

export interface PlanTarget { id: string; courseId?: string; title: string; at: number; weight: number; assumed: boolean }

export function planTargets(courses: CourseLike[], now: number, courseId?: string): PlanTarget[] {
  return upcomingTests(courseId ? courses.filter(c => c.id === courseId) : courses, now).map(t => {
    const g = gradeMath(t.item);
    return { id: t.item.id, courseId: t.courseId, title: courseId ? t.item.label : `${t.courseName}: ${t.item.label}`, at: t.at, weight: g.weight, assumed: g.assumed };
  });
}

export interface PlanDay {
  date: string;
  dayMs: number;
  targets: { id: string; title: string; minutes: number; daysLeft: number; weight: number; topics: string[] }[];
  topics: string[];
  total: number;
}

export const MAX_PLAN_DAYS = 30;

/**
 * Lays weightPlan out day by day. Each day, every test still ahead shares the daily minutes by
 * weight over days left. Weak topics are rotated in, weakest first.
 */
export function buildDayPlan(targets: PlanTarget[], topicsWeakFirst: string[], now: number, dailyMinutes: number, topicsByCourse: Record<string, string[]> = {}): PlanDay[] {
  if (!targets.length || !(dailyMinutes > 0)) return [];
  const totalMinutes = Math.round(dailyMinutes);
  const last = Math.max(...targets.map(t => t.at));
  const days: PlanDay[] = [];
  for (let i = 0; i < MAX_PLAN_DAYS; i++) {
    const dayMs = startOfDay(now) + 12 * HOUR + i * DAY;
    if (startOfDay(dayMs) > startOfDay(last)) break;
    // A test today still gets today. Only tests on earlier calendar days drop out.
    const active = targets.filter(t => daysUntil(t.at, dayMs) >= 0);
    if (!active.length) break;
    // Exact allocation, largest remainder. No per target floor: a floor is what turned a chosen
    // 60 minutes into 100. Zero weight targets share equally when every weight is zero, and get
    // no minutes (and no row) when other targets carry real weight.
    const raw = active.map(t => Math.max(0, t.weight) / Math.max(1, daysUntil(t.at, dayMs)));
    const weights = raw.some(x => x > 0) ? raw : active.map(() => 1);
    const sum = weights.reduce((n, x) => n + x, 0);
    const exact = weights.map(x => (totalMinutes * x) / sum);
    const minutes = exact.map(x => Math.floor(x));
    let left = totalMinutes - minutes.reduce((n, x) => n + x, 0);
    const order = exact.map((x, k) => ({ k, frac: x - Math.floor(x) })).filter(x => weights[x.k] > 0).sort((a, b) => b.frac - a.frac || a.k - b.k);
    for (let k = 0; left > 0 && order.length; k = (k + 1) % order.length) { minutes[order[k].k]++; left--; }
    const rows = active.map((t, k) => ({
      id: t.id, title: t.title, minutes: minutes[k], daysLeft: daysUntil(t.at, dayMs), weight: t.weight,
      topics: (t.courseId ? topicsByCourse[t.courseId] ?? [] : []).slice(0, 3),
    })).filter(r => r.minutes > 0);
    const topics = [...new Set(rows.flatMap(r => r.topics))];
    days.push({ date: dayKey(dayMs), dayMs, targets: rows, topics: topics.length ? topics : topicsWeakFirst.slice(0, 3), total: rows.reduce((n, r) => n + r.minutes, 0) });
  }
  return days;
}

// Finals Mode -----------------------------------------------------------------

export const FINALS_WINDOW = 72 * HOUR;

/** The test, if any, that begins inside the next 72 hours. */
export function finalsTarget(courses: CourseLike[], now: number): DatedItem | null {
  const t = upcomingTests(courses, now).find(x => x.at > now - HOUR && x.at - now <= FINALS_WINDOW);
  return t ?? null;
}

export type BlockActivity = "drill" | "cards" | "mistakes" | "facts" | "rest" | "sleep";
export interface FinalsBlock { startsAt: number; endsAt: number; activity: BlockActivity; label: string; topic?: string }

const SLEEP_FROM = 23;
const SLEEP_TO = 7;
const ROTATION: BlockActivity[] = ["drill", "cards", "mistakes", "cards", "facts"];
const LABEL: Record<BlockActivity, string> = {
  drill: "Weak spot drill",
  cards: "Flashcard review",
  mistakes: "Mistake Book retest",
  facts: "Facts and formulas sheet",
  rest: "Break and food",
  sleep: "Sleep",
};

/**
 * Hour by hour, review only, from the next whole hour to one hour before the test.
 * Every fourth block is a break, and 23:00 to 07:00 is protected for sleep.
 */
export function finalsBlocks(now: number, examAt: number, topicsWeakFirst: string[]): FinalsBlock[] {
  const out: FinalsBlock[] = [];
  const first = Math.ceil(now / HOUR) * HOUR;
  const stop = examAt - HOUR;
  let study = 0;
  let sinceBreak = 0;
  let sleepStart: number | null = null;
  const flushSleep = (end: number) => {
    if (sleepStart != null) out.push({ startsAt: sleepStart, endsAt: end, activity: "sleep", label: LABEL.sleep });
    sleepStart = null;
  };
  for (let t = first; t < stop; t += HOUR) {
    const h = new Date(t).getHours();
    const asleep = h >= SLEEP_FROM || h < SLEEP_TO;
    if (asleep) { sleepStart ??= t; continue; }
    flushSleep(t);
    if (sinceBreak >= 3) {
      out.push({ startsAt: t, endsAt: t + HOUR, activity: "rest", label: LABEL.rest });
      sinceBreak = 0;
      continue;
    }
    const activity = ROTATION[study % ROTATION.length];
    const topic = activity === "drill" || activity === "cards" ? topicsWeakFirst[study % Math.max(1, topicsWeakFirst.length)] : undefined;
    out.push({ startsAt: t, endsAt: t + HOUR, activity, label: LABEL[activity], topic });
    study++;
    sinceBreak++;
  }
  flushSleep(stop);
  return out;
}
