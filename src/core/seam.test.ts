// Seam: pasted material -> real runBuild -> saved record on disk -> answers -> real totals -> backup file -> a fresh phone.
// Real code: AppStore, selectors, backup, repair, counter. Named mocks: the server API (testkit goodBuild), the key value
// storage (MemKV), sign in and the clock. No screen is rendered here; the screens are covered in src/render.
import { describe, expect, it } from "vitest";
import { allowanceView, courseReadiness, homeModel, readinessCoverage } from "./selectors";
import { harness, material } from "./testkit";

describe("input to saved record to total to export", () => {
  it("a real build and a sample both exist, only the real one reaches totals and the backup, and a fresh phone gets the same set", async () => {
    const a = harness();
    await a.store.init();
    const now = a.clock.now;

    const made = await a.store.runBuild({ text: material("seam notes"), courseId: null });
    if (made.status !== "ok") throw new Error("build failed");
    const real = made.build;

    // Saved record: the set and its source are on disk, and the index names it.
    expect(await a.app.get(`cj.v1.build.${real.id}`, null)).toMatchObject({ id: real.id });
    expect(await a.app.get<string[]>("cj.v1.builds", [])).toContain(real.id);
    expect(await a.store.sourceText(real.id)).toContain("seam notes");

    // Answers: one real answer, and several sample answers that must not count.
    a.store.recordAnswer(real.questions[0], true, "sure", "practice");
    const sample = a.store.addSample();
    const sampleBuild = a.store.getState().builds[sample.buildId];
    for (const q of sampleBuild.questions.slice(0, 3)) a.store.recordAnswer(q, true, "sure", "practice");

    // Totals: the allowance counts one real build, readiness reads the real answer only.
    const s = a.store.getState();
    expect(s.counter.builds).toBe(1);
    expect(allowanceView(s, now).text).toMatch(/4/);
    expect(readinessCoverage(s, "all").answered).toBe(1);
    expect(courseReadiness(s, "all")).not.toBeNull();
    expect(homeModel(s, now)).toBeTruthy();

    // Export: the real set is in the file, the sample is not, and no allowance or purchase state travels.
    const file = await a.store.exportBackupFile(true);
    expect(file).toContain(real.id);
    expect(file).not.toContain(sample.buildId);
    expect(file).not.toMatch(/boosts|proUsage|"counter"/);

    // A fresh phone: the set comes back whole, with its source, and the new phone's allowance is untouched.
    const b = harness();
    await b.store.init();
    const r = await b.store.importBackupFile(file);
    expect(r).toEqual({ ok: true, added: { courses: 0, builds: 1 } });
    const restored = b.store.getState().builds[real.id];
    expect(restored.cards.length).toBe(real.cards.length);
    expect(restored.questions.length).toBe(real.questions.length);
    expect(await b.store.sourceText(real.id)).toContain("seam notes");
    expect(b.store.getState().counter.builds).toBe(0);
    expect(allowanceView(b.store.getState(), now).text).toMatch(/5/);

    // And a relaunch of the first phone reads the same record back with the same totals.
    const again = harness({ app: a.app, chain: a.chain });
    await again.store.init();
    expect(again.store.getState().builds[real.id].id).toBe(real.id);
    expect(again.store.getState().counter.builds).toBe(1);
    expect(readinessCoverage(again.store.getState(), "all").answered).toBe(1);
  });
});
