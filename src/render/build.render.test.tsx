// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const holder = vi.hoisted(() => ({ app: undefined as unknown }));
vi.mock("react-native", async () => ({ ...(await import("react-native-web")), Alert: { alert: () => {} }, Linking: { openURL: async () => {} } }));
vi.mock("react-native-safe-area-context", () => ({ SafeAreaView: ({ children }: { children: unknown }) => children, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
vi.mock("expo-router", () => ({ router: { replace: () => {}, push: () => {}, back: () => {} }, useRouter: () => ({ replace: () => {}, push: () => {}, back: () => {} }), useLocalSearchParams: () => ({}) }));
vi.mock("../services/intake", () => ({ fromFile: vi.fn(), fromPhoto: vi.fn(), fromAudioFile: vi.fn(), transcribeFile: vi.fn() }));
vi.mock("../components/SignIn", () => ({ SignIn: () => null }));
vi.mock("../components/Paywall", () => ({ openPaywall: () => {} }));
vi.mock("../components/LectureRecorder", () => ({ LectureRecorder: () => <div>RECORDER SHOWN</div> }));
vi.mock("../state/AppProvider", () => ({ useApp: () => holder.app }));

import { harness } from "../core/testkit";
afterEach(cleanup);

async function mountBuild(opts: { pro: boolean; freeAudio: boolean | null }) {
  const h = harness();
  await h.store.init();
  const state = { ...h.store.getState(), freeAudio: opts.freeAudio };
  holder.app = { store: Object.assign(Object.create(h.store), { isPro: () => opts.pro }), state, now: Date.now() };
  const { default: Build } = await import("../app/build");
  return render(<Build />);
}

describe("rendered build screen: audio", () => {
  it("free account, server silent: the recorder is closed and the honest note shows", async () => {
    await mountBuild({ pro: false, freeAudio: null });
    expect(screen.queryByText("RECORDER SHOWN")).toBeNull();
    expect(screen.getByText(/Lecture transcription is part of FinaleIt Pro/)).toBeTruthy();
  });
  it("free account, server says free audio is open: the recorder shows and its copy says attempts to delete", async () => {
    await mountBuild({ pro: false, freeAudio: true });
    expect(screen.getByText("RECORDER SHOWN")).toBeTruthy();
    expect(screen.getByText(/FinaleIt attempts to delete it after processing/)).toBeTruthy();
    expect(screen.queryByText(/removed when that job is processed/)).toBeNull();
  });
  it("Pro account: the recorder shows whatever the server says about free audio", async () => {
    await mountBuild({ pro: true, freeAudio: false });
    expect(screen.getByText("RECORDER SHOWN")).toBeTruthy();
  });
});
