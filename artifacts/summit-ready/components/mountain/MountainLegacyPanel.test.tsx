import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Alert } from "react-native";
vi.mock("@/constants/tokens", () => import("../../constants/tokens"));
const f = vi.hoisted(() => ({ userId: "user_a" as string | null, legacy: null as any, push: vi.fn(), uuid: 0 }));
vi.mock("react-native", () => ({
  Alert: { alert: vi.fn() }, KeyboardAvoidingView: "KAV", Modal: "Modal", Platform: { OS: "ios", select: (v: any) => v.ios ?? v.default },
  Pressable: "Pressable", ScrollView: "ScrollView", Text: "Text", View: "View",
  StyleSheet: { create: (v: any) => v, absoluteFill: {}, hairlineWidth: 1 },
}));
vi.mock("expo-router", () => ({ router: { push: f.push } }));
vi.mock("@clerk/expo", () => ({ useAuth: () => ({ userId: f.userId, isLoaded: true }) }));
vi.mock("expo-crypto", () => ({ randomUUID: () => `00000000-0000-4000-8000-00000000000${++f.uuid}` }));
vi.mock("react-native-safe-area-context", () => ({ useSafeAreaInsets: () => ({ bottom: 20 }) }));
vi.mock("lucide-react-native", () => Object.fromEntries(
  ["Check", "ChevronDown", "ChevronUp", "Lock", "Plus", "X"].map(k => [k, k])));
vi.mock("@/hooks/useMountainLegacy", () => ({ useMountainLegacy: () => f.legacy }));
vi.mock("@/components/legacy/LegacySync", () => ({ LegacyPhotoProvider: ({ children }: any) => children }));
vi.mock("@/components/legacy/SummitDetail", () => ({ SummitDetail: "SummitDetail" }));
vi.mock("@/components/legacy/AscentForm", () => ({ AscentForm: "AscentForm" }));
vi.mock("@/components/legacy/legacyModel", () => ({
  ascentTimeline: (outings: any[]) => outings.map(o => ({ peaks: o.peaks, date: o.date })),
  formatLegacyDate: () => "Date unknown",
}));
vi.mock("@/utils/legacyMountainIntegration", () => import("../../utils/legacyMountainIntegration"));
import { MountainLegacyPanel } from "./MountainLegacyPanel";

const ID = "11111111-1111-4111-8111-111111111111";
const peak = { id: ID, name: "Helvellyn", elevationM: 950, country: "GB", region: "Lake District",
  latitude: 54.5, longitude: -3, classificationCodes: [] };
