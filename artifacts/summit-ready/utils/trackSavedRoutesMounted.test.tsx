/** Actual Track orchestration, synthetic owner/storage/map adapters. Not signed-in/native acceptance. */
import React, { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const f = vi.hoisted(() => ({
  owner: "navigation-fixture-a", params: {}, token: vi.fn(async () => null),
  list: vi.fn(), push: vi.fn(), handoff: vi.fn(async () => {}),
}));
vi.mock("react-native", () => ({
  View: "View", Text: "Text", Pressable: "Pressable", TouchableOpacity: "TouchableOpacity",
  ScrollView: "ScrollView", ActivityIndicator: "Loading",
  Modal: ({ visible, children }: any) => visible ? children : null,
  Platform: { OS: "web" }, Alert: { alert: vi.fn() },
  StyleSheet: { create: (s: any) => s, absoluteFillObject: {}, hairlineWidth: 1 },
}));
vi.mock("expo-router", () => ({
  router: { push: f.push, back: vi.fn() }, useLocalSearchParams: () => f.params,
  useFocusEffect: (fn: any) => React.useEffect(fn, [fn]),
}));
vi.mock("@clerk/expo", () => ({ useAuth: () => ({ userId: f.owner, isLoaded: true, getToken: f.token }) }));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ top: 20, bottom: 20 }) }));
vi.mock("lucide-react-native", () => Object.fromEntries(
  ["ChevronDown","ChevronLeft","ChevronRight","ChevronUp","Map","PencilLine","Play","Route","X"].map(n => [n, n])));
vi.mock("@/constants/theme", async () => import("../constants/theme"));
vi.mock("@/context/AppContext", () => ({ useApp: () => ({
  shellMode: "expedition", activeExpedition: null, activeExpeditionId: null,
  trainingPlan: null, completedPlanSessions: [],
}) }));
vi.mock("@/lib/revenuecat", () => ({ useSubscription: () => ({ access: { training: false, expeditions: false } }) }));
vi.mock("@/lib/analytics", () => ({ useScreenView: vi.fn() }));
vi.mock("@/hooks/useGpsStatus", () => ({ useGpsStatus: () => ({ state: "ready", accuracyM: 5 }) }));
vi.mock("@/hooks/useSummitTicks", () => ({ useSummitTicks: () => ({ ids: [], ready: true }) }));
vi.mock("@/components/LogHikeModal", () => ({ LogHikeModal: () => null }));
vi.mock("@/components/track/TrackMap", () => ({ TrackMap: () => null }));
vi.mock("@/utils/activeHikeSession", () => ({ readActiveHike: async () => null }));
vi.mock("@/utils/personalRouteHandoff", () => ({
  personalRouteHandoff: (owner: string, route: any) => ({ owner, route }), savePersonalRouteHandoff: f.handoff,
}));
vi.mock("@/utils/plannerDraftHandoff", () => ({ savePlannerDraft: vi.fn() }));
vi.mock("@/utils/gpsStatus", async () => import("./gpsStatus"));
vi.mock("@/utils/tabBarLayout", async () => import("./tabBarLayout"));
vi.mock("@/utils/trackContext", async () => import("./trackContext"));
vi.mock("@/utils/pendingHikeSelection", () => ({
  readPendingHikeSelection: async () => null, savePendingHikeSelection: async () => {},
  clearPendingHikeSelection: async () => {},
}));
vi.mock("@/utils/plannedRouteApi", () => ({
  listRoutes: f.list, describeRoute: (r: any) => `${r.lengthM / 1000} km`,
}));
vi.mock("@/utils/planGenerator", () => ({ getCurrentWeek: () => null }));
import { SharedTrackScreen } from "../components/SharedTrackScreen";

