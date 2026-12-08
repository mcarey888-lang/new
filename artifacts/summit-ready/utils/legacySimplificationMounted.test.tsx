/** Actual presentation/orchestration with synthetic account/API/native adapters.
 * Not a Clerk session, a physical device, or provider receipt evidence. */
import React, { act } from "react";
vi.mock("@/utils/legacyMountainIntegration", () => import("./legacyMountainIntegration"));
vi.mock("@/utils/summitPickerPresentation", () => import("./summitPickerPresentation"));
vi.mock("@/utils/onboardingContinuation", () => import("./onboardingContinuation"));
vi.mock("@/utils/firstSummitMilestone", () => import("./firstSummitMilestone"));
vi.mock("@/components/MountainArtworkImage", () => ({ MountainArtworkImage: "ArtworkImage" }));
import { create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const f = vi.hoisted(() => ({
  os: "ios", user: "fixture-owner" as string | null, params: {} as any, legacy: null as any,
  search: [] as any[], searches: [] as any[], board: {} as any,
  alerts: vi.fn(), push: vi.fn(), back: vi.fn(), mutate: vi.fn(), dispatch: vi.fn(), openMaps: vi.fn(),
  prevent: null as any, hardware: null as any, captures: vi.fn(), shares: vi.fn(),
  replace: vi.fn(), setShellMode: vi.fn(async () => {}), events: [] as string[], storage: new Map<string, string>(),
}));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: {
  getItem: async (key: string) => f.storage.get(key) ?? null,
  setItem: async (key: string, value: string) => { f.storage.set(key, value); },
  removeItem: async (key: string) => { f.storage.delete(key); },
} }));
vi.mock("react-native", () => ({
  Platform: { get OS() { return f.os; }, select: (p: any) => p.default },
  View: "View", Text: "Text", Pressable: "Pressable", ScrollView: "ScrollView", TextInput: "TextInput",
  TouchableOpacity: "TouchableOpacity", Switch: "Switch", ActivityIndicator: "ActivityIndicator",
  StyleSheet: { create: (s: any) => s, absoluteFill: {}, hairlineWidth: 1 },
  useColorScheme: () => "dark", useWindowDimensions: () => ({ width: 320, height: 800 }),
  Alert: { alert: (...args: any[]) => f.alerts(...args) },
  BackHandler: { addEventListener: (_: string, fn: any) => { f.hardware = fn; return { remove() {} }; } },
}));
vi.mock("@react-navigation/native", async () => {
  const { useEffect } = await import("react");
  return { useNavigation: () => ({ dispatch: f.dispatch }),
    usePreventRemove: (dirty: boolean, fn: any) => { f.prevent = { dirty, fn }; },
    useFocusEffect: (fn: any) => useEffect(fn, [fn]) };
});
vi.mock("expo-router", () => ({ router: { push: f.push, back: f.back, replace: f.replace }, useLocalSearchParams: () => f.params }));
vi.mock("@clerk/expo", () => ({ useAuth: () => ({ userId: f.user, isSignedIn: !!f.user }), useUser: () => ({ user: null }) }));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 20, bottom: 20 }) }));
vi.mock("expo-image", () => ({ Image: "Image" }));
vi.mock("expo-linear-gradient", () => ({ LinearGradient: "Gradient" }));
vi.mock("expo-crypto", () => ({ randomUUID: () => `fixture-${Math.random()}` }));
vi.mock("expo-image-picker", () => ({ requestMediaLibraryPermissionsAsync: vi.fn(), launchImageLibraryAsync: vi.fn() }));
vi.mock("expo-sharing", () => ({ isAvailableAsync: async () => true, shareAsync: (...args: any[]) => f.shares(...args) }));
vi.mock("react-native-view-shot", () => ({ captureRef: (...args: any[]) => { f.captures(...args); return "fixture-image"; } }));
vi.mock("react-native-webview", () => ({ WebView: "WebView" }));
vi.mock("lucide-react-native", () => Object.fromEntries(
  ["Mountain","Plus","Lock","Settings","ChevronRight","ChevronLeft","ChevronDown","Info","Check","Search",
    "ExternalLink","ImagePlus","X","ImageOff","Award","GitMerge","Link2","Pencil","Share2","Trash2","Camera","TrendingUp"].map(k => [k, () => null])));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ invalidateQueries: vi.fn() }) }));
