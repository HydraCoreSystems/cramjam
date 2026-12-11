// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const intake = vi.hoisted(() => ({ fromFile: vi.fn(), fromPhoto: vi.fn() }));
const holder = vi.hoisted(() => ({ app: undefined as unknown }));

vi.mock("react-native", async () => {
  const web = await import("react-native-web");
  return { ...web, Alert: { alert: () => {} }, Linking: { openURL: async () => {} } };
});
vi.mock("react-native-safe-area-context", () => ({ SafeAreaView: ({ children }: { children: unknown }) => children, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
vi.mock("expo-router", () => ({ router: { replace: () => {}, push: () => {}, back: () => {} }, useRouter: () => ({ replace: () => {}, push: () => {}, back: () => {} }), useLocalSearchParams: () => ({}) }));
vi.mock("expo-crypto", () => ({ randomUUID: () => "11111111-1111-4111-8111-111111111111" }));
vi.mock("../services/intake", () => intake);
vi.mock("../components/SignIn", () => ({ SignIn: () => <div>SIGN IN CARD</div> }));
vi.mock("../state/AppProvider", () => ({ useApp: () => holder.app }));

import { harness } from "../core/testkit";

afterEach(() => { cleanup(); intake.fromFile.mockReset(); });

async function mountCourse(signedIn: boolean) {
  const h = harness({ signedIn });
  await h.store.init();
  holder.app = { store: h.store, state: h.store.getState(), now: Date.now() };
  const { default: Course } = await import("../app/course");
  return { h, ui: render(<Course />) };
}

describe("rendered course screen: cold door", () => {
  it("signed out, the PDF button shows the sign in card BEFORE the picker opens", async () => {
    await mountCourse(false);
    fireEvent.click(screen.getByText("PDF OR POWERPOINT (NEEDS SIGN IN)"));
    await waitFor(() => expect(screen.getByText("SIGN IN CARD")).toBeTruthy());
    expect(intake.fromFile).not.toHaveBeenCalled();
  });

  it("signed in, the PDF button opens the picker and no sign in card shows", async () => {
    intake.fromFile.mockResolvedValue({ ok: false, cancelled: true, message: "" });
    await mountCourse(true);
    fireEvent.click(screen.getByText("PDF OR POWERPOINT (NEEDS SIGN IN)"));
    await waitFor(() => expect(intake.fromFile).toHaveBeenCalledWith("remote"));
    expect(screen.queryByText("SIGN IN CARD")).toBeNull();
  });

  it("the local file button never asks for an account", async () => {
    intake.fromFile.mockResolvedValue({ ok: false, cancelled: true, message: "" });
    await mountCourse(false);
    fireEvent.click(screen.getByText("TEXT FILE, WORD FILE OR SCREENSHOT"));
    await waitFor(() => expect(intake.fromFile).toHaveBeenCalledWith("local"));
    expect(screen.queryByText("SIGN IN CARD")).toBeNull();
  });
});
