import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const f = vi.hoisted(() => ({
  list: vi.fn(), snapshot: vi.fn(), prepare: vi.fn(), net: vi.fn(),
  network: null as null | (() => void),
}));
vi.mock("react-native", () => ({
  AppState: { addEventListener: () => ({ remove() {} }) },
  Alert: { alert: vi.fn() }, Modal: "Modal", ScrollView: "ScrollView", View: "View", Text: "Text", TouchableOpacity: "Button",
  StyleSheet: { create: (s: any) => s },
}));
vi.mock("@react-native-community/netinfo", () => ({ default: {
  fetch: () => f.net(), addEventListener: (listener: () => void) => { f.network = listener; return () => {}; },
} }));
vi.mock("./OfflineRasterMap", () => ({ OfflineRasterMap: (props: any) => React.createElement("OfflineRenderer", props) }));
vi.mock("./offlineMapRuntime.native", () => ({
  offlinePacks: { list: (owner: string) => f.list(owner), remove: vi.fn(), clearOwner: vi.fn() },
  prepareOfflinePack: (...args: any[]) => f.prepare(...args),
}));
vi.mock("../../hooks/useOsDayMap.native", () => ({
  osDayMapStore: { snapshot: () => f.snapshot() }, clearOsDayMaps: vi.fn(),
}));
import { OfflineTrackMap } from "./OfflineTrackMap.native";
import { tilesForRoute, tileKey } from "../../utils/dayCache";
const route = [{ latitude: 54.55, longitude: -3.1 }, { latitude: 54.551, longitude: -3.101 }];
const pack = { id: "a".repeat(64), owner: "user_A", name: "Private A route", route, createdAt: Date.now(), state: "saved" };
let view: TestRenderer.ReactTestRenderer;
const props = (owner = "user_A") => ({ owner, name: "Synthetic", route, offline: false, recorded: [], position: null,
  children: React.createElement("OnlineMap") });
beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  f.list.mockReset().mockImplementation(async owner => owner === "user_A" ? [pack] : []);
  f.snapshot.mockReset().mockResolvedValue(new Map());
  f.prepare.mockReset().mockResolvedValue(pack);
  f.net.mockReset().mockResolvedValue({ isConnected: true, isInternetReachable: true });
});
afterEach(async () => { if (view) await act(async () => view.unmount()); });
async function mount() { await act(async () => { view = TestRenderer.create(<OfflineTrackMap {...props()} />); }); }
function button(text: string) {
  return view.root.findAllByType("Button").find(n =>
    n.findAllByType("Text").map(t => t.props.children).flat(3).join("").includes(text))!;
}
describe("actual offline download / navigation UI", () => {
  it("a filesystem revalidation error cannot retain a previous complete coverage claim", async () => {
    f.snapshot.mockResolvedValue(new Map(tilesForRoute(route).map(t =>
      [tileKey(t.z, t.x, t.y), { ...t, fetchedAt: Date.now(), bytes: 100 }])));
    await mount();
    expect(JSON.stringify(view.toJSON())).toContain("Map coverage complete");
    f.snapshot.mockRejectedValue(Error("synthetic filesystem failure"));
    await act(async () => { f.network?.(); });
    expect(JSON.stringify(view.toJSON())).not.toContain("Map coverage complete");
    expect(JSON.stringify(view.toJSON())).toContain("storage could not be read");
  });
  it("keeps normal online map as default and can select saved geometry without a network download", async () => {
    await mount();
    expect(view.root.findAllByType("OnlineMap")).toHaveLength(1);
    await act(async () => button("Use route in downloaded 2D").props.onPress());
    expect(view.root.findByType("OfflineRenderer").props.route).toEqual(route);
    expect(f.prepare).not.toHaveBeenCalled();
  });
  it("shows clear failure offline while mapless GPS entry remains independent", async () => {
    f.net.mockResolvedValue({ isConnected: false, isInternetReachable: false });
    await mount();
    await act(async () => button("Download selected route").props.onPress());
    expect(JSON.stringify(view.toJSON())).toContain("GPS can start without maps");
    expect(f.prepare).not.toHaveBeenCalled();
    expect(button("Continue — maps are optional").props.disabled).toBe(false);
  });
  it("allows closing the preflight panel during a slow download, with progress and cancellation", async () => {
    let finish: (value: any) => void = () => {};
    f.prepare.mockImplementation((_owner, _name, _route, progress) => {
      progress(0.4); return new Promise(resolve => { finish = resolve; });
    });
    await mount();
    await act(async () => { void button("Download selected route").props.onPress(); });
    expect(JSON.stringify(view.toJSON())).toContain("Downloading 40%");
    await act(async () => button("Cancel download").props.onPress());
    expect(f.prepare.mock.calls[0][4].aborted).toBe(true);
    await act(async () => finish(pack));
    expect(button("Continue — maps are optional").props.disabled).toBe(false);
  });
  it("account switch cancels an old download and cannot display A's delayed geometry as B", async () => {
    let finish: (value: any) => void = () => {};
    f.prepare.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
    await mount();
    await act(async () => { void button("Download selected route").props.onPress(); });
    await act(async () => view.update(<OfflineTrackMap {...props("user_B")} route={[]} offline />));
    expect(f.prepare.mock.calls[0][4].aborted).toBe(true);
    await act(async () => finish(pack));
    expect(view.root.findByType("OfflineRenderer").props.route).toEqual([]);
    expect(JSON.stringify(view.toJSON())).not.toContain("Private A route");
  });
});
