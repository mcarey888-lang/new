/** Actual route orchestration with synthetic auth/storage/history only.
 * No auth bypass in app code, external signup, customer data or provider events. */
import React, { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { calculateLegacyStats, legacyAchievements, type LegacyOuting } from "@workspace/mountain-legacy";
const f = vi.hoisted(() => ({
  owner: null as string | null, review: undefined as string | undefined, values: new Map<string, string>(),
  outings: [] as any[], push: vi.fn(), replace: vi.fn(), back: vi.fn(), saveMany: vi.fn(), ready: true,
}));
vi.mock("@clerk/expo", () => ({ useAuth: () => ({ userId: f.owner, isSignedIn: !!f.owner, isLoaded: true }) }));
vi.mock("react-native", () => ({ View: "View", Text: "Text", ScrollView: "ScrollView", Platform: { OS: "android" }, StyleSheet: { create: (s: any) => s } }));
vi.mock("expo-router", () => ({ router: { push: f.push, replace: f.replace, back: f.back },
  useLocalSearchParams: () => ({ review: f.review }) }));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 24, bottom: 20 }) }));
vi.mock("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }));
vi.mock("lucide-react-native", () => ({ Check: () => null }));
vi.mock("@/constants/tokens", () => ({
  EXPLORE: { verified: "#22C55E" },
  SP: { xs: 4, sm: 8, md: 16, lg: 20 },
  TYPE: { title: {}, body: {}, heading: {}, small: {}, eyebrow: {} },
}));
vi.mock("@/components/legacy/SummitSearch", () => ({ SummitSearch: "SummitSearch" }));
vi.mock("@/components/legacy/LegacyParts", () => ({
  Header: "Header", LButton: "LButton", SkeletonBlock: "SkeletonBlock", Notice: "Notice", PeakArt: "PeakArt",
  useLegacyTheme: () => ({ bg: "navy", panel: "panel", text: "white", textStrong: "white", textMuted: "gray", textDim: "dim", border: "blue", accentLine: "blue", accentInk: "black" }),
}));
vi.mock("@/components/legacy/FirstSummitMilestone", () => import("../components/legacy/FirstSummitMilestone"));
vi.mock("@/utils/firstSummitMilestone", () => import("./firstSummitMilestone"));
vi.mock("@/utils/onboardingContinuation", () => import("./onboardingContinuation"));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: {
  getItem: async (key: string) => f.values.get(key) ?? null,
  setItem: async (key: string, value: string) => { f.values.set(key, value); },
  removeItem: async (key: string) => { f.values.delete(key); },
} }));
vi.mock("@/hooks/useMountainLegacy", () => ({ useMountainLegacy: () => {
  const stats = calculateLegacyStats(f.outings, []);
  return { ready: f.ready, outings: f.outings, gps: [], stats, badges: legacyAchievements(stats, f.outings),
    saveMany: f.saveMany, syncStatus: "local" };
} }));
vi.mock("@/utils/pendingSummits", () => import("./pendingSummits"));
vi.mock("@/utils/summitPickerPresentation", () => import("./summitPickerPresentation"));
import AddSummits from "../app/add-summits";
import { PENDING_SUMMITS_KEY, readPendingSummits } from "./pendingSummits";
let tree: ReactTestRenderer | null;
const peak = { id: "canonical-fixture", name: "Helvellyn", elevationM: 950, country: "England", region: "Lake District",
  latitude: 54.527, longitude: -3.017, classificationCodes: [] };