let tree: ReactTestRenderer;
const route = (name = "Synthetic planned walk") => ({
  id: name, name, lengthM: 4000, ascentM: 100, fullySnapped: true,
  geometry: [{ lat: 57, lng: -5 }, { lat: 57.01, lng: -5 }],
});
const content = () => JSON.stringify(tree.toJSON());
const button = (id: string) => tree.root.findAllByType("TouchableOpacity").find(n => n.props.testID === id)!;
const choice = (name: string) => tree.root.findAllByType("TouchableOpacity")
  .find(n => String(n.props.accessibilityLabel).startsWith(name))!;
async function options() {
  if (!button("track-sheet-toggle").props.accessibilityState.expanded)
    await act(async () => button("track-sheet-toggle").props.onPress());
}
async function mount() {
  await act(async () => { tree = create(<SharedTrackScreen />); });
  await options();
}
beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers(); vi.clearAllMocks(); f.owner = "navigation-fixture-a";
  f.list.mockResolvedValue({ ok: true, value: [route()] });
});
afterEach(async () => { if (tree) await act(async () => tree.unmount()); vi.clearAllTimers(); vi.useRealTimers(); });
describe("Track > Your saved routes actual behaviour", () => {
  it("opens planned routes without discovery/completed-history navigation, then follows the selected route", async () => {
    await mount();
    expect(f.list).not.toHaveBeenCalled();
    await act(async () => button("track-route-row").props.onPress());
    expect(f.list).toHaveBeenCalledWith(f.token);
    expect(content()).toContain("Your saved routes");
    await act(async () => choice("Synthetic planned walk").props.onPress());
    expect(f.push).not.toHaveBeenCalled();
    expect(f.handoff).not.toHaveBeenCalled();
    await act(async () => button("track-start-hike").props.onPress());
    expect(f.handoff).toHaveBeenCalledWith({ owner: f.owner, route: route() });
    expect(f.push).toHaveBeenCalledWith(expect.objectContaining({
      pathname: "/hike-tracking", params: expect.objectContaining({ plannedRouteId: route().id, autoStart: "1" }),
    }));
    expect(content()).not.toContain("CommunityRecordingLibrary");
  });
  it("keeps failure distinct from empty and retries through the real picker handler", async () => {
    f.list.mockResolvedValueOnce({ ok: false }).mockResolvedValueOnce({ ok: true, value: [] });
    await mount(); await act(async () => button("track-route-row").props.onPress());
    expect(content()).toContain("Saved routes could not be loaded");
    expect(content()).not.toContain("No saved routes yet");
    const retry = tree.root.findAllByType("Text").find(n => n.props.children === "Retry saved routes")!.parent!;
    await act(async () => retry.props.onPress());
    expect(content()).toContain("No saved routes yet");
    await act(async () => choice("Plan a route on the map").props.onPress());
    expect(f.push).toHaveBeenCalledWith("/route-planner");
  });
  it("discards the old account's late response when the actual keyed owner boundary remounts", async () => {
    let finish!: (value: any) => void;
    f.list.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    await mount();
    await act(async () => { void button("track-route-row").props.onPress(); });
    f.owner = "navigation-fixture-b";
    await act(async () => tree.update(<SharedTrackScreen />));
    await act(async () => finish({ ok: true, value: [route("Private old account")] }));
    expect(content()).not.toContain("Private old account");
    await options();
    await act(async () => button("track-route-row").props.onPress());
    expect(content()).toContain("Synthetic planned walk");
  });
  it("retains the latest route inventory when overlapping loads resolve backwards", async () => {
    const finish: Array<(v: any) => void> = [];
    f.list.mockImplementation(() => new Promise(resolve => finish.push(resolve)));
    await mount();
    await act(async () => { void button("track-route-row").props.onPress(); });
    await act(async () => { void button("track-route-row").props.onPress(); });
    await act(async () => finish[1]({ ok: true, value: [route("Newest inventory")] }));
    await act(async () => finish[0]({ ok: true, value: [route("Outdated inventory")] }));
    expect(content()).toContain("Newest inventory");
    expect(content()).not.toContain("Outdated inventory");
  });
});
