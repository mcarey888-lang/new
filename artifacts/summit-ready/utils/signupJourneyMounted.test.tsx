/** Mounted real post-signup Quick Add presentation with isolated account/store/router.
 * Not an authentication bypass, live account, or native acceptance evidence. */
import React, { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const f = vi.hoisted(() => ({
  owner: "synthetic-A" as string | null, loaded: true, peaks: [] as any[],
  replace: vi.fn(), setShellMode: vi.fn(async () => {}), saveMany: vi.fn(async () => {}),
  events: [] as string[], values: new Map<string, string>(),
}));
vi.mock("@clerk/expo", () => ({ useAuth: () => ({ userId: f.owner, isLoaded: f.loaded, isSignedIn: !!f.owner }) }));
vi.mock("react-native", () => ({
  View: "View", Text: "Text", ScrollView: "ScrollView", Platform: { OS: "android" },
  StyleSheet: { create: (x: any) => x },
}));
vi.mock("expo-router", () => ({ router: { replace: f.replace } }));
vi.mock("expo-crypto", () => ({ randomUUID: () => "11111111-1111-4111-8111-111111111111" }));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 24, bottom: 20 }) }));
vi.mock("@/constants/tokens", () => ({
  BASECAMP: { accent: "#24EFA4" }, SP: { lg: 20, md: 12, sm: 8 },
  TYPE: { title: {}, body: {}, bodyBold: {}, heading: {}, caption: {} },
}));
vi.mock("@/components/legacy/LegacyParts", () => ({
  Header: "Header", LButton: "LButton", SkeletonBlock: "SkeletonBlock",
  useLegacyTheme: () => ({ bg: "navy", text: "white", textMuted: "gray", panel: "navy" }),
}));
vi.mock("@/components/legacy/SummitSearch", () => ({ SummitSearch: "SummitSearch" }));
vi.mock("@/hooks/useMountainLegacy", () => ({
  useMountainLegacy: () => ({ ready: true, stats: { peaks: f.peaks }, saveMany: f.saveMany }),
}));
vi.mock("@/context/AppContext", () => ({ useApp: () => ({ setShellMode: f.setShellMode }) }));
vi.mock("@/lib/analytics", () => ({
  useScreenView: vi.fn(), useUsageVisit: vi.fn(),
  prepareUsageAction: (name: string) => async () => { f.events.push(name); },
}));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (key: string) => f.values.get(key) ?? null,
    setItem: async (key: string, value: string) => { f.values.set(key, value); },
    removeItem: async (key: string) => { f.values.delete(key); },
  },
}));
vi.mock("@/utils/onboardingContinuation", () => import("./onboardingContinuation"));
vi.mock("@/utils/legacyMountainIntegration", () => import("./legacyMountainIntegration"));
import WelcomeMountains from "../app/welcome-mountains";
import { ONBOARDING_PENDING_INTENT_KEY } from "./onboardingContinuation";

const BEN_NEVIS = {
  id: "11111111-1111-4111-8111-111111111112",
  name: "Ben Nevis",
  elevationM: 1345,
  country: "Scotland",
  region: "Lochaber",
  latitude: 56.7969,
  longitude: -5.0036,
  classificationCodes: ["MUNRO"],
};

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

describe("optional post-signup Quick Add Mountain Legacy journey", () => {
  it("opens directly into Quick Add with starter suggestions and no forced entry or purchase", async () => {
    await mount();
    expect(text()).toContain("Which mountains have you climbed?");
    expect(text()).toContain("Start building your Mountain Legacy.");
    expect(text()).toContain("Skip for now");
    expect(text()).toContain("You can add more anytime.");
    expect(text()).not.toContain("Purchase");
    const search = tree!.root.findByType("SummitSearch");
    expect(search.props.showStarterSuggestions).toBe(true);
  });

  it("saves selected summits without inventing elevation or duplicates and routes to chosen intent", async () => {
    f.values.set(ONBOARDING_PENDING_INTENT_KEY, JSON.stringify({ intentId: "explore", expiresAt: Date.now() + 60000 }));
    await mount();
    await act(async () => { tree!.root.findByType("SummitSearch").props.onToggle(BEN_NEVIS); });
    const saveBtn = button("Add 1 summit & continue");
    expect(saveBtn).toBeDefined();
    await act(async () => { await saveBtn.props.onPress(); });
    expect(f.saveMany).toHaveBeenCalledTimes(1);
    const saved = (f.saveMany.mock.calls[0] as any)[0];
    expect(saved[0].peaks[0].name).toBe("Ben Nevis");
    expect(saved[0].date).toEqual({ precision: "unknown" });
    expect(saved[0].gain).toEqual({ source: "unknown" });
    expect(f.replace).toHaveBeenLastCalledWith("/(tabs)/explore");
    expect(f.events).toEqual(["history_completed"]);
  });

  it("skips duplicate saves for summits already in the user's legacy", async () => {
    f.peaks = [BEN_NEVIS];
    await mount();
    await act(async () => { tree!.root.findByType("SummitSearch").props.onToggle(BEN_NEVIS); });
    await act(async () => { await button("Add 1 summit & continue").props.onPress(); });
    expect(f.saveMany).not.toHaveBeenCalled();
    expect(f.replace).toHaveBeenCalledTimes(1);
  });

  it("skip returns to the actual chosen purpose without pricing", async () => {
    f.values.set(ONBOARDING_PENDING_INTENT_KEY, JSON.stringify({ intentId: "expedition", expiresAt: Date.now() + 60000 }));
    await mount();
    await act(async () => button("Skip for now").props.onPress());
    expect(f.setShellMode).toHaveBeenCalledWith("expedition");
    expect(f.replace).toHaveBeenLastCalledWith("/(expedition)/mountains");
    expect(f.values.has(ONBOARDING_PENDING_INTENT_KEY)).toBe(false);
    expect(f.events).toEqual(["history_skipped"]);
  });

  it("shows only supplied private history with a non-GPS basis label", async () => {
    f.peaks = [{ id: "synthetic-peak" }];
    await mount();
    expect(text()).toContain("1");
    expect(text()).toContain("in your collection");
    expect(text()).toContain("not a verified GPS rank");
  });

  it("account switch removes the previous owner's collection immediately", async () => {
    f.peaks = [{ id: "synthetic-peak" }]; await mount();
    f.owner = null; f.peaks = [];
    await act(async () => tree!.update(<WelcomeMountains />));
    expect(text()).not.toContain("in your collection");
    expect(text()).toContain("Sign in to keep your collection private");
  });

  it("never exposes old history while authentication is unresolved", async () => {
    f.loaded = false; f.peaks = [{ id: "synthetic-peak" }]; await mount();
    expect(text()).not.toContain("in your collection");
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
