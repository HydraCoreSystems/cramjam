import { parseItemDate } from "./dates";

export type ItemKind = "exam" | "quiz" | "assignment" | "grading" | "material" | "officeHours" | "topic" | "note";

export const ITEM_KIND_LABEL: Record<ItemKind, string> = {
  exam: "EXAM",
  quiz: "QUIZ",
  assignment: "DUE",
  grading: "GRADING WEIGHT",
  material: "MATERIAL",
  officeHours: "OFFICE HOURS",
  topic: "WEEKLY TOPIC",
  note: "OTHER",
};

/** One line of the course skeleton. Dated kinds get a countdown once confirmed. */
export interface SkeletonItem {
  id: string;
  kind: ItemKind;
  label: string;
  /** YYYY-MM-DD, or a full ISO timestamp when the syllabus states a time. Null when none was found. */
  date: string | null;
  /** Percent of the course grade, 0 to 100. */
  weight: number | null;
  detail: string;
  /** The student can untick an item on the confirmation screen. Only included items are saved. */
  include: boolean;
}

export interface SyllabusDraft { courseName: string; items: SkeletonItem[]; confirmed: boolean }

export const isDatedKind = (k: ItemKind) => k === "exam" || k === "quiz" || k === "assignment";
/** Weekly topics carry the calendar date of the class session that covers them. Optional, never a countdown. */
export const hasDateField = (k: ItemKind) => isDatedKind(k) || k === "topic";
/** The syllabus is the professor's document: text that came from a file or photo is view only. */
export const syllabusTextLocked = (source: string) => source.trim().length > 0;
export const isTestKind = (k: ItemKind) => k === "exam" || k === "quiz";

const KIND_ALIASES: Record<string, ItemKind | "course"> = {
  exam: "exam", exams: "exam", final: "exam", midterm: "exam", test: "exam",
  quiz: "quiz", quizzes: "quiz",
  assignment: "assignment", assignments: "assignment", due: "assignment", homework: "assignment", deadline: "assignment", project: "assignment", paper: "assignment", lab: "assignment",
  grading: "grading", weight: "grading", weights: "grading", grade: "grading", component: "grading", "grading weight": "grading", "grading weights": "grading",
  material: "material", materials: "material", textbook: "material", book: "material", reading: "material", readings: "material",
  officehours: "officeHours", office_hours: "officeHours", "office-hours": "officeHours", "office hours": "officeHours", office: "officeHours",
  topic: "topic", topics: "topic", week: "topic", weekly: "topic", weekly_topic: "topic", schedule: "topic",
  course: "course", course_name: "course", coursename: "course", title: "course",
};

const squash = (s: string) => s.toLowerCase().replace(/[\s_-]+/g, "");
const ALIAS_BY_SQUASHED = new Map(Object.entries(KIND_ALIASES).map(([k, v]) => [squash(k), v]));

export function normalizeKind(raw: unknown): ItemKind | "course" {
  if (typeof raw !== "string") return "note";
  return ALIAS_BY_SQUASHED.get(squash(raw.trim())) ?? "note";
}

export function normalizeWeight(raw: unknown): number | null {
  const ok = (n: number) => (Number.isFinite(n) && n >= 0 && n <= 100 ? Math.round(n * 10) / 10 : null);
  if (typeof raw === "number") return ok(raw);
  if (typeof raw !== "string") return null;
  const t = raw.trim().toLowerCase();
  if (!t || /^-/.test(t)) return null; // a negative weight is bad data, never its absolute value
  let m = /^(\d+(?:\.\d+)?)\s*(?:points?|pts?)?\s*(?:of|out of|\/)\s*(\d+(?:\.\d+)?)\s*(?:points?|pts?)?$/.exec(t);
  if (m) return Number(m[2]) > 0 ? ok((Number(m[1]) / Number(m[2])) * 100) : null;
  m = /^(\d+(?:\.\d+)?)\s*%(?:\s*of\s+(?:the\s+)?(?:final\s+|total\s+|course\s+)?(?:grade|course|total|mark))?$/.exec(t) ?? /^(\d+(?:\.\d+)?)\s*(?:percent|per cent)(?:\s*of\s+(?:the\s+)?(?:final\s+|total\s+|course\s+)?(?:grade|course|total|mark))?$/.exec(t);
  if (m) return ok(Number(m[1]));
  // A bare fraction needs a decimal point and must be below one: "0.2" means 20 percent, but a bare "1" is one percent
  // (a weight of 1 is far more likely than a lone item worth the whole grade) and "1.0" is read the same way.
  m = /^(0?\.\d+)$/.exec(t);
  if (m) return ok(Number(m[1]) * 100);
  m = /^(\d+(?:\.\d+)?)$/.exec(t);
  return m ? ok(Number(m[1])) : null; // anything else is not guessed at
}

