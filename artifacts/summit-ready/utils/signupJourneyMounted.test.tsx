/** Mounted real post-signup presentation with isolated account/store/router.
 * Not an authentication bypass, live account, or native acceptance evidence. */
import React, { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const f = vi.hoisted(() => ({
  owner: "synthetic-A" as string | null, loaded: true, peaks: [] as any[],
  replace: vi.fn(), setShellMode: vi.fn(async () => {}), events: [] as string[],
  values: new Map<string, string>(),
}));
vi.mock("@clerk/expo", () => ({ useAuth: () => ({ userId: f.owner, isLoaded: f.loaded, isSignedIn: !!f.owner }) }));
vi.mock("react-native", () => ({
  View: "View", Text: "Text", ScrollView: "ScrollView", Platform: { OS: "android" },
}));
vi.mock("expo-router", () => ({ router: { replace: f.replace } }));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 24, bottom: 20 }) }));
vi.mock("lucide-react-native", () => ({ Mountain: () => null }));
vi.mock("@/constants/tokens", () => ({ BASECAMP: { accent: "green" }, SP: { lg: 20, sm: 8 }, TYPE: { title: {}, body: {}, heading: {} } }));
vi.mock("@/components/legacy/LegacyParts", () => ({
  Header: "Header", LButton: "LButton", SkeletonBlock: "SkeletonBlock",
  useLegacyTheme: () => ({ bg: "navy", text: "white", textMuted: "gray", panel: "navy" }),
}));
vi.mock("@/hooks/useMountainLegacy", () => ({ useMountainLegacy: () => ({ ready: true, stats: { peaks: f.peaks } }) }));
vi.mock("@/context/AppContext", () => ({ useApp: () => ({ setShellMode: f.setShellMode }) }));
vi.mock("@/lib/analytics", () => ({
  useScreenView: vi.fn(), useUsageVisit: vi.fn(),
  prepareUsageAction: (name: string) => async () => { f.events.push(name); },
}));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: {
  getItem: async (key: string) => f.values.get(key) ?? null,
  setItem: async (key: string, value: string) => { f.values.set(key, value); },
  removeItem: async (key: string) => { f.values.delete(key); },
} }));
vi.mock("@/utils/onboardingContinuation", () => import("./onboardingContinuation"));
import WelcomeMountains from "../app/welcome-mountains";
import { ONBOARDING_PENDING_INTENT_KEY } from "./onboardingContinuation";
let tree: ReactTestRenderer | null = null;
const text = () => JSON.stringify(tree!.toJSON());
const button = (label: string) => tree!.root.findAllByType("LButton").find(n => n.props.label === label)!;
beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  f.owner = "synthetic-A"; f.loaded = true; f.peaks = []; f.values.clear(); f.events = [];
  vi.clearAllMocks();
});
afterEach(async () => { if (tree) await act(async () => tree!.unmount()); tree = null; });
async function mount() { await act(async () => { tree = create(<WelcomeMountains />); }); }
describe("optional actual welcome/past-climbs journey", () => {
  it("has a free beginner route and no invented collection, rank or purchase", async () => {
    await mount();
    expect(text()).toContain("Which mountains have you climbed?");
    expect(text()).toContain("Skip for now");
    expect(text()).not.toContain("unique summits in your collection");
    expect(text()).not.toContain("Purchase");
    await act(async () => button("I'm new to mountains · explore first").props.onPress());
    expect(f.replace).toHaveBeenLastCalledWith("/(tabs)/explore");
    expect(f.events).toEqual(["history_skipped"]);
  });
  it("opens the existing multi-select catalogue, not a new history store", async () => {
    await mount();
    await act(async () => button("Add my past summits").props.onPress());
    expect(f.replace).toHaveBeenCalledWith({ pathname: "/mountain-legacy", params: { action: "quick", welcome: "1" } });
  });
  it("skip returns to the actual chosen purpose without pricing", async () => {
    f.values.set(ONBOARDING_PENDING_INTENT_KEY, JSON.stringify({ intentId: "expedition", expiresAt: Date.now() + 60000 }));
    await mount();
    await act(async () => button("Skip for now").props.onPress());
    expect(f.setShellMode).toHaveBeenCalledWith("expedition");
    expect(f.replace).toHaveBeenLastCalledWith("/(expedition)/mountains");
    expect(f.values.has(ONBOARDING_PENDING_INTENT_KEY)).toBe(false);
  });
  it("shows only supplied private history with a non-GPS basis label", async () => {
    f.peaks = [{ id: "synthetic-peak" }];
    await mount();
    expect(text()).toContain("1");
    expect(text()).toContain("unique summits in your collection");
    expect(text()).toContain("not a verified GPS rank");
  });
  it("account switch removes the previous owner's collection immediately", async () => {
    f.peaks = [{ id: "synthetic-peak" }]; await mount();
    f.owner = null; f.peaks = [];
    await act(async () => tree!.update(<WelcomeMountains />));
    expect(text()).not.toContain("unique summits in your collection");
    expect(text()).not.toContain("Add my past summits");
    expect(text()).toContain("Sign in to keep your collection private");
  });
  it("never exposes old history while authentication is unresolved", async () => {
    f.loaded = false; f.peaks = [{ id: "synthetic-peak" }]; await mount();
    expect(text()).not.toContain("unique summits in your collection");
    expect(text()).not.toContain("Add my past summits");
  });
  it("same-frame skip taps consume the selected destination and record the action only once", async () => {
    await mount();
    const skip = button("Skip for now").props.onPress;
    await act(async () => { skip(); skip(); await Promise.resolve(); });
    expect(f.setShellMode).toHaveBeenCalledTimes(1);
    expect(f.replace).toHaveBeenCalledTimes(1);
    expect(f.events).toEqual(["history_skipped"]);
  });
  it("account change during continuation never navigates or completes the old owner's measurement", async () => {
    let release!: () => void;
    f.setShellMode.mockImplementationOnce(() => new Promise<void>(resolve => { release = resolve; }));
    await mount();
    let pending!: Promise<void>;
    await act(async () => { pending = button("Skip for now").props.onPress(); });
    f.owner = "synthetic-B";
    await act(async () => tree!.update(<WelcomeMountains />));
    await act(async () => { release(); await pending; });
    expect(f.replace).not.toHaveBeenCalled();
    expect(f.events).toEqual([]);
  });
});
