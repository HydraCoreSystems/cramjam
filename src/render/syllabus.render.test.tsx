// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const holder = vi.hoisted(() => ({ app: undefined as unknown, signInDone: undefined as undefined | (() => void) }));
vi.mock("react-native", async () => ({ ...(await import("react-native-web")), Alert: { alert: () => {} }, Linking: { openURL: async () => {} } }));
vi.mock("react-native-safe-area-context", () => ({ SafeAreaView: ({ children }: { children: unknown }) => children, useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
vi.mock("expo-router", () => ({ router: { replace: () => {}, push: () => {}, back: () => {} }, useRouter: () => ({ replace: () => {}, push: () => {}, back: () => {} }), useLocalSearchParams: () => ({}) }));
vi.mock("expo-crypto", () => ({ randomUUID: () => "11111111-1111-4111-8111-111111111111" }));
vi.mock("../services/intake", () => ({ fromFile: vi.fn(), fromPhoto: vi.fn() }));
vi.mock("../components/SignIn", () => ({ SignIn: (p: { onDone: () => void }) => { holder.signInDone = p.onDone; return <div>SIGN IN CARD</div>; } }));
vi.mock("../state/AppProvider", () => ({ useApp: () => holder.app }));

import { harness } from "../core/testkit";
afterEach(cleanup);

const A = "Syllabus. Midterm exam on 2027-03-05, worth 30% of the grade. Final exam worth 40%.";
const item = { kind: "exam", label: "Midterm", date: "2027-03-05", weight: 30, detail: "" };

describe("rendered syllabus screen: retry after sign in", () => {
  it("warnings are judged against the text that was read, not whatever the box holds after the sign in retry", async () => {
    const h = harness({ signedIn: false, api: { syllabus: async () => ({ items: [item] }) } });
    await h.store.init();
    holder.app = { store: h.store, state: h.store.getState(), now: new Date(2026, 10, 8).getTime() };
    const { default: Course } = await import("../app/course");
    render(<Course />);
    const box = screen.getByPlaceholderText("Paste the syllabus text here") as HTMLTextAreaElement;
    fireEvent.change(box, { target: { value: A } });
    fireEvent.click(screen.getByText("READ MY SYLLABUS"));
    await waitFor(() => expect(screen.getByText("SIGN IN CARD")).toBeTruthy());
    // The box changes while the sign in card is up. The job that retries is still the text that was tapped.
    fireEvent.change(box, { target: { value: "Something else entirely that mentions no dates or weights at all." } });
    h.auth.user = "apple-user-1";
    holder.signInDone?.();
    await waitFor(() => expect(screen.getByText("SAVE THIS COURSE")).toBeTruthy());
    // The Midterm date and weight are in text A, so there is no "could not find" warning for them.
    expect(screen.queryByText(/could not find the date for Midterm/)).toBeNull();
    expect(screen.queryByText(/could not find the 30 percent weight for Midterm/)).toBeNull();
  });

  it("control: text that does not contain the date or weight does raise the could not find warnings", async () => {
    const h = harness({ api: { syllabus: async () => ({ items: [item] }) } });
    await h.store.init();
    holder.app = { store: h.store, state: h.store.getState(), now: new Date(2026, 10, 8).getTime() };
    const { default: Course } = await import("../app/course");
    render(<Course />);
    fireEvent.change(screen.getByPlaceholderText("Paste the syllabus text here"), { target: { value: "A syllabus with no dates and no weights anywhere in the text at all." } });
    fireEvent.click(screen.getByText("READ MY SYLLABUS"));
    await waitFor(() => expect(screen.getByText(/could not find the date for Midterm/)).toBeTruthy());
    expect(screen.getByText(/could not find the 30 percent weight for Midterm/)).toBeTruthy();
  });
});