export class SyllabusResponseError extends Error {}

export interface SyllabusMapping { items: SkeletonItem[]; courseName: string | null; dropped: number }

/**
 * Maps the /v1/syllabus response into skeleton items. Nothing the server found is thrown away:
 * unknown kinds become OTHER, bad dates are blanked so the student can fix them on screen.
 */
export function mapSyllabusResponse(resp: unknown, newId: () => string): SyllabusMapping {
  const list = (resp as { items?: unknown } | null)?.items;
  if (!Array.isArray(list)) throw new SyllabusResponseError("The syllabus reader sent back something FinaleIt could not read.");
  const items: SkeletonItem[] = [];
  const top = resp as { courseName?: unknown; course_name?: unknown; course?: unknown };
  const topName = [top.courseName, top.course_name, top.course].find((v): v is string => typeof v === "string" && v.trim().length > 0);
  let courseName: string | null = topName ? topName.trim() : null;
  let dropped = 0;
  for (const raw of list) {
    if (!raw || typeof raw !== "object") { dropped++; continue; }
    const r = raw as Record<string, unknown>;
    const kind = normalizeKind(r.kind);
    const label = typeof r.label === "string" ? r.label.trim() : "";
    const detail = typeof r.detail === "string" ? r.detail.trim() : "";
    if (kind === "course") {
      if (label && !courseName) courseName = label;
      continue;
    }
    if (!label && !detail) { dropped++; continue; }
    const rawDate = typeof r.date === "string" ? r.date.trim() : "";
    const parsed = rawDate ? parseItemDate(rawDate) : null;
    items.push({
      id: newId(),
      kind,
      label: label || detail,
      date: parsed ? rawDate : null,
      weight: normalizeWeight(r.weight),
      detail: label ? detail : "",
      include: true,
    });
  }
  return { items, courseName, dropped };
}

/**
 * Builds the draft the confirmation screen shows. Given the endpoint response it carries every
 * extracted item. With no response it is an honest empty draft the student fills by hand.
 * Parsing never spends a Study Build, on either tier.
 */
export function parseSyllabus(courseName: string, mapped?: SyllabusMapping): { draft: SyllabusDraft; buildsSpent: 0 } {
  return {
    draft: { courseName: mapped?.courseName?.trim() || courseName, items: mapped?.items ?? [], confirmed: false },
    buildsSpent: 0,
  };
}

/** The best line that looks like a course title, used to prefill the course name box (the student can correct it). */
export function guessCourseName(text: string): string {
  const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean).slice(0, 25);
  const code = lines.find(l => /^[A-Za-z]{2,5}\s?-?\s?\d{3,4}[A-Za-z]?\b/.test(l) && l.length <= 90);
  if (code) return code.replace(/\s*\bsyllabus\b\s*$/i, "").trim();
  const titled = lines.find(l => /^(course|class)\s*(title|name)?\s*:/i.test(l));
  if (titled) return titled.replace(/^[^:]*:\s*/, "").slice(0, 90);
  const embedded = lines.find(l => /\b[A-Za-z]{2,5}\s?-?\s?\d{3,4}[A-Za-z]?\b/.test(l) && l.length <= 90 && !/\b(office|room|exam|quiz|due)\b/i.test(l));
  if (embedded) return embedded.replace(/\s*\bsyllabus\b\s*$/i, "").trim();
  return "";
}

export interface DraftProblem { field: "name" | "item"; itemId?: string; message: string }