vi.mock("@workspace/api-client-react", () => ({
  getSearchLegacySummitsQueryKey: (p: any) => ["fixture", p],
  getGetLegacyLeaderboardQueryKey: (p: any) => ["fixture-board", p],
  useSearchLegacySummits: (p: any) => { f.searches.push(p); return { data: { peaks: f.search, total: 3 }, isSuccess: true }; },
  useGetLegacyLeaderboard: () => ({ data: f.board, refetch: vi.fn() }),
  useSetLegacyLeaderboardPreference: () => ({ mutate: f.mutate, isPending: false }),
}));
vi.mock("@/constants/tokens", async () => import("../constants/tokens"));
vi.mock("@/utils/publicDisplayName", () => ({ publicDisplayName: () => "Fixture walker" }));
vi.mock("@/utils/openMaps", () => ({ openMapPin: (...args: any[]) => f.openMaps(...args) }));
vi.mock("@/utils/mountainImage", () => ({ hasApprovedMountainImage: () => false, mountainImageUri: () => "" }));
vi.mock("@/lib/analytics", () => ({ useScreenView: vi.fn(), prepareUsageAction: (name: string) => async () => { f.events.push(name); } }));
vi.mock("@/context/AppContext", () => ({ useApp: () => ({ shellMode: "expedition", activeExpedition: null, setShellMode: f.setShellMode }) }));
vi.mock("@/hooks/useMountainLegacy", () => ({ useMountainLegacy: () => f.legacy }));
vi.mock("@/hooks/useLegacyExitGuard", async () => import("../hooks/useLegacyExitGuard"));
vi.mock("@/utils/navigationTargets", async () => import("./navigationTargets"));
vi.mock("@/utils/mountainLegacyStore", () => ({
  LEGACY_PHOTO_MAX_BYTES: 5 * 1024 * 1024, photoContentType: () => "image/jpeg",
  canKeepLocal: (c: any) => !!c.server && !c.server.deleted,
  canKeepBoth: (c: any) => !c.local.deleted,
}));
vi.mock("@/components/legacy/legacyPhotoSync", () => ({ purgeLegacyPhotoCache: vi.fn() }));
vi.mock("@/components/legacy/legacyModel", async () => import("../components/legacy/legacyModel"));
vi.mock("@/components/legacy/LegacyParts", async () => import("../components/legacy/LegacyParts"));
vi.mock("@/components/legacy/LegacyDashboard", async () => import("../components/legacy/LegacyDashboard"));
vi.mock("@/components/legacy/LegacySections", async () => import("../components/legacy/LegacySections"));
vi.mock("@/components/legacy/AscentForm", async () => import("../components/legacy/AscentForm"));
vi.mock("@/components/legacy/SummitDetail", async () => import("../components/legacy/SummitDetail"));
vi.mock("@/components/legacy/FirstSummitMilestone", async () => import("../components/legacy/FirstSummitMilestone"));
vi.mock("@/components/legacy/LegacySync", async () => import("../components/legacy/LegacySync"));
import Screen from "../app/mountain-legacy";
import { QuickAdd, LegacyMap, LegacyLeaderboard } from "../components/legacy/LegacySections";
import { AscentForm } from "../components/legacy/AscentForm";
import { Celebration, SummitDetail } from "../components/legacy/SummitDetail";
import { ConflictResolver, LegacyPhotoProvider } from "../components/legacy/LegacySync";
import { legacyProfile } from "./legacyProfile";
const peak = (id = "peak-one", name = "First summit") => ({ id, name, elevationM: 1000, country: "Scotland",
  region: "Fixture hills", latitude: 57, longitude: -5, classificationCodes: ["M"] });
