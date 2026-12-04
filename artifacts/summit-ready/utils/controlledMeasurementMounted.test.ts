import React from "react";
import { act, create } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const f = vi.hoisted(() => ({
  platform: "android", installed: true, owner: "user_SYNTHETIC", session: "synthetic-session",
  privacy: { appsFlyer: undefined, redditAppsFlyer: undefined } as any,
  listeners: new Set<() => void>(), foreground: undefined as undefined | ((s: string) => void),
  native: vi.fn(), storage: vi.fn(), network: vi.fn(), hash: vi.fn(), proof: vi.fn(),
}));
vi.mock("@clerk/expo", () => ({ useAuth: () => ({
  userId: f.owner, sessionId: f.session, isLoaded: true, getToken: f.network,
}) }));
vi.mock("react-native", () => ({
  Platform: { get OS() { return f.platform; } },
  View: "view", Text: "text", Pressable: "button", Switch: "switch", StyleSheet: { create: (v: any) => v },
  AppState: { currentState: "active", addEventListener: (_event: string, cb: (s: string) => void) => {
    f.foreground = cb; return { remove() { f.foreground = undefined; } };
  } },
}));
vi.mock("@react-native-community/netinfo", () => ({ default: { addEventListener: f.network } }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: {
  getItem: f.storage, setItem: f.storage,
} }));
vi.mock("@/lib/nativeAnalyticsAvailable", () => ({ nativeAnalyticsAvailable: () => f.installed }));
vi.mock("@/lib/privacy", () => ({
  privacyReady: Promise.resolve(), privacySnapshot: () => f.privacy,
  privacyChoiceSettled: () => true,
  privacyDecisionRevision: () => 0,
  subscribePrivacy: (cb: () => void) => { f.listeners.add(cb); return () => f.listeners.delete(cb); },
}));
vi.mock("@/lib/appsFlyerAndroid", () => ({ loadAppsFlyerAndroid: f.native }));
vi.mock("@/utils/appsFlyerPolicy", () => import("./appsFlyerPolicy"));
vi.mock("@/lib/appsFlyerPreparation", () => import("../lib/appsFlyerPreparation"));
vi.mock("expo-application", () => ({ nativeBuildVersion: "synthetic-build", nativeApplicationVersion: "synthetic-version" }));
vi.mock("expo-constants", () => ({ default: { expoConfig: {} } }));
vi.mock("expo-crypto", () => ({ digestStringAsync: f.hash, CryptoDigestAlgorithm: { SHA256: "SHA256" } }));
vi.mock("expo-secure-store", () => ({ getItemAsync: f.proof }));
vi.mock("@/constants/theme", () => ({ T: {} }));
vi.mock("@/lib/measurementDiagnostics", () => ({
  measurementSourceDisabled: () => true, runMeasurementDiagnostics: async () => [],
}));
vi.mock("../lib/androidScreenDiagnostics", () => ({
  internalScreenDiagnosticsEnabled: () => false, androidScreenDiagnostics: () => ({}),
}));
vi.mock("../lib/registrationMeasurement", () => ({
  chooseRegistrationMeasurement: vi.fn(), clearRegistrationMeasurement: vi.fn(),
}));
import { AppsFlyerPreparationGate } from "../components/AppsFlyerPreparationGate";
import { MeasurementTestStatus } from "../components/MeasurementTestStatus";
import { controlledMeasurementDiagnostics } from "../lib/controlledMeasurementRuntime";
let tree: ReturnType<typeof create> | undefined;
beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  vi.stubEnv("EXPO_PUBLIC_BUILD_VARIANT", "measurement-internal");
  vi.stubEnv("EXPO_PUBLIC_CONTROLLED_MEASUREMENT_TEST", "true");
  f.platform = "android"; f.installed = true;
  f.owner = "user_SYNTHETIC"; f.session = "synthetic-session"; f.privacy = {};
  for (const spy of [f.native, f.storage, f.network, f.hash, f.proof]) spy.mockClear();
});
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined; vi.useRealTimers(); vi.unstubAllEnvs();
});
async function mount() {
  await act(async () => {
    tree = create(React.createElement(AppsFlyerPreparationGate, null,
      React.createElement(MeasurementTestStatus)));
  });
}
function untouched() {
  for (const spy of [f.native, f.storage, f.network, f.hash, f.proof]) expect(spy).not.toHaveBeenCalled();
}
describe("actual mounted internal observer and diagnostic panel, no transports", () => {
  it("shows explicitly simulated counters, zero SDK attempts and NOT TESTED receipt", async () => {
    await mount();
    expect(tree!.root.findAllByProps({ testID: "controlled-measurement-diagnostics" })).toHaveLength(1);
    await act(async () => tree!.root.findByProps({ testID: "run-measurement-checks" }).props.onPress());
    expect(controlledMeasurementDiagnostics()).toMatchObject({
      enrollmentCount: 0, simulatedChecks: 2, simulatedEligible: 0, simulatedBlocked: 2,
      lastBlock: "not_enrolled", sdkAttempts: 0, providerReceipt: "not_tested",
    });
    const output = JSON.stringify(tree!.toJSON());
    expect(output).toContain("NOT TESTED");
    expect(output).not.toContain("user_SYNTHETIC"); expect(output).not.toContain("synthetic-session");
    untouched();
  });
  it.each(["production", "preview", "development"])("ordinary %s does not mount or expose test controls", async variant => {
    vi.stubEnv("EXPO_PUBLIC_BUILD_VARIANT", variant);
    await mount();
    expect(tree!.root.findAllByProps({ testID: "controlled-measurement-diagnostics" })).toHaveLength(0);
    expect(controlledMeasurementDiagnostics()).toBeNull(); expect(f.listeners.size).toBe(0);
    untouched();
  });
  it.each(["ios", "web"])("%s remains unchanged even with both selectors", async platform => {
    f.platform = platform; await mount();
    expect(tree!.root.findAllByProps({ testID: "controlled-measurement-diagnostics" })).toHaveLength(0);
    expect(controlledMeasurementDiagnostics()).toBeNull(); untouched();
  });
  it("a normal measurement internal build without the NEW selector remains unchanged", async () => {
    vi.stubEnv("EXPO_PUBLIC_CONTROLLED_MEASUREMENT_TEST", "");
    await mount(); expect(controlledMeasurementDiagnostics()).toBeNull(); untouched();
  });
  it("Expo Go cannot activate this observer", async () => {
    f.installed = false; await mount();
    expect(controlledMeasurementDiagnostics()).toBeNull(); untouched();
  });
  it("privacy changes, background, expiry ticks, logout/account change and unmount never call transports", async () => {
    await mount();
    await act(async () => {
      f.privacy = { appsFlyer: { owner: f.owner, version: "appsflyer-openai-android-v1",
        allowed: true, generation: "synthetic-generation", choiceAt: Date.now() } };
      f.listeners.forEach(cb => cb());
      f.foreground?.("background");
      vi.advanceTimersByTime(1000);
      f.foreground?.("active");
    });
    f.owner = "user_OTHER"; f.session = "synthetic-other";
    await act(async () => tree!.update(React.createElement(AppsFlyerPreparationGate, null,
      React.createElement(MeasurementTestStatus))));
    f.owner = ""; f.session = "";
    await act(async () => tree!.update(React.createElement(AppsFlyerPreparationGate, null,
      React.createElement(MeasurementTestStatus))));
    await act(async () => tree!.unmount()); tree = undefined;
    expect(controlledMeasurementDiagnostics()).toBeNull();
    expect(f.listeners.size).toBe(0); expect(vi.getTimerCount()).toBe(0); untouched();
  });
});
