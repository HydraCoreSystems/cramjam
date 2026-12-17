// @vitest-environment jsdom
// Render proof for the FinaleIt rename: wordmark, Welcome kicker, fresh Home, paywall, and Settings.
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const holder = vi.hoisted(() => ({ app: undefined as unknown, os: "android" as "android" | "ios" }));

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
vi.mock("expo-constants", () => ({ default: { expoConfig: { version: "1.0.0" } } }));
vi.mock("../services/googleAuth", () => ({ googleSupported: () => true }));
vi.mock("../components/SignIn", () => ({ SignIn: () => <div>SIGN IN CONTROL</div>, signInProvider: () => "Google" }));
vi.mock("../components/Paywall", () => ({ openPaywall: () => {} }));
vi.mock("../services/intake", () => ({ pickDeckText: async () => ({ ok: false, cancelled: true }) }));
vi.mock("../services/iap", () => ({ iapAvailable: () => true, storeName: () => "Google Play", accountName: () => "Google account", loadCatalog: async () => [], buy: async () => undefined, restore: async () => [] }));
vi.mock("../services/account", () => ({ accountProvider: () => "google" }));
vi.mock("../services/share", () => ({ shareBackupFile: async () => true }));
vi.mock("../services/telemetry", () => ({ track: () => {} }));
vi.mock("../state/AppProvider", () => ({ useApp: () => holder.app, useStore: () => (holder.app as { store: unknown }).store }));

import { Wordmark } from "../components/Wordmark";
import { harness } from "../core/testkit";

afterEach(cleanup);

describe("rendered FinaleIt name surfaces", () => {
  it("renders the one-word wordmark with Final and It in the base color, e in blue, and the FinaleIt label", () => {
    const { container } = render(<Wordmark size={20} />);
    const mark = screen.getByLabelText("FinaleIt");
    expect(mark.textContent).toBe("FinaleIt");
    const colorOf = (el: Element) => (el as HTMLElement).style.color || getComputedStyle(el).color;
    expect(colorOf(mark)).toMatch(/rgb\(255,\s*249,\s*232\)|#FFF9E8/i);
    const e = Array.from(mark.querySelectorAll("*")).find(x => x.textContent === "e" && x.children.length === 0);
    expect(e).toBeTruthy();
    expect(colorOf(e!)).toMatch(/rgb\(77,\s*163,\s*255\)|#4DA3FF/i);
    expect(container.textContent).toBe("FinaleIt");
  });

  it("renders HOW FINALEIT WORKS and the renamed tour pointers", async () => {
    holder.app = { store: { setSettings: async () => {} }, state: {}, now: Date.now() };
    const { default: Welcome } = await import("../app/welcome");
    render(<Welcome />);
    expect(screen.getByText("HOW FINALEIT WORKS, 1 OF 5")).toBeTruthy();
    expect(screen.getByText(/^FinaleIt reads your class syllabus/)).toBeTruthy();
    fireEvent.click(screen.getByText("NEXT"));
    expect(screen.getByText("HOW FINALEIT WORKS, 2 OF 5")).toBeTruthy();
    fireEvent.click(screen.getByText("NEXT"));
    expect(screen.getByText("HOW FINALEIT WORKS, 3 OF 5")).toBeTruthy();
    expect(screen.getByText(/^FinaleIt shows you everything it found/)).toBeTruthy();
    fireEvent.click(screen.getByText("NEXT"));
    fireEvent.click(screen.getByText("NEXT"));
    expect(screen.getByText("HOW FINALEIT WORKS, 5 OF 5")).toBeTruthy();
    expect(screen.getByText(/tap the gear, then HOW FINALEIT WORKS/)).toBeTruthy();
  });

  it("renders FinaleIt on the fresh Home wordmark, syllabus card, and deck card", async () => {
    const h = harness();
    await h.store.init();
    const state = h.store.getState();
    state.settings = { ...state.settings, tourSeen: true };
    holder.app = { store: h.store, state, now: h.clock.now };
    const { default: Home } = await import("../app/index");
    const ui = render(<Home />);
    expect(screen.getByLabelText("FinaleIt").textContent).toBe("FinaleIt");
    expect(screen.getByText("LET'S START")).toBeTruthy();
    expect(screen.getByText(/FinaleIt finds the exam dates/)).toBeTruthy();
    expect(screen.getByText(/Open a FinaleIt deck file/)).toBeTruthy();
    expect(ui.container.textContent).not.toMatch(/\bFinale\b(?!It)/);
    expect(ui.container.textContent).not.toMatch(/CramJam/i);
  });

  it("renders FINALEIT PRO and FinaleIt Pro on the paywall", async () => {
    const h = harness();
    await h.store.init();
    holder.app = { store: h.store, state: h.store.getState(), now: h.clock.now };
    const { default: Paywall } = await import("../app/paywall");
    await act(async () => { render(<Paywall />); await Promise.resolve(); });
    expect(screen.getByText("FINALEIT PRO")).toBeTruthy();
    expect(screen.getByText("FinaleIt Pro")).toBeTruthy();
    expect(screen.queryByText("Finale Pro")).toBeNull();
  });

  it("renders HOW FINALEIT WORKS and the FinaleIt version line in Settings", async () => {
    const h = harness();
    await h.store.init();
    holder.app = { store: h.store, state: h.store.getState(), now: h.clock.now };
    const { default: Settings } = await import("../app/settings");
    render(<Settings />);
    expect(screen.getByText("HOW FINALEIT WORKS")).toBeTruthy();
    expect(screen.getByText("FinaleIt 1.0.0")).toBeTruthy();
  });
});
