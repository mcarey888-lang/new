import React from "react";
import { act, create } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
const f = vi.hoisted(() => ({
  owner: "user_A", release: true, snapshot: undefined as any,
  privacyListener: undefined as undefined | (() => void),
  networkListener: undefined as undefined | ((s: any) => void),
  reconcile: vi.fn(async (_context: any) => "blocked"),
  revoke: vi.fn(), getToken: vi.fn(async () => null),
}));
vi.mock("@clerk/expo", () => ({ useAuth: () => ({
  userId: f.owner, isLoaded: true, getToken: f.getToken,
}) }));
vi.mock("react-native", () => ({ Platform: { OS: "android" },
  AppState: { addEventListener: () => ({ remove() {} }) } }));
vi.mock("@react-native-community/netinfo", () => ({ default: {
  addEventListener: (listener: any) => { f.networkListener = listener; return () => {}; },
} }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: {
  getItem: vi.fn(), setItem: vi.fn(),
} }));
vi.mock("@/lib/nativeAnalyticsAvailable", () => ({ nativeAnalyticsAvailable: () => true }));
vi.mock("@/lib/privacy", () => ({
  privacyReady: Promise.resolve(), privacySnapshot: () => f.snapshot,
  privacyChoiceSettled: () => true,
  subscribePrivacy: (listener: () => void) => { f.privacyListener = listener; return () => {}; },
}));
vi.mock("@/utils/appsFlyerPolicy", () => ({
  get APPSFLYER_RELEASE_VERIFIED() { return f.release; }, appsFlyerReadiness: {},
}));
vi.mock("@/lib/appsFlyerPreparation", () => ({
  createAppsFlyerPreparation: () => ({ reconcile: f.reconcile, revoke: f.revoke }),
}));
vi.mock("@/lib/appsFlyerDelivery", () => ({ requestAppsFlyerAuthorization: vi.fn() }));
vi.mock("@/lib/appsFlyerAndroid", () => ({ loadAppsFlyerAndroid: vi.fn() }));
import { AppsFlyerPreparationGate } from "../components/AppsFlyerPreparationGate";
let tree: ReturnType<typeof create> | undefined;
afterEach(async () => { if (tree) await act(async () => tree!.unmount()); tree = undefined; });
const grant = () => ({ version: "appsflyer-openai-android-v1", owner: "user_A",
  allowed: true, generation: "synthetic-consent-generation", choiceAt: Date.now() - 1000 });
describe("actual mounted preparation gate; controller mocked, no SDK/provider", () => {
  it("accepts an unchanged parsed copy and invalidates it on withdrawal/generation changes", async () => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    f.snapshot = { appsFlyer: grant() }; f.reconcile.mockClear(); f.getToken.mockClear();
    await act(async () => { tree = create(React.createElement(AppsFlyerPreparationGate, null,
      React.createElement("normal-free-app"))); });
    await act(async () => f.networkListener!({ isConnected: true, isInternetReachable: true }));
    const context = f.reconcile.mock.calls.at(-1)![0];
    expect(context.choice).not.toBe(f.snapshot.appsFlyer);
    expect(context.current()).toBe(true);
    f.snapshot = { appsFlyer: { ...f.snapshot.appsFlyer, allowed: false } };
    expect(context.current()).toBe(false);
    f.snapshot = { appsFlyer: grant() };
    f.snapshot.appsFlyer.generation = "synthetic-new-generation";
    expect(context.current()).toBe(false);
    expect(tree!.toJSON()).toEqual({ type: "normal-free-app", props: {}, children: null });
    expect(f.getToken).not.toHaveBeenCalled();
  });
  it("a Reddit-only grant does not enter ChatGPT preparation", async () => {
    f.snapshot = { redditAppsFlyer: { ...grant(), version: "appsflyer-reddit-android-v1" } };
    f.reconcile.mockClear(); f.getToken.mockClear();
    await act(async () => { tree = create(React.createElement(AppsFlyerPreparationGate, null,
      React.createElement("normal-free-app"))); });
    await act(async () => f.networkListener!({ isConnected: true, isInternetReachable: true }));
    const context = f.reconcile.mock.calls.at(-1)![0];
    expect(context.choice).toBeUndefined(); expect(context.current()).toBe(false);
    expect(f.getToken).not.toHaveBeenCalled();
  });
});
