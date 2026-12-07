/** Real search presentation with isolated catalogue responses, no external data writes. */
import React, { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const f = vi.hoisted(() => ({
  params: {} as any, options: {} as any, toggle: vi.fn(), refetch: vi.fn(),
  mode: "ok", selected: [] as any[],
  peak: { id: "canonical-fixture", name: "Helvellyn", elevationM: 950, region: "34C: Lake District E", country: "England",
    latitude: 54.527, longitude: -3.017, classificationCodes: [] },
}));
vi.mock("react-native", () => ({
  View: "View", Text: "Text", Pressable: "Pressable", ScrollView: "ScrollView", StyleSheet: { create: (s: any) => s },
}));
vi.mock("expo-router", () => ({ router: { push: vi.fn() } }));
vi.mock("lucide-react-native", () => ({ Check: "Check", Search: "Search", Info: "Info" }));
vi.mock("@/utils/legacyMountainIntegration", () => ({ legacyMountainImageUri: () => null, legacyMountainTarget: () => "/mountain/test" }));
vi.mock("../components/mountain/MountainCard", () => ({ MountainThumbnail: "MountainThumbnail" }));
vi.mock("@/constants/tokens", () => ({ SP: { md: 16, sm: 8 }, TYPE: { caption: {}, eyebrow: {}, bodyBold: {} } }));
vi.mock("@/utils/summitPickerPresentation", () => import("./summitPickerPresentation"));
vi.mock("../components/legacy/legacyModel", () => ({
  COLLECTIONS: [], formatMetres: (m: number) => `${m} m`, peakFromCatalogue: (p: any) => p,
}));
vi.mock("../components/legacy/LegacyParts", () => ({
  Chip: "Chip", Disclosure: "Disclosure", Field: "Field", Notice: "Notice", SkeletonBlock: "SkeletonBlock", LButton: "LButton",
  useLegacyTheme: () => ({ text: "white" }),
}));
vi.mock("@workspace/api-client-react", () => ({
  getSearchLegacySummitsQueryKey: (params: any) => ["catalogue", params],
  useSearchLegacySummits: (params: any, options: any) => {
    f.params = params; f.options = options;
    return { isLoading: f.mode === "loading", isError: f.mode === "error", fetchStatus: "fetching",
      failureCount: f.mode === "loading" ? 1 : 0, refetch: f.refetch,
      data: { peaks: params.q === "Helvellyn" && f.mode === "ok" ? [f.peak] : [],
        collectionCoverage: "Technical classifications and timed-challenge explanation" } };
  },
}));
import { SummitSearch } from "../components/legacy/SummitSearch";
let tree: ReactTestRenderer | null;
const text = () => JSON.stringify(tree!.toJSON());
async function mount() {
  await act(async () => { tree = create(<SummitSearch compact selected={f.selected} collectedIds={new Set()} onToggle={f.toggle} />); });
}
async function query(value: string) {
  await act(async () => tree!.root.findAllByType("Field")[0].props.onChangeText(value));
  await act(async () => vi.advanceTimersByTime(301));
}
beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  f.selected = []; f.mode = "ok"; vi.clearAllMocks(); vi.useFakeTimers(); tree = null;
});
afterEach(async () => { if (tree) await act(async () => tree!.unmount()); vi.useRealTimers(); });
describe("actual compact catalogue search", () => {
  it("distinguishes the empty entry and real no-results", async () => {
    await mount(); expect(text()).toContain("Search by name, region or collection.");
    expect(f.options.query.enabled).toBe(false);
    await query("NoSuchSummit");
    expect(text()).toContain("No summits found. Try another name or region.");
    expect(text()).not.toContain("unavailable");
  });
  it("shows readable region/elevation and singular count, preserves raw data and hides technical copy in disclosure", async () => {
    await mount(); await query("Helvellyn");
    expect(text()).toContain("Lake District, England"); expect(text()).toContain("950 m");
    expect(text()).not.toContain("1 summits");
    expect(f.peak.region).toBe("34C: Lake District E");
    expect(tree!.root.findAllByType("Disclosure").some(n => n.props.label === "About this catalogue")).toBe(true);
  });
  it("exposes checked and unchecked explicitly and toggles the canonical peak", async () => {
    await mount(); await query("Helvellyn");
    const checkbox = () => tree!.root.findAllByType("Pressable").find(n => n.props.accessibilityRole === "checkbox")!;
    expect(checkbox().props["aria-checked"]).toBe(false);
    expect(checkbox().props.accessibilityState.checked).toBe(false);
    await act(async () => checkbox().props.onPress()); expect(f.toggle).toHaveBeenCalledWith(f.peak);
    f.selected = [f.peak];
    await act(async () => tree!.update(<SummitSearch compact selected={f.selected} collectedIds={new Set()} onToggle={f.toggle} />));
    expect(checkbox().props["aria-checked"]).toBe(true);
    expect(checkbox().props.accessibilityState.checked).toBe(true);
  });
  it("hides old results immediately while a changed search is being debounced", async () => {
    await mount(); await query("Helvellyn");
    expect(tree!.root.findAllByType("Pressable").some(n => n.props.accessibilityRole === "checkbox")).toBe(true);
    await act(async () => tree!.root.findAllByType("Field")[0].props.onChangeText("Scafell Pike"));
    expect(text()).toContain("Updating search");
    expect(tree!.root.findAllByType("Pressable").some(n => n.props.accessibilityRole === "checkbox")).toBe(false);
    await act(async () => vi.advanceTimersByTime(301));
    expect(f.params.q).toBe("Scafell Pike");
  });
  it("shows the bounded retry transparently, then a manual outage action rather than empty results", async () => {
    f.mode = "loading"; await mount(); await query("Helvellyn");
    expect(text()).toContain("Retrying once");
    expect(f.options.query.retryDelay).toBe(600);
    f.mode = "error";
    await act(async () => tree!.update(<SummitSearch compact selected={[]} collectedIds={new Set()} onToggle={f.toggle} />));
    expect(tree!.root.findByType("Notice").props.text).toContain("could not be reached");
    expect(text()).not.toContain("No summits found");
    await act(async () => tree!.root.findByType("LButton").props.onPress());
    expect(f.refetch).toHaveBeenCalledOnce();
  });
});
