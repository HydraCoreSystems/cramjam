import { describe, expect, it } from "vitest";
import { SAMPLE_BUILD_ID, SAMPLE_COURSE_NAME } from "./sample";
import { Telemetry, TelemetryPayload, EVENT_NAMES, cleanStack } from "./telemetry";
import { harness, material } from "./testkit";

describe("the sample class", () => {
  it("works with no account, no server call and no allowance spent, and adds once", async () => {
    const h = harness({ signedIn: false });
    await h.store.init();
    const a = h.store.addSample();
    const b = h.store.addSample();
    expect(a).toEqual(b);
    const s = h.store.getState();
    expect(s.courses.filter(c => c.name === SAMPLE_COURSE_NAME)).toHaveLength(1);
    expect(s.builds[SAMPLE_BUILD_ID].origin).toBe("sample");
    expect(s.builds[SAMPLE_BUILD_ID].cards.length).toBeGreaterThan(2);
    expect(s.counter).toMatchObject({ builds: 0, courses: 0, mocks: 0 });
    expect(h.buildCalls).toHaveLength(0);
  });
  it("gives the sample course dated exams and quizzes in the future", async () => {
    const h = harness({ signedIn: false });
    await h.store.init();
    h.store.addSample();
    const dated = h.store.getState().courses[0].items.filter(i => i.date);
    expect(dated.length).toBeGreaterThanOrEqual(3);
    expect(dated.every(i => new Date(i.date + "T12:00:00").getTime() > h.clock.now)).toBe(true);
  });
  it("still asks for sign in on the first real build", async () => {
    const h = harness({ signedIn: false });
    await h.store.init();
    expect(await h.store.runBuild({ text: material("first"), courseId: null })).toEqual({ status: "needs-signin" });
  });
});

describe("telemetry", () => {
  const env = { install: "i1", version: "1.0.0", platform: "android", day: () => "2026-12-07" };
  it("queues named events with a day and one clean tag, and sends them", async () => {
    const sent: TelemetryPayload[] = [];
    const t = new Telemetry({ send: async p => { sent.push(p); return true; } }, env);
    t.track("build_ok", "free"); t.track("build_ok", "has spaces and Text"); t.track("app_open");
    await t.flush();
    expect(sent).toHaveLength(1);
    expect(sent[0].events).toEqual([{ name: "build_ok", day: "2026-12-07", tag: "free" }, { name: "build_ok", day: "2026-12-07" }, { name: "app_open", day: "2026-12-07" }]);
    expect(t.pending()).toBe(0);
  });
  it("keeps the queue when a send fails and never throws", async () => {
    const t = new Telemetry({ send: async () => { throw new Error("offline"); } }, env);
    t.track("app_open");
    await t.flush();
    expect(t.pending()).toBe(1);
  });
  it("records crashes with a trimmed message and a stack with no file paths", async () => {
    const sent: TelemetryPayload[] = [];
    const t = new Telemetry({ send: async p => { sent.push(p); return true; } }, env);
    const e = new Error("x".repeat(500)); e.stack = "Error: boom\n at f (file:///data/user/0/app/index.bundle:1:2)";
    t.crash(e, true);
    await t.flush();
    expect(sent[0].crashes[0].message.length).toBe(160);
    expect(sent[0].crashes[0].stack).not.toContain("file://");
    expect(cleanStack("a\n".repeat(40)).split("\n").length).toBeLessThanOrEqual(12);
  });
  it("has no event that could carry student content", () => {
    for (const n of EVENT_NAMES) expect(n).toMatch(/^[a-z_]+$/);
  });
  it("the store reports build events without any text", async () => {
    const events: [string, string | undefined][] = [];
    const h = harness({ signedIn: true });
    (h.store as unknown as { d: { track?: (n: string, t?: string) => void } }).d.track = (n, t) => events.push([n, t]);
    await h.store.init();
    await h.store.runBuild({ text: material("telem"), courseId: null });
    expect(events).toEqual([["build_started", "free"], ["build_ok", "free"]]);
  });
});
