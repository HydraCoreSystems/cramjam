// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const holder = vi.hoisted(() => ({ app: undefined as unknown, os: "android" }));
vi.mock("react-native", async () => {
  const web = await import("react-native-web");
  return { ...web, Platform: { ...web.Platform, get OS() { return holder.os; }, select: (o: Record<string, unknown>) => o[holder.os] ?? o.default }, Alert: { alert: () => {} }, Linking: { openURL: async () => {} } };
});
vi.mock("react-native-safe-area-context", () => ({ SafeAreaView: ({ children }: { children: unknown }) => children, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
vi.mock("expo-router", () => ({ router: { replace: () => {}, push: () => {}, back: () => {} }, useRouter: () => ({ replace: () => {}, push: () => {}, back: () => {} }), useLocalSearchParams: () => ({}) }));
vi.mock("expo-constants", () => ({ default: { expoConfig: { version: "1.0.0" } } }));
vi.mock("../services/iap", () => ({ iapAvailable: () => true, restore: async () => ({}), storeName: () => "store", priceFor: () => null, loadProducts: async () => [], buy: async () => ({}), onPurchase: () => () => {} }));
vi.mock("../services/account", () => ({ accountProvider: () => "google" }));
vi.mock("../services/intake", () => ({ pickDeckText: async () => ({}) }));
vi.mock("../services/share", () => ({ shareBackupFile: async () => true }));
vi.mock("../components/SignIn", () => ({ SignIn: () => null }));
vi.mock("../state/AppProvider", () => ({ useApp: () => holder.app }));

import { harness } from "../core/testkit";
afterEach(cleanup);

async function mount(screen: "settings" | "paywall", os: string) {
  holder.os = os;
  const h = harness();
  await h.store.init();
  holder.app = { store: h.store, state: h.store.getState(), now: Date.now(), products: [] };
  const mod = await import(screen === "settings" ? "../app/settings" : "../app/paywall");
  const Screen = mod.default as unknown as () => import("react").ReactElement;
  return render(<Screen />);
}

describe("rendered terms button by platform", () => {
  it("Settings on Android has no TERMS button and never links the Apple page", async () => {
    const ui = await mount("settings", "android");
    expect(ui.queryByText("TERMS")).toBeNull();
    expect(ui.container.innerHTML).not.toMatch(/apple\.com/);
  });
  it("Settings on iOS has the TERMS button", async () => {
    const ui = await mount("settings", "ios");
    expect(ui.queryByText("TERMS")).not.toBeNull();
  });
  it("Paywall on Android has no TERMS OF USE button", async () => {
    const ui = await mount("paywall", "android");
    expect(ui.queryByText("TERMS OF USE")).toBeNull();
  });
  it("Paywall on iOS has the TERMS OF USE button", async () => {
    const ui = await mount("paywall", "ios");
    expect(ui.queryByText("TERMS OF USE")).not.toBeNull();
  });
});
