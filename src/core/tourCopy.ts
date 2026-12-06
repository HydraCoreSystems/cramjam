import { FREE_BUILDS_PER_MONTH, FREE_COURSES, FREE_MOCKS_PER_MONTH } from "./counter";

/** The walkthrough and the help cards. All of the copy lives here, once, so the tour and the help screen can never drift apart. */
export type Platform = "ios" | "android" | string;

export interface TourScreen { title: string; body: string; button: "NEXT" | "START" }

export const TOUR: TourScreen[] = [
  {
    title: "YOUR SYLLABUS DOES THE ORGANIZING",
    body: "CramJam reads your class syllabus and pulls out the exam dates, quiz dates, due dates, and what each one is worth. Then it counts you down to the next test and helps you study for it. You don't set up a calendar. The syllabus is the setup.",
    button: "NEXT",
  },
  {
    title: "START WITH YOUR SYLLABUS",
    body: "Tap ADD A SYLLABUS on the home screen and pick the file your professor gave you. A PDF works. So does a Word file, a photo of the pages, or pasting the text in. Reading your syllabus is always free, and it never uses up a Study Build.",
    button: "NEXT",
  },
  {
    title: "YOU CHECK EVERY DATE",
    body: "CramJam shows you everything it found before it saves anything. Your course name is already filled in. Each topic shows the date your class covers it. If a date looks wrong, fix it right there. Nothing counts down to a wrong date unless you let it. When it all looks right, tap SAVE THIS COURSE.",
    button: "NEXT",
  },
  {
    title: "YOUR NOTES BECOME THE QUIZ",
    // Provider neutral on purpose: this is Google on Android and Apple on iOS.
    body: "When you're ready to study, make a Study Build. Drop in your notes, a photo of them, a PDF, your slides, a recording of a lecture, or just a topic. You get a summary, flashcards, and a practice quiz made from your own material. The first time, the app asks you to sign in. That's the only account, and it takes one tap. You get five free Study Builds every month, and the app always tells you how many you have left before you spend one.",
    button: "NEXT",
  },
  {
    title: "EVERY DAY STARTS HERE",
    body: "Your home screen shows the countdown to your next test and your Daily Five, five quick questions from your own stuff. Reminders come from your syllabus dates on their own. And if you ever forget how any of this works, tap the gear, then HOW CRAMJAM WORKS. This whole tour lives there, word for word.",
    button: "START",
  },
];

export interface HelpCard { id: string; title: string; paragraphs: string[]; note?: string; action?: "tour" | "support" }

export const signInProvider = (platform: Platform) => (platform === "android" ? "Google" : "Apple");

export function helpCards(platform: Platform): HelpCard[] {
  const provider = signInProvider(platform);
  return [
    { id: "tour", title: "THE TOUR", paragraphs: TOUR.map((t, i) => `${i + 1}. ${t.title}`), action: "tour" },
    {
      id: "free",
      title: "WHAT'S FREE AND WHAT ISN'T",
      paragraphs: [
        "Adding a syllabus is always free, and reading it never uses a Study Build. You get five free Study Builds and two free mock exams every month, and they refill when a new month starts. Your first two courses are free too. That is a total, and it does not refill. When a free allowance runs out, the app shows you Pro before anything is charged. Nothing is ever charged without the store asking you first. Bought something on another phone? Tap RESTORE PURCHASES in Settings.",
      ],
    },
    {
      id: "files",
      title: "FILES THAT WORK",
      paragraphs: [
        "PDFs, PowerPoint decks (.pptx), Word files (.docx), plain text files, and photos of pages all work. Lecture recordings work too: record one in the app, or pick an audio file (mp3, m4a, wav, mp4, or webm). Google Slides can't be opened from a link. In Google Slides, export the deck as a PDF or PPTX, then pick that file here. If a PDF is only pictures of pages, there is no text in it to read, so photograph the pages or paste the text instead. Old Word files ending in .doc, old PowerPoint files ending in .ppt, and Keynote files won't open. Export as PDF or PPTX, or paste the text.",
      ],
      note: "PDFs, slide decks, and recordings are sent to CramJam's server so the text can be read out of them, then thrown away. Nothing is kept. Text that came from a file can't be typed over, so you can't change your professor's syllabus by accident. Tap REMOVE THIS FILE, PASTE INSTEAD if you picked the wrong one. You can still fix every date and name on the check screen.",
    },
    {
      id: "grayed",
      title: "WHEN A FILE LOOKS GRAYED OUT",
      paragraphs: [
        "In the file picker, a grayed out file means CramJam can't take that kind of file, so your phone won't let you pick it. It doesn't mean your file is broken. Pick the PDF or Word copy if there is one, photograph the pages, or paste the text instead.",
      ],
    },
    {
      id: "wontread",
      title: "WHEN A SYLLABUS WON'T READ",
      paragraphs: [
        "If the app finds nothing it can use, your dates aren't lost. On the syllabus screen, tap ADD THE DATES BY HAND INSTEAD and type the exam and quiz dates yourself. Your course, countdowns, and reminders all work the same.",
      ],
    },
    {
      id: "signin",
      title: "WHY SIGN IN SHOWS UP",
      paragraphs: [
        `You don't need an account to add a syllabus or look around. Sign in appears once, before your first Study Build, so the app can keep your free builds and purchases straight. It's the only account CramJam has, and on this phone it uses your ${provider} account. No password, no email to check.`,
      ],
    },
    { id: "stuck", title: "STILL STUCK", paragraphs: ["If none of this answers it, reach a human here."], action: "support" },
  ];
}

/** The free allowance numbers any copy may name. Kept here so a test can hold the copy to counter.ts. */
export const FREE_NUMBERS = { builds: FREE_BUILDS_PER_MONTH, courses: FREE_COURSES, mocks: FREE_MOCKS_PER_MONTH };