const outing = (id = "first", extra: any = {}) => ({
  id, revision: 1, peaks: [peak()], date: { precision: "unknown" }, gain: { source: "manual", metres: 400 },
  distanceKm: null, route: "", notes: "", photos: [], deleted: false, mergedInto: null, linkedGpsId: null, mergedOriginals: [],
  createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z", ...extra,
}) as any;
let tree: ReactTestRenderer | null = null;
const text = () => JSON.stringify(tree!.toJSON());
const host = (id: string) => tree!.root.findAll(n => n.type === "Pressable" && n.props.testID === id)[0];
const button = (label: string) => tree!.root.findAll(n => n.type === "Pressable" && n.props.accessibilityLabel === label)[0];
async function press(id: string) { await act(async () => host(id).props.onPress()); }
async function tap(label: string) { await act(async () => button(label).props.onPress()); }
async function mount(element = <Screen />) { await act(async () => { tree = create(element); }); }
function history(rows = [] as any[], gps = [] as any[]) {
  f.legacy = { ready: true, stats: legacyProfile(rows, gps).stats, outings: rows, gps, gpsCoverage: "Synthetic coverage",
    badges: [], conflicts: [], pendingUploads: [], photoBacklog: 0, syncStatus: "synced", error: null,
    save: vi.fn(async () => {}), saveMany: vi.fn(async () => {}), refresh: vi.fn(), routeEstimates: vi.fn(async () => ({ status: "unavailable", routes: [], reason: "No trusted route data" })),
    remove: vi.fn(), merge: vi.fn(), linkGps: vi.fn(), photoUri: vi.fn(async () => "fixture-photo"),
    loadInventory: vi.fn(async () => ({ photos: [], usedBytes: 0, quotaBytes: 100, maxPhotos: 200 })),
    resolveConflict: vi.fn(), verifyRecording: vi.fn(), deleteServerPhoto: vi.fn(), discardPendingUpload: vi.fn() };
}
beforeEach(() => {
  vi.clearAllMocks(); f.os = "ios"; f.user = "fixture-owner"; f.params = {}; f.searches = []; f.search = [peak()];
  f.board = { status: "ready", optIn: false, localOptIn: false, rows: [], myRank: null };
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  (globalThis as any).requestAnimationFrame = (cb: () => void) => { cb(); return 1; };
  history();
  f.events = []; f.storage.clear();
});
afterEach(async () => { if (tree) await act(async () => tree!.unmount()); tree = null; });
describe("simplified Legacy: actual screen handlers, isolated synthetic adapters", () => {
  it("post-signup bulk logging saves unknown gain/date, celebrates and continues without ranking or a second history store", async () => {
    f.params = { action: "quick", welcome: "1" };
    await mount();
    const row = outing("welcome-one", { gain: { source: "unknown" } });
    await act(async () => tree!.root.findByType(QuickAdd).props.onSaveMany([row]));
    expect(f.legacy.saveMany).toHaveBeenCalledExactlyOnceWith([row]);
    expect(text()).toContain("First summit is in your summit log");
    expect(text()).toContain("Date and ascent remain unknown");
    expect(f.events).toEqual(["history_completed"]);
    // Choosing next summit from the first-summit milestone opens the catalogue without mislabeling as skipped.
    await tap("Choose my next summit");
    expect(f.replace).toHaveBeenLastCalledWith("/(tabs)/explore");
    expect(f.events).toEqual(["history_completed"]);
  });
  it("a failed history save neither celebrates nor emits completion", async () => {
    f.params = { action: "quick", welcome: "1" }; f.legacy.saveMany.mockRejectedValueOnce(new Error("synthetic local save failure"));
    await mount();
    await expect(tree!.root.findByType(QuickAdd).props.onSaveMany([outing()])).rejects.toThrow("synthetic");
    expect(f.events).toEqual([]);
    expect(tree!.root.findAllByType(Celebration)).toHaveLength(0);
  });
  it("a signup-history completion belonging to an old account never navigates or measures", async () => {
    f.params = { action: "quick", welcome: "1" };
    let release!: () => void;
    f.legacy.saveMany.mockImplementationOnce(() => new Promise<void>(resolve => { release = resolve; }));
    await mount();
    let pending!: Promise<void>;
    await act(async () => { pending = tree!.root.findByType(QuickAdd).props.onSaveMany([outing()]); });
    f.user = "fixture-other"; history();
    await act(async () => tree!.update(<Screen />));
    await act(async () => { release(); await pending; });
    expect(f.events).toEqual([]);
    expect(f.replace).not.toHaveBeenCalled();
  });
  it("keeps empty profiles usable with compact entries and no storage administration", async () => {
    await mount();
    expect(text()).toContain("Add previous summits");
    expect(text()).toContain("Summit visits");
    expect(text()).not.toContain("Show storage");
    expect(text()).not.toContain('"Table"');
    await press("legacy-leaderboards-entry");
    expect(text()).toContain("Join leaderboards");
    expect(f.mutate).not.toHaveBeenCalled();
  });
  it("keeps the filter collapsed, summit list distinct, and multi-peak history opens one outing", async () => {
    history([outing("multi", { peaks: [peak(), peak("peak-two", "Second summit")] }), outing("another")]);
    await mount();
    expect(text()).not.toContain("600 m+");
    await press("legacy-filter-toggle"); expect(text()).toContain("600 m+");
    await press("legacy-list-toggle"); expect(text()).toContain("Your summits");
    await press("legacy-view-timeline");
    await press("legacy-history-manual:multi");
    expect(text()).toContain("OUTING DETAILS");
    expect(text()).toContain("Second summit");
    expect(text()).not.toContain('"children":"2 ascents in your legacy"');
    expect(tree!.root.findAll(n => n.type === "Pressable" && n.props.accessibilityLabel === "Edit")).toHaveLength(1);
  });
  it("opens collection-filtered quick selection and keeps save outside the scrolling results", async () => {
    await mount(); await press("legacy-collections-entry"); await press("legacy-collection-munros");
    expect(f.searches.some(p => p.collection === "munros")).toBe(true);
    const footer = tree!.root.findAll(n => n.type === "View" && n.props.testID === "legacy-quick-footer")[0];
    expect(footer.parent?.type).toBe("View");
    expect(footer.findAll(n => n.type === "Pressable" && n.props.testID === "legacy-quick-save")).toHaveLength(1);
  });
  it("opens the same canonical mountain from gallery, personal list, map rows/pins and a multi-peak outing", async () => {
    const id = "11111111-1111-4111-8111-111111111111";
    const other = "22222222-2222-4222-8222-222222222222";
    history([outing("owned-multi", { peaks: [peak(id), peak(other, "Second summit")] })]);
    await mount();
    await press(`legacy-peak-${id}`);
    expect(f.push).toHaveBeenLastCalledWith(expect.objectContaining({ pathname: "/mountain", params: expect.objectContaining({ catalogueId: id }) }));
    await press("legacy-list-toggle");
    const personal = tree!.root.findAll(n => n.type === "Pressable" && n.props.accessibilityLabel === "First summit")[0];
    await act(async () => personal.props.onPress());
    expect(f.push).toHaveBeenLastCalledWith(expect.objectContaining({ pathname: "/mountain", params: expect.objectContaining({ catalogueId: id }) }));
    await press("legacy-view-map");
    await press(`legacy-map-summit-${id}`);
    expect(f.push).toHaveBeenLastCalledWith(expect.objectContaining({ pathname: "/mountain", params: expect.objectContaining({ catalogueId: id }) }));
    const webview = tree!.root.findByType("WebView" as any);
    await act(async () => webview.props.onMessage({ nativeEvent: { data: other } }));
    expect(f.push).toHaveBeenLastCalledWith(expect.objectContaining({ pathname: "/mountain", params: expect.objectContaining({ catalogueId: other }) }));
    const calls = f.push.mock.calls.length;
    await act(async () => webview.props.onMessage({ nativeEvent: { data: `sde:route:${id}@v1` } }));
    expect(f.push).toHaveBeenCalledTimes(calls);
    await press("legacy-view-timeline");
    await press("legacy-history-manual:owned-multi");
    expect(f.push).toHaveBeenLastCalledWith(expect.objectContaining({ pathname: "/mountain", params: expect.objectContaining({
      catalogueId: id, legacyOutingId: "owned-multi",
    }) }));
  });
  it("keeps Quick Add selection when viewing a mountain from a collection-filtered search row", async () => {
    const id = "11111111-1111-4111-8111-111111111111";
    f.search = [peak(id)];
    await mount(); await press("legacy-collections-entry"); await press("legacy-collection-munros");
    await press(`legacy-quick-search-peak-${id}`);
    const before = text();
    await press(`legacy-quick-search-details-${id}`);
    expect(f.push).toHaveBeenLastCalledWith(expect.objectContaining({ pathname: "/mountain", params: expect.objectContaining({ catalogueId: id }) }));
    expect(text()).toBe(before);
    expect(f.legacy.saveMany).not.toHaveBeenCalled();
  });
  it("uses the current shell's existing Awards destination and keeps settings separate", async () => {
    await mount(); await press("legacy-awards-entry");
    expect(f.push).toHaveBeenCalledWith({ pathname: "/(expedition)/profile", params: { scrollTo: "achievements" } });
    await press("legacy-settings"); expect(text()).toContain("Show storage");
  });
  it("opens onboarding's quick action directly", async () => {
    f.params = { action: "quick" }; await mount();
    expect(text()).toContain("Choose summits. Add dates and details later.");
    expect(host("legacy-quick-save")).toBeTruthy();
  });
  it("warns on header and hardware exits without discarding until confirmed", async () => {
    await mount(); await press("legacy-quick-add-cta");
    await press("legacy-quick-search-collection-munros");
    await press("legacy-quick-search-peak-peak-one");
    expect(f.prevent.dirty).toBe(true);
    await press("legacy-back");
    expect(text()).toContain("Collect 1 summit");
    expect(f.alerts).toHaveBeenCalledWith("Discard this entry?", expect.any(String), expect.any(Array));
    f.alerts.mockClear();
    await act(async () => { expect(f.hardware()).toBe(true); });
    const choices = f.alerts.mock.calls[0][2];
    await act(async () => choices.find((c: any) => c.text === "Discard").onPress());
    expect(text()).toContain("Add previous summits");
  });
  it("bulk saves separate unknown visits and does not turn altitude into gain", async () => {
    const save = vi.fn(async () => {});
    await mount(<QuickAdd collectedIds={new Set(["peak-one"])} initialCollection="munros"
      initialPeaks={[peak(), peak("peak-two")]} onSaveMany={save} onCancel={() => {}} />);
    expect(text()).toContain("Visited before");
    await press("legacy-quick-save");
    expect(save.mock.calls[0][0]).toHaveLength(2);
    expect(save.mock.calls[0][0].map((o: any) => [o.date, o.gain])).toEqual([
      [{ precision: "unknown" }, { source: "unknown" }], [{ precision: "unknown" }, { source: "unknown" }],
    ]);
  });
  it("offers optional detailed logging without committing the quick selection first", async () => {
    await mount(); await press("legacy-quick-add-cta"); await press("legacy-quick-search-collection-munros");
    await press("legacy-quick-search-peak-peak-one"); await press("legacy-quick-details");
    expect(text()).toContain("SUMMITS ON THIS OUTING");
    expect(f.legacy.saveMany).not.toHaveBeenCalled();
  });
  it("defaults historical dates to unknown and preserves hidden details across collapse and save", async () => {
    const save = vi.fn(async (_o: any) => {});
    await mount(<AscentForm initialPeaks={[peak()]} outings={[]} gps={[]} ownerId="fixture-owner"
      collectedIds={new Set()} onSave={save} onCancel={() => {}} />);
    expect(tree!.root.findAll(n => n.type === "TextInput" && n.props.testID === "legacy-date-year")).toHaveLength(0);
    expect(tree!.root.findAll(n => n.type === "TextInput" && n.props.testID === "legacy-route")).toHaveLength(0);
    await press("legacy-form-day-toggle");
    const input = tree!.root.findAll(n => n.type === "TextInput" && n.props.testID === "legacy-route")[0];
    await act(async () => input.props.onChangeText("My route"));
    await press("legacy-form-day-toggle"); await tap("Add to my legacy");
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ route: "My route", date: { precision: "unknown" }, gain: { source: "unknown" } }));
  });
  it("shows real unavailable route evidence without creating an estimate", async () => {
    const routes = vi.fn(async () => ({ status: "unavailable", routes: [], reason: "No trusted route data" } as any));
    const save = vi.fn(async (_o: any) => {});
    await mount(<AscentForm initialPeaks={[peak()]} outings={[]} gps={[]} ownerId="fixture-owner" collectedIds={new Set()}
      onSave={save} onCancel={() => {}} loadRoutes={routes} />);
    await press("legacy-form-day-toggle"); await tap("Route estimate");
    expect(text()).toContain("No trusted route data");
    await tap("Add to my legacy"); expect(save).not.toHaveBeenCalled();
  });
  it("requires explicit permission before a private photo enters the share card", async () => {
    await mount(<LegacyPhotoProvider value={async () => "fixture-image"}><Celebration peaks={[peak()]} badges={[]} totalSummits={1} photo="private-photo" onDone={() => {}} /></LegacyPhotoProvider>);
    expect(text()).not.toContain("Your private summit photo");
    await tap("Include my photo");
    expect(text()).not.toContain("Your private summit photo");
    await act(async () => f.alerts.mock.calls[0][2].find((c: any) => c.text === "Include photo").onPress());
    expect(text()).toContain("Your private summit photo");
    expect(f.captures).not.toHaveBeenCalled();
    expect(host("legacy-celebration-share").props.disabled).toBe(true);
    const photo = tree!.root.findAll(n => n.type === "Image" && n.props.accessibilityLabel === "Your private summit photo")[0];
    await act(async () => photo.props.onLoad());
    await tap("Share image");
    expect(f.captures).toHaveBeenCalledTimes(1);
    expect(f.shares).toHaveBeenCalledWith("fixture-image", expect.objectContaining({ mimeType: "image/png" }));
  });
  it("keeps pins and rows on summit details with a separate external maps action", async () => {
    const open = vi.fn();
    await mount(<LegacyMap peaks={[{ ...peak(), ascents: 2 }]} onOpen={open} />);
    await press("legacy-map-summit-peak-one"); expect(open).toHaveBeenCalledWith("peak-one");
    await act(async () => tree!.root.findByType("WebView").props.onMessage({ nativeEvent: { data: "peak-one" } }));
    expect(open).toHaveBeenCalledTimes(2);
    await press("legacy-map-external-peak-one"); expect(f.openMaps).toHaveBeenCalledWith(57, -5, "First summit");
  });
  it("does not enable local participation when main consent is off", async () => {
    await mount(<LegacyLeaderboard ownerId="fixture-owner" defaultName="Walker" />);
    await press("legacy-lb-settings-toggle");
    expect(tree!.root.findAll(n => n.type === "Switch" && n.props.testID === "legacy-leaderboard-local-optin")).toHaveLength(0);
    expect(f.mutate).not.toHaveBeenCalled();
  });
  it("requires a separate country choice and local opt-in, retaining the existing main consent", async () => {
    f.board = { ...f.board, optIn: true, localOptIn: false };
    await mount(<LegacyLeaderboard ownerId="fixture-owner" defaultName="Walker" />);
    await press("legacy-lb-settings-toggle"); await press("legacy-lb-local-settings-toggle");
    await press("legacy-region-GB-WLS");
    expect(f.mutate).not.toHaveBeenCalled();
    const toggle = tree!.root.findAll(n => n.type === "Switch" && n.props.testID === "legacy-leaderboard-local-optin")[0];
    await act(async () => toggle.props.onValueChange(true));
    expect(f.mutate.mock.calls[0][0].data).toMatchObject({ optIn: true, localOptIn: true, coarseRegion: "GB-WLS" });
  });
  it("compares actual changed note text and keeps the three guarded conflict choices", async () => {
    const resolve = vi.fn(async () => {});
    await mount(<ConflictResolver conflicts={[{ id: "first", local: outing("first", { notes: "My memory" }),
      server: outing("first", { revision: 2, notes: "Other memory" }) } as any]} onResolve={resolve} />);
    expect(text()).toContain("My memory"); expect(text()).toContain("Other memory"); expect(text()).not.toContain("Deletion race");
    await press("legacy-conflict-server-first");
    expect(resolve).toHaveBeenCalledWith("first", "server");
  });
  it("retains GPS hike provenance when only its summit claim is self-reported", async () => {
    await mount(<SummitDetail peak={{ ...peak(), ascents: 1 }} outings={[outing("memory", { linkedGpsId: "gps-one" })]} gps={[{ id: "gps-one", date: "2026-01-01", ascentM: 450,
      distanceKm: 4, validated: false, peaks: [], summitsValidated: false } as any]}
      onEdit={() => {}} onRemove={vi.fn()} onMerge={vi.fn()} onLinkGps={vi.fn()} />);
    expect(text()).toContain("GPS hike");
    expect(text()).toContain("The hike was GPS recorded");
  });
  it("sends a region search through the real catalogue query hook", async () => {
    await mount(<QuickAdd collectedIds={new Set()} onSaveMany={vi.fn()} onCancel={() => {}} />);
    await tap("Region");
    const input = tree!.root.findAll(n => n.type === "TextInput" && n.props.testID === "legacy-quick-search-region")[0];
    await act(async () => input.props.onChangeText("Fixture hills"));
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 320)); });
    expect(f.searches.some(p => p.region === "Fixture hills")).toBe(true);
  });
  it("protects a dirty detailed form from route removal until the owner confirms", async () => {
    await mount(); await press("legacy-quick-add-cta"); await press("legacy-quick-search-collection-munros");
    await press("legacy-quick-search-peak-peak-one"); await press("legacy-quick-details");
    expect(f.prevent.dirty).toBe(true);
    const action = { type: "GO_BACK" };
    await act(async () => f.prevent.fn({ data: { action } }));
    expect(f.dispatch).not.toHaveBeenCalled();
    await act(async () => f.alerts.mock.calls.at(-1)![2].find((c: any) => c.text === "Discard").onPress());
    expect(f.dispatch).toHaveBeenCalledWith(action);
  });
  it("warns before the detailed form's own Cancel loses a preselected summit", async () => {
    const cancel = vi.fn();
    await mount(<AscentForm initialPeaks={[peak()]} outings={[]} gps={[]} ownerId="fixture-owner"
      collectedIds={new Set()} onSave={vi.fn()} onCancel={cancel} />);
    await tap("Cancel"); expect(cancel).not.toHaveBeenCalled();
    await act(async () => f.alerts.mock.calls.at(-1)![2].find((c: any) => c.text === "Discard").onPress());
    expect(cancel).toHaveBeenCalledTimes(1);
  });
  it("does not carry an unsaved selection into a different account", async () => {
    await mount(); await press("legacy-quick-add-cta"); await press("legacy-quick-search-collection-munros");
    await press("legacy-quick-search-peak-peak-one");
    expect(f.prevent.dirty).toBe(true);
    f.user = "different-fixture-owner";
    await act(async () => tree!.update(<Screen />));
    expect(text()).not.toContain("Collect 1 summit"); expect(f.prevent.dirty).toBe(false);
    expect(f.legacy.saveMany).not.toHaveBeenCalled();
  });
  it("withdraws local consent with main participation, never retaining it implicitly", async () => {
    f.board = { ...f.board, optIn: true, localOptIn: true, coarseRegion: "GB-WLS" };
    await mount(<LegacyLeaderboard ownerId="fixture-owner" defaultName="Walker" />);
    await press("legacy-lb-settings-toggle");
    const toggle = tree!.root.findAll(n => n.type === "Switch" && n.props.testID === "legacy-leaderboard-optin")[0];
    await act(async () => toggle.props.onValueChange(false));
    expect(f.mutate.mock.calls[0][0].data).toMatchObject({ optIn: false, localOptIn: false, coarseRegion: null });
  });
});
