import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import app from "../../app.json";
import brand from "./brand.json";
import { BOOST_TEN, PLAN_ANNUAL, PLAN_MONTHLY } from "./entitlement";
import { FREE_BUILDS_PER_MONTH, FREE_COURSES, FREE_MOCKS_PER_MONTH } from "./counter";

const walk = (d: string): string[] => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });

describe("the Finale rename", () => {
  it("shows the new name and keeps every identifier the stores and old installs depend on", () => {
    expect(app.expo.name).toBe("Finale");
    expect(brand.name).toBe("Finale");
    expect(brand.storeTitle).toBe("Finale: AI Exam Coach");
    expect(brand.subtitle).toBe("Make finals your finale.");
    expect(app.expo.android.package).toBe("com.gatheringmoss.cramjam");
    expect(app.expo.ios.bundleIdentifier).toBe("com.gatheringmoss.cramjam");
    expect([PLAN_MONTHLY, PLAN_ANNUAL, BOOST_TEN]).toEqual(["monthly", "annual", "boost10"].map(n => ["com", "gatheringmoss", "cramjam", n].join(".")));
    expect([FREE_BUILDS_PER_MONTH, FREE_COURSES, FREE_MOCKS_PER_MONTH]).toEqual([5, 2, 2]);
  });
  it("leaves no old name or slogan in anything a student can read", () => {
    const files = [...walk("src").filter(f => /\.(tsx?|json)$/.test(f) && !f.endsWith(".test.ts")), "app.json"];
    for (const f of files) {
      const text = readFileSync(f, "utf8").replace(/com\.gatheringmoss\.cramjam/g, "").replace(/pages\/cramjam-[a-z-]+/g, "").replace(/cramjam-server\.vercel\.app/g, "").replace(/"(slug|scheme)": "cramjam"/g, "");
      const visible = text.split("\n").filter(l => !/^\s*(\/\/|\*|\/\*)/.test(l));
      for (const line of visible) {
        expect(/cramjam/i.test(line.replace(/DECK_FORMAT|"cramjam-deck"|\.cramjam|cramjam-focus|cj\./g, "")) ? `${f}: ${line}` : "").toBe("");
        expect(/cram it smarter/i.test(line) ? `${f}: ${line}` : "").toBe("");
      }
    }
  });
});
