import { describe, expect, it } from "vitest";
import { FREE_BUILDS_PER_MONTH, FREE_COURSES, FREE_MOCKS_PER_MONTH } from "./counter";
import { showTour } from "./selectors";
import { DEFAULT_SETTINGS, initialState } from "./store";
import { FREE_NUMBERS, TOUR, helpCards } from "./tourCopy";
import { harness } from "./testkit";

const base = () => ({ ...initialState(0), ready: true });

describe("first run walkthrough selector", () => {
  it("shows on a new device: unseen, no courses, no builds", () => {
    expect(showTour(base())).toBe(true);
  });
  it("does not show once seen", () => {
    expect(showTour({ ...base(), settings: { ...DEFAULT_SETTINGS, tourSeen: true } })).toBe(false);
  });
  it("does not show when any course exists", () => {
    expect(showTour({ ...base(), courses: [{ id: "c1" } as never] })).toBe(false);
  });
  it("does not show when any build exists", () => {
    expect(showTour({ ...base(), builds: { b1: {} as never } })).toBe(false);
  });
  it("does not show before the saved state has loaded", () => {
    expect(showTour({ ...base(), ready: false })).toBe(false);
  });
});

describe("tourSeen setting", () => {
  it("defaults to false for a saved state from before build 9, with no migration", async () => {
    const h = harness();
    // A meta record written by build 8: settings without the new flag.
    await h.app.set("cj.v1.meta", { settings: { warmupEnabled: false, warmupHour: 7, dailyMinutes: 30 } });
    await h.store.init();
    const s = h.store.getState().settings;
    expect(s.tourSeen).toBe(false);
    expect(s.warmupEnabled).toBe(false);
    expect(s.warmupHour).toBe(7);
  });
  it("round trips through a relaunch", async () => {
    const h = harness();
    await h.store.init();
    h.store.setSettings({ tourSeen: true });
    await h.store.flush();
    const again = harness({ app: h.app, chain: h.chain });
    await again.store.init();
    expect(again.store.getState().settings.tourSeen).toBe(true);
    expect(showTour(again.store.getState())).toBe(false);
  });
});

describe("walkthrough and help copy", () => {
  const numbersIn = (text: string) => (text.match(/\b(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b/gi) ?? []).map(x => x.toLowerCase());
  it("has five tour screens and the last one says START", () => {
    expect(TOUR.length).toBe(5);
    expect(TOUR.slice(0, 4).every(t => t.button === "NEXT")).toBe(true);
    expect(TOUR[4].button).toBe("START");
  });
  it("renders all seven help cards in order for both platforms", () => {
    for (const platform of ["ios", "android"]) {
      const cards = helpCards(platform);
      expect(cards.map(c => c.title)).toEqual([
        "THE TOUR", "WHAT'S FREE AND WHAT ISN'T", "FILES THAT WORK", "WHEN A FILE LOOKS GRAYED OUT",
        "WHEN A SYLLABUS WON'T READ", "WHY SIGN IN SHOWS UP", "STILL STUCK",
      ]);
      expect(cards[0].paragraphs.length).toBe(5);
      expect(cards[6].action).toBe("support");
    }
  });
  it("holds any free allowance number to counter.ts", () => {
    expect(FREE_NUMBERS).toEqual({ builds: FREE_BUILDS_PER_MONTH, courses: FREE_COURSES, mocks: FREE_MOCKS_PER_MONTH });
    expect([FREE_BUILDS_PER_MONTH, FREE_COURSES, FREE_MOCKS_PER_MONTH]).toEqual([5, 2, 2]);
    const allowed = new Set(["1", "one", "3", "three", "5", "five", "2", "two", "7"]);
    const free = helpCards("ios")[1];
    for (const n of numbersIn([free.title, ...free.paragraphs].join(" "))) expect(allowed.has(n)).toBe(true);
    // Any "N free Study Builds / course / mock" phrase in any copy must use the real number.
    const all = [...TOUR.map(t => t.body), ...helpCards("ios").flatMap(c => c.paragraphs)].join(" ");
    for (const m of all.matchAll(/(\d+|one|two|three|four|five)\s+free\s+(study builds?|courses?|mock)/gi)) {
      const word = m[2].toLowerCase();
      const want = word.startsWith("study") ? FREE_BUILDS_PER_MONTH : word.startsWith("course") ? FREE_COURSES : FREE_MOCKS_PER_MONTH;
      const got = ({ one: 1, two: 2, three: 3, four: 4, five: 5 } as Record<string, number>)[m[1].toLowerCase()] ?? Number(m[1]);
      expect(got).toBe(want);
    }
  });
  it("states the allowance in number words that match counter.ts", () => {
    const word = (n: number) => ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"][n];
    const free = helpCards("ios")[1].paragraphs.join(" ");
    expect(free).toContain(`${word(FREE_BUILDS_PER_MONTH)} free Study Builds and ${word(FREE_MOCKS_PER_MONTH)} free mock exams every month`);
    expect(free).toContain(`Your first ${word(FREE_COURSES)} courses are free`);
    expect(TOUR[3].body).toContain(`${word(FREE_BUILDS_PER_MONTH)} free Study Builds every month`);
  });
  it("names Google on Android and Apple on iOS, and nowhere else", () => {
    // "Google Slides" names a file source, not the sign in provider, so it is set aside.
    const text = (p: string) => (helpCards(p).flatMap(c => [c.title, ...c.paragraphs, c.note ?? ""]).join(" ") + TOUR.map(t => t.title + t.body).join(" ")).replace(/Google Slides/g, "Slides");
    expect(text("android")).toContain("Google");
    expect(text("android")).not.toContain("Apple");
    expect(text("ios")).toContain("Apple");
    expect(text("ios")).not.toContain("Google");
    expect(TOUR.map(t => t.body).join(" ")).not.toMatch(/Apple|Google|App Store|Google Play/);
  });
  it("contains no em dashes or double hyphens", () => {
    const all = [...TOUR.flatMap(t => [t.title, t.body]), ...helpCards("android").flatMap(c => [c.title, ...c.paragraphs, c.note ?? ""])].join(" ");
    expect(all).not.toMatch(/—|--/);
  });
});
