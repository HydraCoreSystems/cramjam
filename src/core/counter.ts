import { monthKey } from "./dates";

/**
 * The free allowance, one copy. Builds, courses and mocks all refill every calendar month (the phone's local month). Everything that states or enforces a free number reads these.
 */
export const FREE_BUILDS_PER_MONTH = 5;
export const FREE_COURSES = 2;
export const FREE_MOCKS_PER_MONTH = 2;

/**
 * `month` is the YYYY-MM the counts belong to. It is "" only for a counter written before
 * the allowance became monthly; normalizeCounter stamps it.
 */
export interface Counter { month: string; builds: number; courses: number; mocks: number }
export const EMPTY_COUNTER: Counter = { month: "", builds: 0, courses: 0, mocks: 0 };

/** Reads both the old shape (no month) and the monthly shape. Anything unreadable counts as zero. */
export function readCounter(raw: unknown): Counter {
  const x = raw as Partial<Counter> | null;
  const clean = (n: unknown) => typeof n === "number" && Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
  const month = typeof x?.month === "string" && /^\d{4}-\d{2}$/.test(x.month) ? x.month : "";
  return { month, builds: clean(x?.builds), courses: clean(x?.courses), mocks: clean(x?.mocks) };
}

/**
 * The one place the month rule lives. Given a stored counter and the current month:
 *  - no month yet (old shape): stamped with the current month, every count carried, nothing zeroed or added;
 *  - same month: unchanged;
 *  - a later month than the stored one: all three counts start over;
 *  - an earlier month than the stored one (the phone clock moved back): the stored month stays, so setting the
 *    date back never hands out a fresh allowance.
 */
export function normalizeCounter(c: Counter, month: string): Counter {
  if (!c.month) return { ...c, month };
  if (c.month >= month) return c;
  return { month, builds: 0, courses: 0, mocks: 0 };
}

/** The current month's counter for a phone clock reading. */
export const counterNow = (c: Counter, now: number): Counter => normalizeCounter(c, monthKey(now));

/**
 * Two copies of the counter (Keychain and app storage) merged. Same month: larger per field. Different months:
 * the newer month's counts win. A copy with no month (written before the allowance became monthly) always yields to a
 * dated copy, so an old copy can never add counts to a month it knows nothing about. Two copies with no month take the larger.
 */
export function mergeCounters(a: Counter, b: Counter): Counter {
  if (!a.month && b.month) return b;
  if (!b.month && a.month) return a;
  if (!a.month || !b.month || a.month === b.month) {
    return { month: a.month || b.month, builds: Math.max(a.builds, b.builds), courses: Math.max(a.courses, b.courses), mocks: Math.max(a.mocks, b.mocks) };
  }
  const newer = a.month > b.month ? a : b;
  return { month: newer.month, builds: newer.builds, courses: newer.courses, mocks: newer.mocks };
}

export type Gate = { allowed: true } | { allowed: false; reason: "build" | "course" | "mock" };
export function gate(action: "build" | "course" | "mock", stored: Counter, pro: boolean, now: number = Date.now()): Gate {
  if (pro) return { allowed: true };
  const c = counterNow(stored, now);
  const blocked = action === "build" ? c.builds >= FREE_BUILDS_PER_MONTH : action === "course" ? c.courses >= FREE_COURSES : c.mocks >= FREE_MOCKS_PER_MONTH;
  return blocked ? { allowed: false, reason: action } : { allowed: true };
}
