// @vitest-environment jsdom
// The cold door on the home screen: the free allowance line must not open the paywall while a free build is
// still available, and a signed out phone must get the sign in control, never a paywall claim.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const holder = vi.hoisted(() => ({ app: undefined as unknown, os: "android" as "android" | "ios" }));
const paywall = vi.hoisted(() => ({ open: vi.fn() }));

vi.mock("react-native", async () => {
  const web = await import("react-native-web");
  return {
    ...web,
    Platform: { ...web.Platform, get OS() { return holder.os; }, select: (o: Record<string, unknown>) => o[holder.os] ?? o.default },
    Alert: { alert: () => {} }, Linking: { openURL: async () => {} },
  };
});
vi.mock("react-native-safe-area-context", () => ({ SafeAreaView: ({ children }: { children: unknown }) => children, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
vi.mock("expo-router", () => ({ router: { replace: () => {}, push: () => {}, back: () => {} }, useRouter: () => ({ replace: () => {}, push: () => {}, back: () => {} }), useLocalSearchParams: () => ({}) }));
vi.mock("../services/intake", () => ({ pickDeckText: async () => ({ ok: false, cancelled: true }) }));
vi.mock("../services/googleAuth", () => ({ googleSupported: () => true }));
vi.mock("expo-apple-authentication", () => ({ AppleAuthenticationButton: () => null, AppleAuthenticationButtonType: { SIGN_IN: 0 }, AppleAuthenticationButtonStyle: { WHITE: 0 } }));
vi.mock("../components/Paywall", () => ({ openPaywall: paywall.open }));
vi.mock("../state/AppProvider", () => ({ useApp: () => holder.app, useStore: () => (holder.app as { store: unknown }).store }));

import { harness, material } from "../core/testkit";

afterEach(() => { cleanup(); paywall.open.mockReset(); });

/** A real study set, so the home screen shows the normal layout, with the device counter set by the test. */
async function mountHome(opts: { used: number; signedIn?: boolean; month?: string; os?: "android" | "ios" }) {
  const { used, signedIn = true, month = "2026-11", os = "android" } = opts;
  holder.os = os;
  const h = harness();
  await h.store.init();
  await h.store.runBuild({ text: material("home door"), courseId: null });
  if (!signedIn) await h.store.signOut();
  h.store.getState().counter = { month, builds: used, courses: 0, mocks: 0 };
  holder.app = { store: h.store, state: h.store.getState(), now: h.clock.now };
  const { default: Home } = await import("../app/index");
  return render(<Home />);
}

describe("rendered home screen: the free allowance line", () => {
  it("signed in with a free build left, it is plain text and a tap opens no paywall", async () => {
    await mountHome({ used: 1 });
    const line = screen.getByText("4 OF 5 FREE STUDY BUILDS LEFT THIS MONTH");
    fireEvent.click(line);
    expect(paywall.open).not.toHaveBeenCalled();
  });

  it("signed in with the allowance spent, a tap opens the paywall for a build", async () => {
    await mountHome({ used: 5 });
    fireEvent.click(screen.getByText("0 OF 5 FREE STUDY BUILDS LEFT THIS MONTH"));
    expect(paywall.open).toHaveBeenCalledWith("build");
  });

  it("signed out and spent, a tap opens no paywall and the sign in control is offered instead", async () => {
    await mountHome({ used: 5, signedIn: false });
    expect(screen.queryByText(/used this month's free Study Builds/)).toBeNull();
    fireEvent.click(screen.getByText("0 OF 5 FREE STUDY BUILDS LEFT THIS MONTH"));
    expect(paywall.open).not.toHaveBeenCalled();
    expect(screen.getByText("SIGN IN WITH GOOGLE")).toBeTruthy();
    expect(screen.getByText(/Sign in with Google first/)).toBeTruthy();
  });

  it("signed out and spent on iPhone, the words name Apple only", async () => {
    const ui = await mountHome({ used: 5, signedIn: false, os: "ios" });
    expect(screen.getByText(/Sign in with Apple first/)).toBeTruthy();
    expect(ui.container.textContent).not.toContain("Google");
  });

  it("signed out with builds left, it is plain text, no paywall and no sign in prompt", async () => {
    await mountHome({ used: 2, signedIn: false });
    fireEvent.click(screen.getByText("3 OF 5 FREE STUDY BUILDS LEFT THIS MONTH"));
    expect(paywall.open).not.toHaveBeenCalled();
    expect(screen.queryByText("SIGN IN WITH GOOGLE")).toBeNull();
  });

  it("a counter from last month refills, so the line shows the full allowance and opens no paywall", async () => {
    await mountHome({ used: 5, month: "2026-10" });
    fireEvent.click(screen.getByText("5 OF 5 FREE STUDY BUILDS LEFT THIS MONTH"));
    expect(paywall.open).not.toHaveBeenCalled();
  });
});
