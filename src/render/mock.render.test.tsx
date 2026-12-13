// @vitest-environment jsdom
// The mock setup offers a length for a short bank. Several lengths cap to the same number, so the
// screen must show each capped length once: a 16 question bank used to draw two "16 QUESTIONS" chips.
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const holder = vi.hoisted(() => ({ app: undefined as unknown }));

vi.mock("react-native", async () => ({
  ...(await import("react-native-web")),
  Alert: { alert: () => {} },
}));
vi.mock("react-native-safe-area-context", () => ({ SafeAreaView: ({ children }: { children: unknown }) => children, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
vi.mock("expo-router", () => ({ router: { replace: () => {}, push: () => {}, back: () => {} }, useRouter: () => ({ replace: () => {}, push: () => {}, back: () => {} }), useLocalSearchParams: () => ({}) }));
vi.mock("../components/Paywall", () => ({ openPaywall: () => {} }));
vi.mock("../components/QuestionInput", () => ({ QuestionInput: () => null, hasResponse: () => true }));
vi.mock("../components/ResultCard", () => ({ ResultCard: () => null }));
vi.mock("../components/SourceBox", () => ({ SourceBox: () => null }));
vi.mock("../services/share", () => ({ shareView: async () => {} }));
vi.mock("../state/AppProvider", () => ({ useApp: () => holder.app }));

import { harness } from "../core/testkit";
afterEach(cleanup);

/** The real store and the real mock screen, with a bank of the given size and no exam running. */
async function mountMock(questionCount: number) {
  const h = harness();
  await h.store.init();
  const s = h.store.getState();
  const questions = Array.from({ length: questionCount }, (_, i) => ({
    id: `b1:q${i}`,
    topic: "Cells",
    prompt: `Question ${i}`,
    answer: "A",
    kind: "short" as const,
  }));
  s.builds = {
    b1: {
      id: "b1", hash: "h", courseId: null, courseName: "", title: "Set", createdAt: h.clock.now,
      origin: "generated", fingerprint: "f", summary: "", questions, cards: [], facts: [], likely: [],
    },
  };
  holder.app = { store: h.store, state: s, now: h.clock.now };
  const { default: Mock } = await import("../app/mock");
  return render(<Mock />);
}

describe("rendered mock setup: length chips", () => {
  it("a 16 question bank shows 10 and 16 once each, not two 16 chips", async () => {
    await mountMock(16);
    expect(screen.getByText("10 QUESTIONS")).toBeTruthy();
    expect(screen.getAllByText("16 QUESTIONS")).toHaveLength(1);
    expect(screen.queryByText("20 QUESTIONS")).toBeNull();
    expect(screen.queryByText("30 QUESTIONS")).toBeNull();
  });

  it("a 30 question bank still shows all three lengths once each", async () => {
    await mountMock(30);
    for (const n of [10, 20, 30]) expect(screen.getAllByText(`${n} QUESTIONS`)).toHaveLength(1);
  });
});
