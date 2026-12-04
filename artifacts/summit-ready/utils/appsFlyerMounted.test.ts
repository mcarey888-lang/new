import React from "react";
import { act, create } from "react-test-renderer";
import { describe, it, expect, vi } from "vitest";
const f = vi.hoisted(() => ({ owner: "user_A", release: false, platform: "android", installed: true,
  network: vi.fn(), storage: vi.fn(), subscribe: vi.fn(), sdk: vi.fn() }));
vi.mock("@clerk/expo", () => ({ useAuth: () => ({ userId: f.owner, isLoaded: true }) }));
vi.mock("react-native", () => ({ Platform: { get OS() { return f.platform; } } }));
vi.mock("@react-native-community/netinfo", () => ({ default: { addEventListener: f.network } }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: f.storage, setItem: f.storage } }));
vi.mock("@/lib/nativeAnalyticsAvailable", () => ({ nativeAnalyticsAvailable: () => f.installed }));
vi.mock("@/lib/privacy", () => ({ privacyReady: Promise.resolve(), privacySnapshot: vi.fn(),
  privacyChoiceSettled: () => true, privacyDecisionRevision: () => 0, subscribePrivacy: f.subscribe }));
vi.mock("@/utils/appsFlyerPolicy", async () => ({ ...await import("./appsFlyerPolicy"),
  get APPSFLYER_RELEASE_VERIFIED() { return f.release; } }));
vi.mock("@/lib/appsFlyerPreparation", () => import("../lib/appsFlyerPreparation"));
vi.mock("@/lib/appsFlyerDelivery", () => import("../lib/appsFlyerDelivery"));
vi.mock("@/lib/appsFlyerAndroid", () => ({ loadAppsFlyerAndroid: f.sdk }));
vi.mock("react-native-appsflyer", () => { f.sdk(); throw new Error("Must not import native SDK"); });
vi.mock("../lib/controlledTrialRuntime", () => ({
  setControlledTrialAuth: vi.fn(), existingControlledTrial: () => null,
}));
import { AppsFlyerPreparationGate } from "../components/AppsFlyerPreparationGate";
describe("actual app preparation observer, no SDK/native/provider calls", () => {
  it("keeps sign-in/purchase content rendered with zero measurement side effects", async () => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    let tree: any;
    await act(async () => { tree = create(React.createElement(AppsFlyerPreparationGate, null,
      React.createElement("essential-sign-in-and-purchase-content"))); });
    expect(tree.toJSON().type).toBe("essential-sign-in-and-purchase-content");
    f.owner = "user_B";
    await act(async () => { tree.update(React.createElement(AppsFlyerPreparationGate, null,
      React.createElement("essential-sign-in-and-purchase-content"))); });
    await act(async () => tree.unmount());
    for (const spy of [f.network, f.storage, f.subscribe, f.sdk]) expect(spy).not.toHaveBeenCalled();
  });
  it.each(["ios", "web", "Expo Go"])("even a future release cannot observe storage/network or SDK in %s", async platform => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    f.release = true; f.platform = platform === "Expo Go" ? "android" : platform;
    f.installed = platform !== "Expo Go";
    for (const spy of [f.network, f.storage, f.subscribe, f.sdk]) spy.mockClear();
    let tree: any;
    try {
      await act(async () => { tree = create(React.createElement(AppsFlyerPreparationGate, null,
        React.createElement("essential-content"))); });
      expect(tree.toJSON().type).toBe("essential-content");
      await act(async () => tree.unmount());
      for (const spy of [f.network, f.storage, f.subscribe, f.sdk]) expect(spy).not.toHaveBeenCalled();
    } finally { f.release = false; f.platform = "android"; f.installed = true; }
  });
});
