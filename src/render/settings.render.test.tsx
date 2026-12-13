// @vitest-environment jsdom
// Settings is the other way in to the build paywall. A signed out phone must get the sign in control, not a
// SEE PRO entry that leads to a claim about an allowance it cannot know.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const holder = vi.hoisted(() => ({ app: undefined as unknown }));
const nav = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock("react-native", async () => ({ ...(await import("react-native-web")), Alert: { alert: () => {} }, Linking: { openURL: async () => {} } }));
vi.mock("react-native-safe-area-context", () => ({ SafeAreaView: ({ children }: { children: unknown }) => children, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
vi.mock("expo-router", () => ({ router: { replace: () => {}, push: nav.push, back: () => {} }, useRouter: () => ({ replace: () => {}, push: nav.push, back: () => {} }), useLocalSearchParams: () => ({}) }));
vi.mock("expo-constants", () => ({ default: { expoConfig: { version: "1.0.0" } } }));
vi.mock("../services/iap", () => ({ iapAvailable: () => true, restore: async () => [], storeName: () => "Google Play" }));
vi.mock("../services/account", () => ({ accountProvider: () => "google" }));
vi.mock("../services/intake", () => ({ pickDeckText: async () => ({ ok: false, cancelled: true }) }));
vi.mock("../services/share", () => ({ shareBackupFile: async () => true }));
vi.mock("../components/SignIn", () => ({ SignIn: () => <div>SIGN IN CONTROL</div> }));
vi.mock("../state/AppProvider", () => ({ useApp: () => holder.app }));

import { harness } from "../core/testkit";

afterEach(() => { cleanup(); nav.push.mockReset(); });

const FUTURE = 30 * 24 * 60 * 60 * 1000;

async function mountSettings(opts: { signedIn?: boolean; pro?: boolean; used?: number } = {}) {
  const { signedIn = true, pro = false, used = 0 } = opts;
  const h = harness({ signedIn });
  await h.store.init();
  const s = h.store.getState();
  s.counter = { month: "2026-11", builds: used, courses: 0, mocks: 0 };
  if (pro) s.entitlement = { until: h.clock.now + FUTURE, boosts: 0 };
  holder.app = { store: h.store, state: h.store.getState(), now: h.clock.now };
  const { default: Settings } = await import("../app/settings");
  return render(<Settings />);
}

describe("rendered settings: the plan entry", () => {
  it("signed out and spent, it offers the sign in control and no SEE PRO entry", async () => {
    await mountSettings({ signedIn: false, used: 5 });
    expect(screen.queryByText("SEE PRO")).toBeNull();
    expect(screen.getByText("SIGN IN CONTROL")).toBeTruthy();
    expect(screen.queryByText(/used this month's free Study Builds/)).toBeNull();
    expect(nav.push).not.toHaveBeenCalled();
  });

  it("signed in with the allowance spent, SEE PRO opens the build paywall", async () => {
    await mountSettings({ used: 5 });
    fireEvent.click(screen.getByText("SEE PRO"));
    expect(nav.push).toHaveBeenCalledWith({ pathname: "/paywall", params: { reason: "build" } });
  });

  it("a Pro student has no SEE PRO entry", async () => {
    await mountSettings({ pro: true });
    expect(screen.queryByText("SEE PRO")).toBeNull();
  });
});
