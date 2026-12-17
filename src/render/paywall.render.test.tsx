// @vitest-environment jsdom
// The paywall on the cold door: it must not claim the free allowance is spent when it is not, Pro gets its own
// honest heading, and a signed out phone is offered sign in before any plan, price or purchase. The route reason
// is an allowlist: a missing, unknown or prototype name such as "constructor" is a plain build reason.
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const holder = vi.hoisted(() => ({
  app: undefined as unknown,
  prices: ["US$59.99", "US$7.99", "US$4.99"],
  reason: "build" as string | null,
  os: "android" as "android" | "ios",
  catalogs: 0,
  catalog: "ok" as "ok" | "fails" | "hangs",
  iap: true,
}));

vi.mock("react-native", async () => {
  const web = await import("react-native-web");
  return {
    ...web,
    Platform: { ...web.Platform, get OS() { return holder.os; }, select: (o: Record<string, unknown>) => o[holder.os] ?? o.default },
    Alert: { alert: () => {} }, Linking: { openURL: async () => {} },
  };
});
vi.mock("react-native-safe-area-context", () => ({ SafeAreaView: ({ children }: { children: unknown }) => children, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
vi.mock("expo-router", () => ({
  router: { replace: () => {}, push: () => {}, back: () => {} },
  useRouter: () => ({ replace: () => {}, push: () => {}, back: () => {} }),
  useLocalSearchParams: () => (holder.reason == null ? {} : { reason: holder.reason }),
}));
vi.mock("../services/googleAuth", () => ({ googleSupported: () => true }));
vi.mock("expo-apple-authentication", () => ({ AppleAuthenticationButton: () => null, AppleAuthenticationButtonType: { SIGN_IN: 0 }, AppleAuthenticationButtonStyle: { WHITE: 0 } }));
vi.mock("../services/iap", async () => {
  const { PLAN_ANNUAL, PLAN_MONTHLY, BOOST_TEN } = await import("../core/entitlement");
  return {
    iapAvailable: () => holder.iap,
    storeName: () => "Google Play",
    accountName: () => "Google account",
    loadCatalog: async () => {
      holder.catalogs++;
      if (holder.catalog === "fails") throw new Error("catalog down");
      if (holder.catalog === "hangs") return new Promise<never>(() => {});
      return [
        { sku: PLAN_ANNUAL, title: "FinaleIt Pro Annual", price: holder.prices[0], trial: false, trialLength: null },
        { sku: PLAN_MONTHLY, title: "FinaleIt Pro Monthly", price: holder.prices[1], trial: false, trialLength: null },
        { sku: BOOST_TEN, title: "Finals Boost", price: holder.prices[2], trial: false, trialLength: null },
      ];
    },
    buy: async () => undefined,
    restore: async () => [],
  };
});
vi.mock("../state/AppProvider", () => ({ useApp: () => holder.app, useStore: () => (holder.app as { store: unknown }).store }));

import { monthKey } from "../core/dates";
import { PLAN_MONTHLY } from "../core/entitlement";
import { harness } from "../core/testkit";

afterEach(cleanup);

const FUTURE = 30 * 24 * 60 * 60 * 1000;

/** Let the catalog promise and the state update it causes land, so a "sells nothing" check is about the settled screen. */
async function settle() {
  await act(async () => { await new Promise(r => setTimeout(r, 0)); });
}

/** The real store and the real screen, with the counter, the account, the route reason and the phone set by the test. */
async function mountPaywall(opts: { used?: number; month?: string; signedIn?: boolean; pro?: boolean; boosts?: number; reason?: string | null; os?: "android" | "ios"; serverLimits?: boolean; catalog?: "ok" | "fails" | "hangs"; iap?: boolean } = {}) {
  const { used = 0, month = "2026-11", signedIn = true, pro = false, boosts = 0, reason = "build", os = "android", serverLimits = false, catalog = "ok", iap = true } = opts;
  holder.reason = reason;
  holder.os = os;
  holder.catalogs = 0;
  holder.catalog = catalog;
  holder.iap = iap;
  const h = harness({ signedIn });
  await h.store.init();
  const s = h.store.getState();
  s.counter = { month, builds: used, courses: 0, mocks: 0 };
  s.entitlement = { until: pro ? h.clock.now + FUTURE : null, boosts };
  if (serverLimits) s.serverLimits = { monthlyBuilds: 50, monthlySyllabuses: 5, monthlyAsks: 50, monthlyTranscribeCeiling: 60 };
  holder.app = { store: h.store, state: h.store.getState(), now: h.clock.now };
  const { default: Paywall } = await import("../app/paywall");
  return { ui: render(<Paywall />), h, Paywall };
}

describe("rendered paywall: honest words about the allowance", () => {
  it("signed in with free builds left, it never says the allowance is used and it names the builds left", async () => {
    await mountPaywall({ used: 0 });
    expect(screen.queryByText(/used this month's free Study Builds/)).toBeNull();
    expect(screen.getByText(/5 free Study Builds left this month/)).toBeTruthy();
    expect(screen.getByText("FinaleIt Pro")).toBeTruthy();
    expect(screen.queryByText(/nothing is needed to keep going/)).toBeNull();
  });

  it("with one build left it says one build, not one builds", async () => {
    await mountPaywall({ used: 4 });
    expect(screen.getByText(/1 free Study Build left this month/)).toBeTruthy();
    expect(screen.queryByText(/1 free Study Builds left/)).toBeNull();
    expect(screen.queryByText(/used this month's free Study Builds/)).toBeNull();
  });

  it("signed in with the allowance spent, it says so", async () => {
    await mountPaywall({ used: 5 });
    expect(screen.getByText("You've used this month's free Study Builds")).toBeTruthy();
  });

  it("spent with Boosts left, it says the true spent words and that the next build is covered", async () => {
    await mountPaywall({ used: 5, boosts: 10 });
    expect(screen.getByText("You've used this month's free Study Builds")).toBeTruthy();
    expect(screen.getByText(/You have 10 Boost builds left, so your next Study Build is already covered/)).toBeTruthy();
  });

  it("a server Study Build limit for a free account states free 5 and Pro 50, sells Pro, and offers no Boost the gate cannot draw next", async () => {
    const { ui } = await mountPaywall({ used: 2, reason: "server-build-limit", serverLimits: true });
    await settle();
    expect(screen.getByText("You've reached this month's Study Build limit")).toBeTruthy();
    expect(screen.getByText(/this month's free Study Builds on your account are used\. Free includes 5 Study Builds a month and Pro includes 50/)).toBeTruthy();
    expect(screen.queryByText(/applies on every plan/)).toBeNull();
    expect(screen.getByText("CHOOSE ANNUAL")).toBeTruthy();
    expect(screen.queryByText("GET A BOOST PACK")).toBeNull();
    expect(ui.container.textContent).not.toContain("US$4.99");
    expect(screen.getByText(/at most on any plan/)).toBeTruthy();
  });

  it("a server Study Build limit for Pro names the Pro allowance and sells nothing", async () => {
    const { ui } = await mountPaywall({ used: 2, pro: true, reason: "server-build-limit", serverLimits: true });
    await settle();
    expect(screen.getByText(/this month's Pro Study Builds on your account are used\. Pro includes 50 Study Builds a month/)).toBeTruthy();
    expect(screen.queryByText("CHOOSE ANNUAL")).toBeNull();
    expect(screen.queryByText("GET A BOOST PACK")).toBeNull();
    expect(ui.container.textContent).not.toContain("US$");
  });

  it("buying Pro after a server Study Build limit never then says the Pro builds are used", async () => {
    const { ui, h, Paywall } = await mountPaywall({ used: 2, reason: "server-build-limit", serverLimits: true });
    await settle();
    await h.store.recordPurchase({ productId: PLAN_MONTHLY, transactionId: "flip-server", expirationDateIOS: h.clock.now + FUTURE });
    holder.app = { store: h.store, state: h.store.getState(), now: h.clock.now };
    ui.rerender(<Paywall />);
    await settle();
    expect(screen.getByText("YOU'RE IN")).toBeTruthy();
    expect(screen.getByText(/Your FinaleIt Pro plan is active/)).toBeTruthy();
    expect(screen.queryByText(/Pro Study Builds on your account are used/)).toBeNull();
  });

  it("a tutor ask limit sells nothing at all, because no plan and no Boost adds tutor asks", async () => {
    const { ui } = await mountPaywall({ used: 2, reason: "server-ask-limit", serverLimits: true });
    await settle();
    expect(holder.catalogs).toBeGreaterThan(0);
    expect(screen.getByText("You've reached this month's tutor asks")).toBeTruthy();
    expect(screen.getByText(/Pro and a Finals Boost do not add tutor asks, so nothing here can raise this limit/)).toBeTruthy();
    expect(screen.queryByText("CHOOSE ANNUAL")).toBeNull();
    expect(screen.queryByText("CHOOSE MONTHLY")).toBeNull();
    expect(screen.queryByText("GET A BOOST PACK")).toBeNull();
    expect(screen.queryByText(/Study Builds every month/)).toBeNull();
    expect(ui.container.textContent).not.toContain("US$");
    expect(screen.getByText(/50 tutor asks/)).toBeTruthy();
  });

  it("a counter from last month refills, so it names the full allowance instead of a spent one", async () => {
    await mountPaywall({ used: 5, month: "2026-10" });
    expect(screen.getByText(/5 free Study Builds left this month/)).toBeTruthy();
    expect(screen.queryByText(/used this month's free Study Builds/)).toBeNull();
  });

  it("Pro on a build reason gets its own heading, not the free spent heading", async () => {
    await mountPaywall({ used: 5, pro: true });
    expect(screen.getByText(/Your FinaleIt Pro plan is active/)).toBeTruthy();
    expect(screen.queryByText(/used this month's free Study Builds/)).toBeNull();
    expect(screen.queryByText(/You've used this month's builds/)).toBeNull();
  });

  it("after buying Pro the heading stays honest, even with all five free builds left", async () => {
    const { ui, h, Paywall } = await mountPaywall({ used: 0 });
    expect(screen.getByText(/5 free Study Builds left this month/)).toBeTruthy();
    await h.store.recordPurchase({ productId: PLAN_MONTHLY, transactionId: "flip", expirationDateIOS: h.clock.now + FUTURE });
    holder.app = { store: h.store, state: h.store.getState(), now: h.clock.now };
    ui.rerender(<Paywall />);
    expect(screen.getByText("YOU'RE IN")).toBeTruthy();
    expect(screen.getByText(/Your FinaleIt Pro plan is active/)).toBeTruthy();
    expect(screen.queryByText(/used this month's free Study Builds/)).toBeNull();
    expect(screen.queryByText(/free Study Builds? left this month/)).toBeNull();
  });
});

describe("rendered paywall: a plan that is already active", () => {
  // An active plan covers the free allowance on every reason. Pro must never hear free spent words, or be sold
  // the plan it already has.
  for (const reason of ["build", "course", "mock"] as const) {
    it(`Pro on ${reason} gets the plan heading, no free spent words and no plan price`, async () => {
      const { ui } = await mountPaywall({ used: 5, pro: true, reason });
      await settle();
      expect(holder.catalogs).toBeGreaterThan(0);
      expect(screen.getByText("FinaleIt Pro")).toBeTruthy();
      expect(screen.getByText(/Your FinaleIt Pro plan is active/)).toBeTruthy();
      expect(screen.queryByText(/used this month's free Study Builds/)).toBeNull();
      expect(screen.queryByText(/Your two free courses are used/)).toBeNull();
      expect(screen.queryByText(/used this month's free mock exams/)).toBeNull();
      expect(screen.queryByText("CHOOSE ANNUAL")).toBeNull();
      expect(screen.queryByText("CHOOSE MONTHLY")).toBeNull();
      expect(ui.container.textContent).not.toContain("US$59.99");
      expect(ui.container.textContent).not.toContain("US$7.99");
    });
  }

  for (const reason of ["course", "mock"] as const) {
    it(`a purchase on ${reason} turns the free spent heading into the honest plan heading`, async () => {
      const { ui, h, Paywall } = await mountPaywall({ used: 5, reason });
      await settle();
      expect(ui.container.textContent).toContain(reason === "course" ? "Your two free courses are used" : "You've used this month's free mock exams");
      await h.store.recordPurchase({ productId: PLAN_MONTHLY, transactionId: `flip-${reason}`, expirationDateIOS: h.clock.now + FUTURE });
      holder.app = { store: h.store, state: h.store.getState(), now: h.clock.now };
      ui.rerender(<Paywall />);
      await settle();
      expect(screen.getByText("YOU'RE IN")).toBeTruthy();
      expect(screen.getByText(/Your FinaleIt Pro plan is active/)).toBeTruthy();
      expect(screen.queryByText(/Your two free courses are used/)).toBeNull();
      expect(screen.queryByText(/used this month's free mock exams/)).toBeNull();
      expect(screen.queryByText("CHOOSE ANNUAL")).toBeNull();
      expect(ui.container.textContent).not.toContain("US$59.99");
    });
  }

  it("Pro on pro-exhausted keeps its true heading, is not sold the plan again, and can draw a Boost next", async () => {
    const { ui } = await mountPaywall({ used: 5, pro: true, reason: "pro-exhausted" });
    await settle();
    expect(screen.getByText("You've used this month's builds")).toBeTruthy();
    expect(screen.queryByText("CHOOSE ANNUAL")).toBeNull();
    expect(screen.queryByText("CHOOSE MONTHLY")).toBeNull();
    expect(ui.container.textContent).not.toContain("US$59.99");
    expect(screen.getByText("GET A BOOST PACK")).toBeTruthy();
  });
});

describe("rendered paywall: a signed out phone is asked to sign in first", () => {
  it("signed out and spent, it claims no allowance spent and sells nothing once the catalog has settled", async () => {
    const { ui } = await mountPaywall({ used: 5, signedIn: false });
    await settle();
    expect(holder.catalogs).toBeGreaterThan(0);
    expect(screen.getByText("Sign in first")).toBeTruthy();
    expect(screen.getByText("SIGN IN WITH GOOGLE")).toBeTruthy();
    expect(screen.queryByText(/used this month's free Study Builds/)).toBeNull();
    expect(screen.queryByText(/You've used this month's builds/)).toBeNull();
    expect(screen.queryByText("CHOOSE ANNUAL")).toBeNull();
    expect(screen.queryByText("CHOOSE MONTHLY")).toBeNull();
    expect(screen.queryByText("GET A BOOST PACK")).toBeNull();
    expect(screen.queryByText("RESTORE PURCHASES")).toBeNull();
    expect(ui.container.textContent).not.toContain("US$59.99");
  });

  it("signed out with builds left, it still claims nothing about the allowance and sells nothing", async () => {
    const { ui } = await mountPaywall({ used: 0, signedIn: false });
    await settle();
    expect(screen.getByText("Sign in first")).toBeTruthy();
    expect(screen.queryByText(/free Study Builds? left this month/)).toBeNull();
    expect(screen.queryByText("CHOOSE ANNUAL")).toBeNull();
    expect(ui.container.textContent).not.toContain("US$59.99");
  });
});

describe("rendered paywall: any route reason from a signed out phone", () => {
  // Course and mock need no account, so they stay as they are; every build family reason and every unknown name
  // must ask who the student is before the screen says anything about the allowance or sells a plan.
  const REASONS = ["build", "pro-exhausted", "server-build-limit", "server-ask-limit", "constructor", "toString", "__proto__", "hasOwnProperty", "xyz", "", null] as const;

  for (const reason of REASONS) {
    it(`reason ${String(reason)} asks for sign in first and sells nothing once the catalog has settled`, async () => {
      const { ui } = await mountPaywall({ used: 5, signedIn: false, reason });
      await settle();
      expect(holder.catalogs).toBeGreaterThan(0);
      expect(screen.getByText("Sign in first")).toBeTruthy();
      expect(screen.getByText(/Sign in with Google/)).toBeTruthy();
      for (const claim of [/used this month's free Study Builds/, /You've used this month's builds/, /You've reached this month's Study Build limit/, /You've reached this month's tutor asks/, /free Study Builds? left this month/]) {
        expect(screen.queryByText(claim)).toBeNull();
      }
      expect(screen.queryByText("CHOOSE ANNUAL")).toBeNull();
      expect(screen.queryByText("CHOOSE MONTHLY")).toBeNull();
      expect(screen.queryByText("GET A BOOST PACK")).toBeNull();
      expect(screen.queryByText("RESTORE PURCHASES")).toBeNull();
      expect(ui.container.textContent).not.toContain("US$59.99");
    });
  }

  it("signed in, a prototype reason falls back to the true build paywall", async () => {
    await mountPaywall({ used: 5, reason: "constructor" });
    await waitFor(() => expect(screen.getByText("CHOOSE ANNUAL")).toBeTruthy());
    expect(screen.getByText("You've used this month's free Study Builds")).toBeTruthy();
  });
});

describe("rendered paywall: the reason parser", () => {
  it("defaults a missing reason to build", () => {
    expect(holder.reason).toBeDefined();
    return import("../app/paywall").then(({ paywallReason }) => {
      expect(paywallReason(undefined)).toBe("build");
      expect(paywallReason(null)).toBe("build");
      expect(paywallReason("")).toBe("build");
    });
  });

  it("defaults prototype and unknown names to build", async () => {
    const { paywallReason } = await import("../app/paywall");
    for (const name of ["constructor", "toString", "__proto__", "hasOwnProperty", "valueOf", "xyz"]) expect(paywallReason(name)).toBe("build");
  });

  it("passes the six known reasons through, and takes the first of a repeated parameter", async () => {
    const { paywallReason } = await import("../app/paywall");
    for (const r of ["build", "pro-exhausted", "course", "mock", "server-build-limit", "server-ask-limit"] as const) expect(paywallReason(r)).toBe(r);
    expect(paywallReason(["mock", "build"])).toBe("mock");
  });
});

describe("rendered paywall: the sign in words match the phone", () => {
  it("on Android the copy and the control name Google", async () => {
    await mountPaywall({ used: 5, signedIn: false, os: "android" });
    expect(screen.getByText(/Sign in with Google/)).toBeTruthy();
    expect(screen.getByText("SIGN IN WITH GOOGLE")).toBeTruthy();
  });

  it("on iPhone the copy names Apple only, because Apple is the only control there", async () => {
    const { ui } = await mountPaywall({ used: 5, signedIn: false, os: "ios" });
    expect(screen.getByText(/Sign in with Apple/)).toBeTruthy();
    expect(ui.container.textContent).not.toContain("Google");
  });
});

describe("rendered paywall: prices come only from the store", () => {
  it("shows the store's display prices, and no price of its own", async () => {
    const { ui } = await mountPaywall({ used: 5 });
    await waitFor(() => expect(screen.getByText(/US\$59\.99/)).toBeTruthy());
    const page = ui.container.textContent ?? "";
    for (const price of ["US$59.99", "US$7.99", "US$4.99"]) expect(page).toContain(price);
    expect(page.match(/[$\u20ac\u00a3]\s?\d/g) ?? []).toHaveLength(3);
  });

  it("shows a long store price whole, with no cut text", async () => {
    holder.prices = ["US$1,299.99", "US$129.99", "US$1,299.99"];
    try {
      const { ui } = await mountPaywall({ used: 5 });
      await waitFor(() => expect(ui.container.textContent).toContain("US$129.99"));
      expect(ui.container.textContent).toContain("US$1,299.99");
    } finally { holder.prices = ["US$59.99", "US$7.99", "US$4.99"]; }
  });

  it("the harness clock is the month the counter is read in", async () => {
    const { h } = await mountPaywall({ used: 0 });
    expect(monthKey(h.clock.now)).toBe("2026-11");
  });
});

describe("rendered paywall: catalog words only where a purchase is on offer", () => {
  // Retry can never reveal a remedy on a screen that sells nothing, so the spinner and the failure note stay off it.
  const noCatalogWords = (ui: { container: HTMLElement }) => {
    expect(ui.container.textContent).not.toContain("CAN'T REACH");
    expect(ui.container.textContent).not.toContain("Prices can't be shown");
    expect(screen.queryByText("TRY AGAIN")).toBeNull();
    expect(ui.container.textContent).not.toContain("PURCHASES ARE ON IPHONE AND IPAD");
  };

  it("a tutor ask limit with the catalog down invites no purchase chase", async () => {
    const { ui } = await mountPaywall({ used: 2, reason: "server-ask-limit", serverLimits: true, catalog: "fails" });
    await settle();
    expect(screen.getByText("You've reached this month's tutor asks")).toBeTruthy();
    noCatalogWords(ui);
  });

  it("signed out with the catalog down, sign in stands alone", async () => {
    const { ui } = await mountPaywall({ used: 5, signedIn: false, catalog: "fails" });
    await settle();
    expect(screen.getByText("Sign in first")).toBeTruthy();
    noCatalogWords(ui);
  });

  it("Pro on a server Study Build limit with the catalog down is offered no retry", async () => {
    const { ui } = await mountPaywall({ used: 2, pro: true, reason: "server-build-limit", serverLimits: true, catalog: "fails" });
    await settle();
    expect(screen.getByText(/this month's Pro Study Builds on your account are used/)).toBeTruthy();
    noCatalogWords(ui);
  });

  it("Pro on course and mock, where no card can appear, gets no catalog words either", async () => {
    for (const reason of ["course", "mock"] as const) {
      const { ui } = await mountPaywall({ used: 5, pro: true, reason, catalog: "fails" });
      await settle();
      noCatalogWords(ui);
      cleanup();
    }
  });

  it("where purchases are not sold on this platform, a no sale screen still says nothing about buying", async () => {
    const { ui } = await mountPaywall({ used: 2, reason: "server-ask-limit", serverLimits: true, iap: false });
    await settle();
    noCatalogWords(ui);
  });

  it("a free build screen with the catalog down keeps the failure note and the retry", async () => {
    const { ui } = await mountPaywall({ used: 5, catalog: "fails" });
    await settle();
    expect(ui.container.textContent).toContain("CAN'T REACH GOOGLE PLAY");
    expect(screen.getByText("TRY AGAIN")).toBeTruthy();
  });

  it("Pro spent, where a Boost really is next, keeps the failure note and the retry", async () => {
    const { ui } = await mountPaywall({ used: 5, pro: true, reason: "pro-exhausted", catalog: "fails" });
    await settle();
    expect(ui.container.textContent).toContain("CAN'T REACH GOOGLE PLAY");
    expect(screen.getByText("TRY AGAIN")).toBeTruthy();
  });

  it("a hanging catalog spins only where a card could appear", async () => {
    const sale = await mountPaywall({ used: 5, catalog: "hangs" });
    const saleSpinners = sale.ui.container.querySelectorAll('[role="progressbar"]').length;
    cleanup();
    const none = await mountPaywall({ used: 2, reason: "server-ask-limit", serverLimits: true, catalog: "hangs" });
    expect(none.ui.container.querySelectorAll('[role="progressbar"]').length).toBe(0);
    expect(saleSpinners).toBeGreaterThan(0);
  });
});