export function draftProblems(draft: SyllabusDraft): DraftProblem[] {
  const out: DraftProblem[] = [];
  if (!draft.courseName.trim()) out.push({ field: "name", message: "Name the course." });
  for (const it of draft.items) {
    if (!it.include) continue;
    if (it.date && !parseItemDate(it.date)) out.push({ field: "item", itemId: it.id, message: `Fix the date for ${it.label}. Use YYYY-MM-DD.` });
    if (it.weight != null && (it.weight < 0 || it.weight > 100)) out.push({ field: "item", itemId: it.id, message: `${it.label}: weight must be 0 to 100.` });
  }
  return out;
}

/** The course skeleton saves only after the student accepts it. */
export const confirmSkeleton = (draft: SyllabusDraft, accepted: boolean): SyllabusDraft | null =>
  accepted ? { ...draft, courseName: draft.courseName.trim(), items: draft.items.filter(i => i.include && i.label.trim()), confirmed: true } : null;

export interface PlanItem { title: string; daysLeft: number; weight: number; minutes: number }
export function weightPlan(items: Omit<PlanItem, "minutes">[]): PlanItem[] {
  const total = items.reduce((n, i) => n + i.weight / Math.max(1, i.daysLeft), 0) || 1;
  return items.map(i => ({ ...i, minutes: Math.round(120 * (i.weight / Math.max(1, i.daysLeft)) / total) }));
}

/** Non blocking flags for the confirmation screen. The student still decides: a past midterm is
 * normal mid semester, so these warn and never refuse the save. sourceText, when given, grounds
 * dates and weights against the syllabus itself. */
export function draftWarnings(draft: SyllabusDraft, now: number, sourceText = ""): DraftProblem[] {
  const out: DraftProblem[] = [];
  const included = draft.items.filter(i => i.include);
  const seen = new Map<string, SkeletonItem>();
  const src = sourceText.toLowerCase().replace(/\s+/g, " ");
  const months = ["january","february","march","april","may","june","july","august","september","october","november","december"];
  for (const it of included) {
    const key = `${it.kind}:${it.label.trim().toLowerCase().replace(/\s+/g, " ")}:${it.date ?? ""}`;
    if (seen.has(key)) out.push({ field: "item", itemId: it.id, message: `${it.label} looks like a duplicate. Check it before saving.` });
    else seen.set(key, it);
    if (isTestKind(it.kind) && !it.date) out.push({ field: "item", itemId: it.id, message: `${it.label} has no date, so it gets no countdown or plan.` });
    const p = it.date ? parseItemDate(it.date) : null;
    if (p) {
      const y = new Date(p.ms).getFullYear(); const thisYear = new Date(now).getFullYear();
      if (y < thisYear - 1 || y > thisYear + 6) out.push({ field: "item", itemId: it.id, message: `${it.label} is dated ${y}. That year looks wrong.` });
      else if (p.ms < now && isDatedKind(it.kind)) out.push({ field: "item", itemId: it.id, message: `${it.label} is in the past. Keep it only if it already happened.` });
      if (src) {
        const d = new Date(p.ms); const mo = d.getMonth(); const day = d.getDate();
        const forms = [it.date!.slice(0,10), `${mo+1}/${day}`, `${months[mo]} ${day}`, `${months[mo].slice(0,3)} ${day}`, `${months[mo].slice(0,3)}. ${day}`];
        if (!forms.some(x => src.includes(x))) out.push({ field: "item", itemId: it.id, message: `FinaleIt could not find the date for ${it.label} in the syllabus text. Check it.` });
      }
    }
    if (src && it.weight != null && it.weight > 0) {
      const w = String(it.weight);
      if (![`${w}%`, `${w} %`, `${w} percent`, `${w} points`, `${w} pts`].some(x => src.includes(x)))
        out.push({ field: "item", itemId: it.id, message: `FinaleIt could not find the ${w} percent weight for ${it.label} in the syllabus text. Check it.` });
    }
  }
  // Grading rows and the tests they describe can describe the same percent twice, so only sum
  // grading rows when present, otherwise dated weighted items.
  const grading = included.filter(i => i.kind === "grading" && i.weight != null);
  const summed = grading.length ? grading : included.filter(i => isDatedKind(i.kind) && i.weight != null);
  const total = summed.reduce((n, i) => n + (i.weight ?? 0), 0);
  if (total > 100.5) out.push({ field: "item", message: `These weights add up to ${Math.round(total * 10) / 10} percent, over 100. Check them before saving.` });
  return out;
}
