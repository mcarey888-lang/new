/** Mounted first-summit milestone tests with synthetic auth/storage/history. */
import React, { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { calculateLegacyStats, legacyAchievements, type LegacyOuting } from "@workspace/mountain-legacy";

const f = vi.hoisted(() => ({
  owner: "synthetic-owner-A" as string | null,
  review: undefined as string | undefined,
  values: new Map<string, string>(),
  outings: [] as LegacyOuting[],
  syncStatus: "local" as "local" | "syncing" | "synced" | "conflict" | "error",
  push: vi.fn(),
  replace: vi.fn(),
  back: vi.fn(),
  canGoBack: vi.fn(() => false),
  saveMany: vi.fn(),
  ready: true,
}));

vi.mock("@clerk/expo", () => ({ useAuth: () => ({ userId: f.owner, isSignedIn: !!f.owner, isLoaded: true }) }));
vi.mock("react-native", () => ({
  View: "View", Text: "Text", ScrollView: "ScrollView", Platform: { OS: "android" },
  StyleSheet: { create: (s: any) => s },
}));
vi.mock("expo-router", () => ({
  router: { push: f.push, replace: f.replace, back: f.back, canGoBack: f.canGoBack },
  useLocalSearchParams: () => ({ review: f.review }),
}));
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
  useLegacyTheme: () => ({
    bg: "navy", panel: "panel", text: "white", textStrong: "white",
    textMuted: "gray", textDim: "dim", border: "blue", accentLine: "blue", accentInk: "black",
  }),
}));
vi.mock("@/components/legacy/FirstSummitMilestone", () => import("../components/legacy/FirstSummitMilestone"));
vi.mock("@/utils/firstSummitMilestone", () => import("./firstSummitMilestone"));
vi.mock("@/utils/onboardingContinuation", () => import("./onboardingContinuation"));
vi.mock("@/utils/pendingSummits", () => import("./pendingSummits"));
vi.mock("@/utils/summitPickerPresentation", () => import("./summitPickerPresentation"));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (key: string) => f.values.get(key) ?? null,
    setItem: async (key: string, value: string) => { f.values.set(key, value); },
    removeItem: async (key: string) => { f.values.delete(key); },
  },
}));
vi.mock("@/hooks/useMountainLegacy", () => ({
  useMountainLegacy: () => {
    const stats = calculateLegacyStats(f.outings, []);
    return {
      ready: f.ready,
      outings: f.outings,
      gps: [],
      stats,
      badges: legacyAchievements(stats, f.outings),
      saveMany: f.saveMany,
      syncStatus: f.syncStatus,
    };
  },
}));

import AddSummits from "../app/add-summits";
import { firstSummitMilestoneKey } from "./firstSummitMilestone";

const helvellyn = {
  id: "00000000-0000-4000-8000-000000000001",
  name: "Helvellyn",
  elevationM: 950,
  country: "England",
  region: "Lake District",
  latitude: 54.527,
  longitude: -3.017,
  classificationCodes: ["W"],
};
const scafell = {
  id: "00000000-0000-4000-8000-000000000002",
  name: "Scafell Pike",
  elevationM: 978,
  country: "England",
  region: "Lake District",
  latitude: 54.454,
  longitude: -3.211,
  classificationCodes: ["W"],
};

let tree: ReactTestRenderer | null = null;
const text = () => JSON.stringify(tree!.toJSON());
const buttons = () => tree!.root.findAllByType("LButton");
const button = (label: string) => buttons().find(n => n.props.label === label)!;
const press = async (label: string) => { await act(async () => { await button(label).props.onPress(); }); };
async function mount() { await act(async () => { tree = create(<AddSummits />); }); }
async function selectPeak(p: typeof helvellyn) {
  await act(async () => { await tree!.root.findByType("SummitSearch").props.onToggle(p); });
}

beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  tree = null;
  f.values.clear();
  f.outings = [];
  f.owner = "synthetic-owner-A";
  f.review = undefined;
  f.syncStatus = "local";
  f.ready = true;
  vi.clearAllMocks();
  f.canGoBack.mockReturnValue(false);
  f.saveMany.mockImplementation(async (outings: LegacyOuting[]) => {
    f.outings = [...f.outings, ...outings];
  });
});

afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
});