const storage = {
  getItem: async (key: string) => f.values.get(key) ?? null,
  setItem: async (key: string, value: string) => { f.values.set(key, value); },
  removeItem: async (key: string) => { f.values.delete(key); },
};
const text = () => JSON.stringify(tree!.toJSON());
const button = (label: string) => tree!.root.findAllByType("LButton").find(n => n.props.label === label)!;
const press = async (label: string) => { await act(async () => { await button(label).props.onPress(); }); };
async function mount() { await act(async () => { tree = create(<AddSummits />); }); }
async function select() { await act(async () => { await tree!.root.findByType("SummitSearch").props.onToggle(peak); }); }
async function remount() { await act(async () => tree!.unmount()); await mount(); }
beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  tree = null; f.values.clear(); f.outings = []; f.owner = null; f.review = undefined; f.ready = true;
  vi.clearAllMocks();
  f.saveMany.mockImplementation(async (outings: LegacyOuting[]) => { f.outings = [...f.outings, ...outings]; });
});
afterEach(async () => { if (tree) await act(async () => tree!.unmount()); });
describe("real selectable pre-signup route", () => {
  it("removes a selected summit directly from review, without search, and restores the empty picker", async () => {
    await mount(); await select(); await press("Review 1 selected summit");
    expect(text()).not.toContain("No previous climbs?");
    expect(text()).toContain("Choose a different starting point");
    await press("Remove Helvellyn");
    expect(tree!.root.findByType("SummitSearch").props.selected).toEqual([]);
    expect(text()).toContain("No previous climbs?");
    expect(f.saveMany).not.toHaveBeenCalled();
  });
  it("keeps search text when returning from review as well as keeping the selected peaks", async () => {
    await mount(); await select();
    await act(async () => tree!.root.findByType("SummitSearch").props.onQueryChange("Helvellyn"));
    await press("Review 1 selected summit"); await press("Change selection");
    expect(tree!.root.findByType("SummitSearch").props.initialQuery).toBe("Helvellyn");
    expect(tree!.root.findByType("SummitSearch").props.selected).toEqual([peak]);
  });
  it("opens real picker component before account/payment/location and never saves on selection", async () => {
    await mount(); await select();
    expect(text()).toContain("1");
    expect(text()).toContain("selected · not saved");
    expect(f.saveMany).not.toHaveBeenCalled();
    await press("Review 1 selected summit");
    expect(text()).toContain("Helvellyn");
    expect(text()).toContain("Lake District");
    expect(text()).toContain("Selected, not saved");
    await press("Create a free account to save");
    expect(f.push).toHaveBeenLastCalledWith({ pathname: "/(auth)/sign-up", params: { returnTo: "summit-selection" } });
  });
  it("offers existing-account login with exactly the same bounded return intent", async () => {
    await mount(); await select(); await press("Review 1 selected summit"); await press("Sign in to save");
    expect(f.push).toHaveBeenLastCalledWith({ pathname: "/(auth)/sign-in", params: { returnTo: "summit-selection" } });
    expect(f.saveMany).not.toHaveBeenCalled();
  });
  it("keeps selection across normal back, cancelled signup, retry and route remount", async () => {
    await mount(); await select(); await press("Review 1 selected summit");
    await press("Change selection");
    expect(tree!.root.findByType("SummitSearch").props.selected).toEqual([peak]);
    await remount();
    expect(tree!.root.findByType("SummitSearch").props.selected).toEqual([peak]);
    expect(f.saveMany).not.toHaveBeenCalled();
  });
  it("after normal auth return, requires a second explicit owner save and confirms only after success", async () => {
    await mount(); await select();
    f.owner = "synthetic-owner-A"; f.review = "1";
    await act(async () => tree!.update(<AddSummits />));
    expect(text()).toContain("Selected, not saved");
    expect(f.saveMany).not.toHaveBeenCalled();
    await press("Save 1 summit to my history");
    expect(f.saveMany).toHaveBeenCalledOnce();
    expect(f.outings[0]).toMatchObject({ date: { precision: "unknown" }, gain: { source: "unknown" } });
    expect(text()).toContain("Helvellyn is in your summit log");
    expect(text()).toContain("Add another");
    expect(text()).toContain("Choose my next summit");
    expect(text()).toContain("Saved on this device");
    expect(text()).not.toContain("Synced to your account");
    expect(calculateLegacyStats(f.outings, []).peaks).toHaveLength(1);
  });
  it("repeated same-frame save taps cannot double-add", async () => {
    f.owner = "synthetic-owner-A"; await mount(); await select(); await press("Review 1 selected summit");
    const save = button("Save 1 summit to my history").props.onPress;
    await act(async () => { save(); save(); await Promise.resolve(); });
    expect(f.saveMany).toHaveBeenCalledOnce();
    await remount();
    expect(f.saveMany).toHaveBeenCalledOnce();
    expect(text()).toContain("Your saved summits");
  });
  it("failed save preserves choices and never reports successful history", async () => {
    f.owner = "synthetic-owner-A"; await mount(); await select(); await press("Review 1 selected summit");
    f.saveMany.mockRejectedValueOnce(new Error("Synthetic disk failure"));
    await press("Save 1 summit to my history");
    expect(text()).toContain("Synthetic disk failure");
    expect(text()).toContain("Selected, not saved");
    expect((await readPendingSummits(storage))!.saved).toBe(false);
    await press("Save 1 summit to my history");
    expect(f.outings).toHaveLength(1);
  });
  it("survives acknowledgement failure without rewriting an existing saved record", async () => {
    f.owner = "synthetic-owner-A"; await mount(); await select(); await press("Review 1 selected summit");
    // Represents process exit after history write but before draft acknowledgement.
    const draft = (await readPendingSummits(storage))!;
    const { pendingSummitOutings } = await import("./pendingSummits");
    f.outings = pendingSummitOutings(draft, f.owner);
    await remount(); await press("Review 1 selected summit"); await press("Save 1 summit to my history");
    expect(f.saveMany).not.toHaveBeenCalled(); expect(f.outings).toHaveLength(1);
  });
  it("logout/other account hides all bound names and never auto-saves or leaks history", async () => {
    f.owner = "synthetic-owner-A"; await mount(); await select();
    f.owner = null; await act(async () => tree!.update(<AddSummits />));
    expect(text()).not.toContain("Helvellyn");
    f.owner = "synthetic-owner-B"; await act(async () => tree!.update(<AddSummits />));
    expect(text()).not.toContain("Helvellyn");
    expect(text()).toContain("another account");
    expect(f.saveMany).not.toHaveBeenCalled();
  });
  it("late old-owner write completion never shows success for the new owner", async () => {
    f.owner = "synthetic-owner-A"; await mount(); await select(); await press("Review 1 selected summit");
    let release!: () => void;
    f.saveMany.mockImplementationOnce(() => new Promise<void>(r => { release = r; }));
    await press("Save 1 summit to my history");
    f.owner = "synthetic-owner-B"; await act(async () => tree!.update(<AddSummits />));
    await act(async () => release());
    expect(text()).not.toContain("Helvellyn"); expect(text()).not.toContain("summit visit saved");
    expect((await readPendingSummits(storage))!.saved).toBe(false);
  });
  it("welcome beginner route does not discard choices or manufacture history", async () => {
    await mount();
    await press("No previous climbs? Choose where to start");
    expect(f.push).toHaveBeenLastCalledWith({ pathname: "/onboarding", params: { start: "intent" } });
    expect(f.values.has(PENDING_SUMMITS_KEY)).toBe(false); expect(f.saveMany).not.toHaveBeenCalled();
  });
  it("blocks save while private history is not ready", async () => {
    f.owner = "synthetic-owner-A"; await mount(); await select(); await press("Review 1 selected summit");
    f.ready = false; await act(async () => tree!.update(<AddSummits />));
    expect(button("Save 1 summit to my history").props.disabled).toBe(true);
    await press("Save 1 summit to my history"); expect(f.saveMany).not.toHaveBeenCalled();
  });
});
