import React from "react";
import { act, create } from "react-test-renderer";
import { afterEach, describe, expect, it, vi } from "vitest";
const f = vi.hoisted(() => ({
  owner: "user_A", release: true, snapshot: undefined as any,
  privacyListener: undefined as undefined | (() => void),
  networkListener: undefined as undefined | ((s: any) => void),
  reconcile: vi.fn(async (_context: any) => "blocked"),
  revoke: vi.fn(), getToken: vi.fn(async () => null),
  openai: vi.fn(async (..._args: any[]) => ({ status: "accepted" })),
  reddit: vi.fn(async (..._args: any[]) => ({ status: "accepted" })),
}));
vi.mock("@workspace/api-client-react", () => ({
  confirmAppsFlyerMeasurement: f.openai, confirmRedditMeasurement: f.reddit,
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
  privacyDecisionRevision: () => 0,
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
vi.mock("../lib/controlledTrialRuntime", () => ({
  setControlledTrialAuth: vi.fn(), existingControlledTrial: () => null,
}));
import { AppsFlyerPreparationGate } from "../components/AppsFlyerPreparationGate";
let tree: ReturnType<typeof create> | undefined;
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount()); tree = undefined;
  f.getToken.mockResolvedValue(null); f.openai.mockClear(); f.reddit.mockClear();
});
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
    // Prepared grant refresh may obtain a token; the synthetic getter returns
    // null, so no SDK/provider/API call occurs.
    expect(f.getToken).toHaveBeenCalledTimes(1);
  });
  it("a Reddit-only grant does not enter ChatGPT preparation", async () => {
    f.snapshot = { redditAppsFlyer: { ...grant(), version: "appsflyer-reddit-android-v1" } };
    f.reconcile.mockClear(); f.getToken.mockClear();
    await act(async () => { tree = create(React.createElement(AppsFlyerPreparationGate, null,
      React.createElement("normal-free-app"))); });
    await act(async () => f.networkListener!({ isConnected: true, isInternetReachable: true }));
    const context = f.reconcile.mock.calls.at(-1)![0];
    expect(context.choice.version).toBe("appsflyer-reddit-android-v1");
    expect(context.current()).toBe(true);
    expect(f.getToken).toHaveBeenCalledTimes(1);
  });
  it("mounted Reddit-only resume uses only the Reddit API and its own current version", async () => {
    f.snapshot = { redditAppsFlyer: { ...grant(), version: "appsflyer-reddit-android-v1" } };
    f.getToken.mockResolvedValue("synthetic-token" as never);
    await act(async () => { tree = create(React.createElement(AppsFlyerPreparationGate, null,
      React.createElement("normal-free-app"))); });
    await act(async () => f.networkListener!({ isConnected: true, isInternetReachable: true }));
    expect(f.openai).not.toHaveBeenCalled(); expect(f.reddit).toHaveBeenCalledTimes(1);
    expect(f.reddit.mock.calls[0][0]).toEqual({
      allowed: true, generation: f.snapshot.redditAppsFlyer.generation,
      choiceAt: f.snapshot.redditAppsFlyer.choiceAt, consentVersion: "appsflyer-reddit-android-v1",
    });
  });
});
