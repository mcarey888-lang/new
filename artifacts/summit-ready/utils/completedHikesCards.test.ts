import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const h = vi.hoisted(() => ({
  hikes: [] as any[], loading: false, push: vi.fn(),
}));
vi.mock("react-native", () => ({
  View: "View", Text: "Text", Pressable: "Pressable", ActivityIndicator: "Loading",
  StyleSheet: { create: (value: unknown) => value },
}));
vi.mock("lucide-react-native", () => ({ ChevronRight: "Chevron", Footprints: "Footprints", MoreHorizontal: "More" }));
vi.mock("expo-router", () => ({ router: { push: h.push } }));
vi.mock("@clerk/expo", () => ({ useAuth: () => ({ userId: "synthetic-owner", getToken: vi.fn() }) }));
vi.mock("@/context/AppContext", () => ({ useApp: () => ({
  exploreHikes: h.hikes, isLoading: h.loading, logExploreHike: vi.fn(), deleteExploreHike: vi.fn(),
}) }));
vi.mock("@/constants/tokens", () => ({ TYPE: {}, BASECAMP: {} }));
vi.mock("@/utils/activityAudience", () => ({ activityApiBase: "https://synthetic.invalid/api" }));
vi.mock("@/utils/authRequest", () => ({ authenticatedJsonHeaders: vi.fn() }));
vi.mock("@/utils/recordedHikeDeletion", () => ({ deletedRecordingIds: vi.fn() }));
import { CompletedHikesSection } from "../components/track/CompletedHikesSection";

describe("Saved hikes completed cards", () => {
  let tree: ReactTestRenderer;
  const content = () => JSON.stringify(tree.toJSON());
  beforeEach(() => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    h.hikes = []; h.loading = false; h.push.mockClear();
    vi.stubGlobal("fetch", vi.fn(() => { throw new Error("Unexpected network request"); }));
  });
  afterEach(async () => { if (tree) await act(async () => tree.unmount()); vi.unstubAllGlobals(); });
  async function mount() { await act(async () => { tree = create(React.createElement(CompletedHikesSection)); }); }
  it("shows only a concise empty state without instructions or a large information panel", async () => {
    await mount();
    expect(content()).toContain("No completed hikes yet.");
    expect(content()).not.toContain("YOUR RECORDED ACTIVITIES");
    expect(content()).not.toContain("Each hike has its own sharing audience");
    expect(content()).not.toContain("Restore missing hikes from backup");
    expect(fetch).not.toHaveBeenCalled();
  });
  it("shows latest completed hikes first, concise figures, and opens the actual saved hike", async () => {
    h.hikes = [
      { id: "old", name: "Older hike", date: "2026-10-01", distance: 8, elevationGain: 450, timeTaken: 90 },
      { id: "new", name: "Latest hike", date: "2026-11-01", distance: 12.4, elevationGain: 900, timeTaken: 160 },
    ];
    await mount();
    const cards = tree.root.findAll(node => typeof node.props.testID === "string" && node.props.testID.startsWith("you-completed-hike-"));
    expect(cards.map(node => node.props.testID)).toEqual(["you-completed-hike-new", "you-completed-hike-old"]);
    expect(content()).toContain("12.4");
    expect(content()).not.toContain("Account backup confirmed");
    expect(content()).not.toContain("legacy sharing choice");
    await act(async () => cards[0].props.onPress());
    expect(h.push).toHaveBeenCalledWith({ pathname: "/hike-detail", params: { id: "new" } });
    expect(fetch).not.toHaveBeenCalled();
  });
  it("keeps backup recovery accessible behind the options control, without requesting it on mount", async () => {
    await mount();
    await act(async () => tree.root.findByProps({ testID: "completed-hikes-options" }).props.onPress());
    expect(content()).toContain("Restore missing hikes from backup");
    expect(fetch).not.toHaveBeenCalled();
  });
  it("keeps loading distinct from an empty completed library", async () => {
    h.loading = true;
    await mount();
    expect(content()).toContain("Loading completed hikes");
    expect(content()).not.toContain("No completed hikes yet.");
  });
  it("does not mount discovery or planned libraries in the personal Saved hikes tab", () => {
    const profile = readFileSync(join(__dirname, "../components/profile/PrimaryProfilePresentation.tsx"), "utf8");
    const account = readFileSync(join(__dirname, "../app/(tabs)/account.tsx"), "utf8");
    expect(profile).not.toContain("CommunityRecordingLibrary");
    const saved = account.slice(account.indexOf('{tab === "saved"'), account.indexOf('{tab === "achievements"'));
    expect(saved).toContain("<CompletedHikesSection />");
    expect(saved).not.toContain("SavedRoutesSection");
  });
});