describe("first-summit milestone journey", () => {
  it("shows exact headline and exact two actions after first genuine single-peak save", async () => {
    await mount();
    await selectPeak(helvellyn);
    await press("Review 1 selected summit");
    await press("Save 1 summit to my history");

    expect(text()).toContain("Helvellyn is in your summit log");
    expect(buttons().map(b => b.props.label)).toEqual(["Add another", "Choose my next summit"]);
    expect(text()).toContain("Saved on this device");
    expect(text()).not.toContain("Synced to your account");
  });

  it("distinguishes verified cloud sync when syncStatus transitions to synced", async () => {
    await mount();
    await selectPeak(helvellyn);
    await press("Review 1 selected summit");
    await press("Save 1 summit to my history");

    expect(text()).toContain("Saved on this device");
    f.syncStatus = "synced";
    await act(async () => { tree!.update(<AddSummits />); });
    expect(text()).toContain("Synced to your account across devices.");
  });

  it("Add another opens the real picker ready for a different peak without double-celebrating on second save", async () => {
    await mount();
    await selectPeak(helvellyn);
    await press("Review 1 selected summit");
    await press("Save 1 summit to my history");
    expect(text()).toContain("Helvellyn is in your summit log");

    await press("Add another");
    const search = tree!.root.findByType("SummitSearch");
    expect(search.props.selected).toEqual([]);
    expect(search.props.collectedIds.has(helvellyn.id)).toBe(true);

    // Second save must NOT repeat the first-summit milestone
    await selectPeak(scafell);
    await press("Review 1 selected summit");
    await press("Save 1 summit to my history");
    expect(text()).not.toContain("Scafell Pike is in your summit log");
    expect(text()).toContain("Your saved summits");
    expect(f.outings).toHaveLength(2);
  });

  it("Choose my next summit opens the browsable summit catalogue without recording a climb", async () => {
    await mount();
    await selectPeak(helvellyn);
    await press("Review 1 selected summit");
    await press("Save 1 summit to my history");
    expect(f.outings).toHaveLength(1);

    await press("Choose my next summit");
    expect(f.replace).toHaveBeenCalledWith("/(tabs)/explore");
    expect(f.outings).toHaveLength(1);
  });

  it("handles a first batch honestly with peak names listed", async () => {
    await mount();
    await selectPeak(helvellyn);
    await selectPeak(scafell);
    await press("Review 2 selected summits");
    await press("Save 2 summits to my history");

    expect(text()).toContain("2 summits are in your summit log");
    expect(text()).toContain("Helvellyn and Scafell Pike");
    expect(buttons().map(b => b.props.label)).toEqual(["Add another", "Choose my next summit"]);
  });

  it("does not show first-summit milestone for a returning user with existing history", async () => {
    f.outings = [{
      id: "prior-outing",
      revision: 1,
      peaks: [scafell],
      date: { precision: "unknown" },
      gain: { source: "unknown" },
      distanceKm: null,
      route: "",
      notes: "",
      photos: [],
      deleted: false,
      mergedInto: null,
      linkedGpsId: null,
      mergedOriginals: [],
      createdAt: "2026-01-01T00:00:00Z",
      updatedAt: "2026-01-01T00:00:00Z",
    }];
    await mount();
    await selectPeak(helvellyn);
    await press("Review 1 selected summit");
    await press("Save 1 summit to my history");

    expect(text()).not.toContain("Helvellyn is in your summit log");
    expect(text()).toContain("Your saved summits");
    expect(f.values.has(firstSummitMilestoneKey("synthetic-owner-A"))).toBe(false);
  });

  it("does not celebrate on failed save, and celebrates once after retry succeeds", async () => {
    await mount();
    await selectPeak(helvellyn);
    await press("Review 1 selected summit");
    f.saveMany.mockRejectedValueOnce(new Error("Offline write failure"));
    await press("Save 1 summit to my history");

    expect(text()).not.toContain("Helvellyn is in your summit log");
    expect(f.values.has(firstSummitMilestoneKey("synthetic-owner-A"))).toBe(false);

    await press("Save 1 summit to my history");
    expect(text()).toContain("Helvellyn is in your summit log");
    expect(f.values.has(firstSummitMilestoneKey("synthetic-owner-A"))).toBe(true);
  });

  it("handles Back cleanly from milestone without bouncing to signed-out root", async () => {
    await mount();
    await selectPeak(helvellyn);
    await press("Review 1 selected summit");
    await press("Save 1 summit to my history");

    const header = tree!.root.findByType("Header");
    await act(async () => { header.props.onBack(); });
    expect(f.replace).toHaveBeenCalledWith("/mountain-legacy");
  });

  it("isolates milestone state across account switches", async () => {
    await mount();
    await selectPeak(helvellyn);
    await press("Review 1 selected summit");
    await press("Save 1 summit to my history");
    expect(text()).toContain("Helvellyn is in your summit log");

    // Switch to Owner B with empty history
    f.owner = "synthetic-owner-B";
    f.outings = [];
    await act(async () => { tree!.update(<AddSummits />); });
    expect(text()).not.toContain("Helvellyn is in your summit log");
    expect(text()).toContain("another account");

    await press("Start my own selection");
    await selectPeak(scafell);
    await press("Review 1 selected summit");
    await press("Save 1 summit to my history");
    expect(text()).toContain("Scafell Pike is in your summit log");
  });
});