function legacy(outings: any[] = []) {
  return { ready: true, error: null, outings, gps: [], stats: { peaks: outings.length ? [{ ...peak, ascents: outings.length }] : [] },
    save: vi.fn(async () => {}), remove: vi.fn(), merge: vi.fn(), linkGps: vi.fn(), routeEstimates: vi.fn(), photoUri: vi.fn() };
}
function render() {
  let r!: TestRenderer.ReactTestRenderer;
  act(() => { r = TestRenderer.create(<MountainLegacyPanel peak={peak} />); });
  return r;
}
beforeEach(() => { (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true; f.userId = "user_a"; f.legacy = legacy(); f.push.mockReset(); });

describe("MountainLegacyPanel", () => {
  it("signed out is private, offers sign-in and never saves", () => {
    f.userId = null;
    const r = render();
    act(() => r.root.findByProps({ testID: "legacy-sign-in" }).props.onPress());
    expect(f.push).toHaveBeenCalledWith("/(auth)/sign-in");
    expect(f.legacy.save).not.toHaveBeenCalled();
  });
  it("disables saving until history is ready", () => {
    f.legacy = { ...legacy(), ready: false };
    const r = render();
    expect(r.root.findByProps({ testID: "legacy-climbed" }).props.disabled).toBe(true);
  });
  it("saves a first unknown-date visit in two taps with one stable id", async () => {
    const r = render();
    act(() => r.root.findByProps({ testID: "legacy-climbed" }).props.onPress());
    const confirm = r.root.findByProps({ testID: "legacy-confirm" });
    await act(async () => { confirm.props.onPress(); confirm.props.onPress(); });
    expect(f.legacy.save).toHaveBeenCalledTimes(1);
    const saved = f.legacy.save.mock.calls[0][0];
    expect(saved.date).toEqual({ precision: "unknown" });
    expect(saved.gain).toEqual({ source: "unknown" });
  });
  it("keeps the sheet open on failure and retries with the same id", async () => {
    f.legacy.save = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(undefined);
    const r = render();
    act(() => r.root.findByProps({ testID: "legacy-climbed" }).props.onPress());
    await act(async () => { r.root.findByProps({ testID: "legacy-confirm" }).props.onPress(); });
    expect(r.root.findByType("Modal" as any).props.visible).toBe(true);
    await act(async () => { r.root.findByProps({ testID: "legacy-confirm" }).props.onPress(); });
    expect(f.legacy.save.mock.calls[0][0].id).toBe(f.legacy.save.mock.calls[1][0].id);
    expect(f.legacy.save.mock.calls[0][0]).toEqual(f.legacy.save.mock.calls[1][0]);
    expect(r.root.findByType("Modal" as any).props.visible).toBe(false);
  });
  it("collected state shows Summited and add-another, no toggle-off", () => {
    f.legacy = legacy([{ peaks: [peak], date: { precision: "unknown" } }]);
    const r = render();
    expect(JSON.stringify(r.toJSON())).toContain("Summited");
    expect(r.root.findAllByProps({ testID: "legacy-add-another" })).toHaveLength(1);
    expect(r.root.findAllByProps({ testID: "legacy-climbed" })).toHaveLength(0);
  });
  it("intentional repeat visits use distinct operation ids without a destructive toggle", async () => {
    const r = render();
    for (let i = 0; i < 2; i++) {
      act(() => r.root.findByProps({ testID: "legacy-climbed" }).props.onPress());
      await act(async () => { r.root.findByProps({ testID: "legacy-confirm" }).props.onPress(); });
    }
    const calls = f.legacy.save.mock.calls;
    expect(calls).toHaveLength(2);
    expect(calls[0][0].id).not.toBe(calls[1][0].id);
    expect(calls.every(([o]: any[]) => o.gain.source === "unknown" && o.peaks[0].elevationM === 950)).toBe(true);
  });
  it("ignores stale confirmation after logout or account change", async () => {
    const r = render();
    act(() => r.root.findByProps({ testID: "legacy-climbed" }).props.onPress());
    const staleConfirm = r.root.findByProps({ testID: "legacy-confirm" }).props.onPress;
    const previous = f.legacy.save;
    f.userId = "user_b"; f.legacy = legacy();
    act(() => r.update(<MountainLegacyPanel peak={peak} />));
    await act(async () => staleConfirm());
    expect(previous).not.toHaveBeenCalled();
    expect(f.legacy.save).not.toHaveBeenCalled();
    expect(r.root.findByType("Modal" as any).props.visible).toBe(false);
    f.userId = null;
    act(() => r.update(<MountainLegacyPanel peak={peak} />));
    expect(r.root.findAllByType("Modal" as any)).toHaveLength(0);
  });
  it("does not close a new account's sheet when an old account's save finishes", async () => {
    let finish!: () => void;
    f.legacy.save = vi.fn(() => new Promise<void>(r => { finish = r; }));
    const r = render();
    act(() => r.root.findByProps({ testID: "legacy-climbed" }).props.onPress());
    act(() => r.root.findByProps({ testID: "legacy-confirm" }).props.onPress());
    f.userId = "user_b"; f.legacy = legacy();
    act(() => r.update(<MountainLegacyPanel peak={peak} />));
    act(() => r.root.findByProps({ testID: "legacy-climbed" }).props.onPress());
    await act(async () => finish());
    expect(r.root.findByType("Modal" as any).props.visible).toBe(true);
    expect(f.legacy.save).not.toHaveBeenCalled();
  });
  it("filters an exact outing within the owner's existing inline history", () => {
    f.legacy = legacy([{ peaks: [peak], date: { precision: "unknown" } }]);
    const r = render();
    act(() => r.update(<MountainLegacyPanel peak={peak} initialOutingId="owned-outing" />));
    expect(r.root.findByType("SummitDetail" as any).props).toMatchObject({ embedded: true, outingId: "owned-outing" });
  });
  it("preselects the canonical summit in detailed logging and guards unsaved cancellation", () => {
    const r = render();
    act(() => r.root.findByProps({ testID: "legacy-climbed" }).props.onPress());
    act(() => r.root.findByProps({ testID: "legacy-add-details" }).props.onPress());
    const form = r.root.findByType("AscentForm" as any);
    expect(form.props).toMatchObject({ ownerId: "user_a", initialPeaks: [peak] });
    act(() => form.props.onDirtyChange(true));
    act(() => r.root.findByType("Modal" as any).props.onRequestClose());
    const call = vi.mocked(Alert.alert).mock.calls.at(-1)!;
    expect(call[0]).toBe("Discard this ascent?");
    expect(r.root.findByType("Modal" as any).props.visible).toBe(true);
    act(() => (call[2]!.find(b => b.text === "Discard") as any).onPress());
    expect(r.root.findByType("Modal" as any).props.visible).toBe(false);
  });
});
