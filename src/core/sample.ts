import type { SkeletonItem } from "./syllabus";

/**
 * A sample class and study set that ship inside the app, so the whole loop (a class with real looking dates,
 * a plan, cards and a quiz) can be seen in the first two minutes, with no account, no server call and no
 * free allowance spent. It is plainly labeled as a sample everywhere it appears.
 */
export const SAMPLE_BUILD_ID = "sample-biology";
export const SAMPLE_COURSE_NAME = "Sample class: Intro Biology";

const DAY = 86_400_000;
const ymd = (t: number) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/** Dated items fall a few weeks out from the day the sample is opened, so the plan always has a live countdown. */
export function sampleItems(now: number, newId: () => string): SkeletonItem[] {
  const item = (kind: SkeletonItem["kind"], label: string, days: number | null, weight: number | null, detail: string): SkeletonItem =>
    ({ id: newId(), kind, label, date: days === null ? null : ymd(now + days * DAY), weight, detail, include: true });
  return [
    item("quiz", "Quiz 1: Cells", 9, 10, "Chapters 1 and 2."),
    item("exam", "Midterm exam", 23, 30, "Chapters 1 to 5."),
    item("assignment", "Lab report: Osmosis", 16, 15, "Due before class."),
    item("exam", "Final exam", 51, 40, "Everything."),
    item("officeHours", "Office hours", null, null, "Tuesdays 2 to 4 pm."),
  ];
}

export const SAMPLE_BUILD_RAW = {
  title: "Sample: How cells make energy",
  summary: "Cells turn glucose into usable energy in three stages. Glycolysis splits glucose in the cytoplasm. The Krebs cycle and the electron transport chain run in the mitochondria, and the last stage makes most of the ATP. Without oxygen, cells fall back on fermentation, which makes far less.",
  cards: [
    { front: "Glycolysis", back: "The first stage. It splits glucose into two pyruvate in the cytoplasm and needs no oxygen.", topic: "Stages" },
    { front: "Where is most ATP made?", back: "At the electron transport chain, on the inner membrane of the mitochondria.", topic: "Stages" },
    { front: "Fermentation", back: "The backup path when oxygen is missing. It keeps glycolysis running but yields only 2 ATP per glucose.", topic: "Stages" },
    { front: "ATP", back: "The molecule cells spend as energy.", topic: "Basics" },
  ],
  questions: [
    { kind: "multiple_choice", topic: "Stages", prompt: "Where does glycolysis happen?", options: ["Nucleus", "Cytoplasm", "Ribosome", "Mitochondria"], answer: "Cytoplasm", reason: "It runs outside the mitochondria and needs no oxygen." },
    { kind: "tf", topic: "Stages", prompt: "Fermentation needs oxygen.", answer: "False", reason: "Fermentation is the path cells use when oxygen is missing." },
    { kind: "multiple_choice", topic: "Basics", prompt: "Which molecule do cells spend as energy?", options: ["DNA", "ATP", "Glucose", "Pyruvate"], answer: "ATP", reason: "ATP carries energy to wherever the cell needs it." },
  ],
  facts: [{ kind: "formula", label: "Cellular respiration", value: "C6H12O6 + 6 O2 -> 6 CO2 + 6 H2O + ATP" }],
  likely: [{ topic: "Stages", prompt: "Compare aerobic respiration with fermentation.", outline: "Oxygen, where each runs, and how much ATP each makes." }],
};
