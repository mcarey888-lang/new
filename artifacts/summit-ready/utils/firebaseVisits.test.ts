import React from "react";
import { act, create } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const f = vi.hoisted(() => ({
  focused: true, appState: "active" as string | null, platform: "android", preview: false,
  read: null as Promise<string | null> | null, failRead: false,
  listeners: new Set<(state: string) => void>(),
  store: new Map<string, string>(),
  sdk: {
    setConsent: vi.fn(async (_value: unknown) => {}),
    setAnalyticsCollectionEnabled: vi.fn(async (_value: boolean) => {}),
    resetAnalyticsData: vi.fn(async () => {}),
    logScreenView: vi.fn(async (_value: unknown) => {}),
    logEvent: vi.fn(async (_name: string, _value: unknown) => {}),
  },
}));
vi.mock("react-native", () => ({
  Platform: { get OS() { return f.platform; } },
  AppState: {
    get currentState() { return f.appState; },
    addEventListener: (_name: string, listener: (state: string) => void) => {
      f.listeners.add(listener);
      return { remove: () => f.listeners.delete(listener) };
    },
  },
}));
// Synthetic focus boundary; actual React hooks and app hook execute below.
// This is not a native navigator, installed Android app or provider test.
vi.mock("expo-router", () => ({
  useFocusEffect: (callback: () => void | (() => void)) => {
    React.useEffect(() => { if (f.focused) return callback(); }, [callback, f.focused]);
  },
}));
vi.mock("expo-constants", () => ({ default: {
  get executionEnvironment() { return f.preview ? "storeClient" : "standalone"; },
} }));
vi.mock("expo-crypto", () => ({ randomUUID: () => "synthetic-only" }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: {
  getItem: async (key: string) => {
    if (f.failRead) throw new Error("PRIVATE-CREDENTIAL-MARKER");
    return f.read ?? f.store.get(key) ?? null;
  },
  setItem: async (key: string, value: string) => { f.store.set(key, value); },
  removeItem: async (key: string) => { f.store.delete(key); },
  multiRemove: async (keys: string[]) => { keys.forEach(key => f.store.delete(key)); },
} }));
vi.mock("@react-native-firebase/analytics", () => ({ default: () => f.sdk }));
const KEY = "summitready_privacy_choice_v1";
const stored = (analytics: boolean) => JSON.stringify({ version: 1, analytics, advertising: false });
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}
let tree: ReturnType<typeof create> | undefined;
beforeEach(() => {
  vi.resetModules(); vi.clearAllMocks();
  vi.stubEnv("EXPO_PUBLIC_BUILD_VARIANT", "measurement-internal");
  vi.stubEnv("EXPO_PUBLIC_SCREEN_DIAGNOSTICS", "true");
  f.store.clear(); f.listeners.clear(); f.read = null; f.failRead = false;
  f.focused = true; f.appState = "active"; f.platform = "android"; f.preview = false;
  f.sdk.setConsent.mockReset().mockResolvedValue(undefined);
  f.sdk.setAnalyticsCollectionEnabled.mockReset().mockResolvedValue(undefined);
  f.sdk.resetAnalyticsData.mockReset().mockResolvedValue(undefined);
  f.sdk.logScreenView.mockReset().mockResolvedValue(undefined);
  f.sdk.logEvent.mockReset().mockResolvedValue(undefined);
  vi.stubGlobal("fetch", vi.fn(() => { throw new Error("No external traffic permitted"); }));
  vi.spyOn(console, "warn").mockImplementation(() => {});
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(async () => {
  if (tree) await act(async () => { tree!.unmount(); });
  tree = undefined;
  expect(fetch).not.toHaveBeenCalled();
  vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs();
});
async function mount(saved = true) {
  f.store.set(KEY, stored(saved));
  const analytics = await import("../lib/analytics");
  const privacy = await import("../lib/privacy");
  function Screen({ redraw = 0 }: { redraw?: number }) {
    analytics.useScreenView("subscription");
    return React.createElement("screen", { redraw });
  }
  await act(async () => { tree = create(React.createElement(Screen)); });
  return { analytics, privacy, Screen };
}
async function state(value: string) {
  await act(async () => {
    f.appState = value;
    [...f.listeners].forEach(listener => listener(value));
  });
}
describe("focused visit reporting with synthetic navigation/native boundaries", () => {
  it("distinguishes blocked attempts from SDK invocation and resolution without storing screen data", async () => {
    const { analytics, privacy } = await mount(false);
    const { androidScreenDiagnostics } = await import("../lib/androidScreenDiagnostics");
    expect(androidScreenDiagnostics()).toMatchObject({ focusIntervals: 1, attempted: 1,
      blocked: 1, sdkInvoked: 0, sdkResolved: 0, pending: 0,
      lastBlock: "consent_not_granted_or_unresolved" });
    await privacy.saveUsagePrivacyChoice(true);
    expect(androidScreenDiagnostics().attempted).toBe(1); // No replay on grant.
    await analytics.logScreenView("subscription");
    expect(androidScreenDiagnostics()).toMatchObject({ attempted: 2, blocked: 1,
      sdkInvoked: 1, sdkResolved: 1, failed: 0, pending: 0 });
    expect(JSON.stringify(androidScreenDiagnostics())).not.toContain("subscription");
  });
  it("distinguishes setup failure from uncertain native dispatch without retrying either screen", async () => {
    f.store.set(KEY, stored(true));
    f.sdk.setConsent.mockRejectedValueOnce(new Error("PRIVATE-CREDENTIAL-MARKER"));
    const { logScreenView } = await import("../lib/analytics");
    const { androidScreenDiagnostics } = await import("../lib/androidScreenDiagnostics");
    await logScreenView("subscription");
    expect(androidScreenDiagnostics()).toMatchObject({ attempted: 1, failed: 1,
      sdkInvoked: 0, pending: 0, lastFailureStage: "setup" });
    f.sdk.logScreenView.mockRejectedValueOnce(new Error("PRIVATE-CREDENTIAL-MARKER"));
    await logScreenView("subscription");
    expect(androidScreenDiagnostics()).toMatchObject({ attempted: 2, failed: 2,
      sdkInvoked: 1, sdkResolved: 0, pending: 0, lastFailureStage: "dispatch" });
    expect(JSON.stringify(androidScreenDiagnostics())).not.toContain("PRIVATE");
    expect(f.sdk.logScreenView).toHaveBeenCalledTimes(1);
  });
  it("exposes pending and permission-changed outcomes during withdrawal", async () => {
    f.store.set(KEY, stored(true));
    const setup = deferred<void>(); f.sdk.setConsent.mockImplementationOnce(() => setup.promise);
    const { logScreenView } = await import("../lib/analytics");
    const privacy = await import("../lib/privacy");
    const { androidScreenDiagnostics } = await import("../lib/androidScreenDiagnostics");
    const pending = logScreenView("subscription");
    await vi.waitFor(() => expect(f.sdk.setConsent).toHaveBeenCalledTimes(1));
    expect(androidScreenDiagnostics()).toMatchObject({ attempted: 1, pending: 1, sdkInvoked: 0 });
    const withdraw = privacy.saveUsagePrivacyChoice(false);
    await Promise.resolve();
    setup.resolve(); await Promise.all([pending, withdraw]);
    expect(androidScreenDiagnostics()).toMatchObject({ pending: 0, blocked: 1,
      lastBlock: "permission_changed", sdkInvoked: 0 });
  });
  it("does not change the iOS dispatch path or record Android diagnostics on iOS", async () => {
    f.platform = "ios";
    await mount();
    const { androidScreenDiagnostics } = await import("../lib/androidScreenDiagnostics");
    expect(f.sdk.logScreenView).toHaveBeenCalledExactlyOnceWith({ screen_name: "subscription", screen_class: "subscription" });
    expect(androidScreenDiagnostics()).toMatchObject({ focusIntervals: 0, attempted: 0, sdkInvoked: 0 });
  });
  it("labels a no-longer-current visit without initializing the SDK", async () => {
    f.platform = "android";
    // Direct obsolete visit cancels before storage or SDK work.
    const { logScreenView } = await import("../lib/analytics");
    await logScreenView("subscription", undefined, () => false);
    const { androidScreenDiagnostics } = await import("../lib/androidScreenDiagnostics");
    expect(androidScreenDiagnostics()).toMatchObject({ attempted: 1, blocked: 1,
      lastBlock: "visit_no_longer_current", pending: 0 });
    expect(f.sdk.setConsent).not.toHaveBeenCalled();
  });
  it("keeps internal diagnostics off in Expo Go without initializing Firebase", async () => {
    f.preview = true;
    await mount();
    const { androidScreenDiagnostics } = await import("../lib/androidScreenDiagnostics");
    expect(androidScreenDiagnostics()).toMatchObject({ attempted: 0, blocked: 0, pending: 0 });
    expect(f.sdk.setConsent).not.toHaveBeenCalled();
    expect(f.sdk.logScreenView).not.toHaveBeenCalled();
  });
  it("keeps ordinary release screen behavior but never accumulates diagnostic counters", async () => {
    vi.stubEnv("EXPO_PUBLIC_BUILD_VARIANT", "production");
    vi.stubEnv("EXPO_PUBLIC_SCREEN_DIAGNOSTICS", "false");
    const { analytics } = await mount();
    await analytics.logScreenView("subscription");
    const { androidScreenDiagnostics } = await import("../lib/androidScreenDiagnostics");
    expect(f.sdk.logScreenView).toHaveBeenCalledTimes(2);
    expect(androidScreenDiagnostics()).toMatchObject({ focusIntervals: 0, attempted: 0, pending: 0,
      blocked: 0, failed: 0, sdkInvoked: 0, sdkResolved: 0 });
  });
  it("accounts for a thrown visit guard before native setup, preserving its rejection", async () => {
    const { logScreenView } = await import("../lib/analytics");
    await expect(logScreenView("subscription", undefined, () => {
      throw new Error("PRIVATE-CREDENTIAL-MARKER");
    })).rejects.toThrow("PRIVATE-CREDENTIAL-MARKER");
    const { androidScreenDiagnostics } = await import("../lib/androidScreenDiagnostics");
    expect(androidScreenDiagnostics()).toMatchObject({ attempted: 1, failed: 1,
      pending: 0, sdkInvoked: 0, lastFailureStage: "eligibility" });
    expect(f.sdk.setConsent).not.toHaveBeenCalled();
    expect(JSON.stringify(androidScreenDiagnostics())).not.toContain("PRIVATE");
  });
  it("accounts for rejected permission lookup before native setup instead of leaving pending", async () => {
    const privacy = await import("../lib/privacy");
    vi.spyOn(privacy, "usagePermissionAtEvent").mockImplementationOnce(() => Promise.reject(new Error("synthetic eligibility failure")));
    const { logScreenView } = await import("../lib/analytics");
    await expect(logScreenView("subscription")).rejects.toThrow("synthetic eligibility failure");
    const { androidScreenDiagnostics } = await import("../lib/androidScreenDiagnostics");
    expect(androidScreenDiagnostics()).toMatchObject({ attempted: 1, failed: 1,
      pending: 0, sdkInvoked: 0, lastFailureStage: "eligibility" });
    expect(f.sdk.setConsent).not.toHaveBeenCalled();
  });
  it("counts fresh focus, not ordinary redraws or repeated active notifications", async () => {
    const { Screen } = await mount();
    expect(f.sdk.logScreenView).toHaveBeenCalledExactlyOnceWith({ screen_name: "subscription", screen_class: "subscription" });
    await act(async () => { tree!.update(React.createElement(Screen, { redraw: 1 })); });
    await state("active"); await state("active");
    expect(f.sdk.logScreenView).toHaveBeenCalledTimes(1);
  });
  it("counts returning to the same mounted tab, never a mounted background screen", async () => {
    f.focused = false;
    const { Screen } = await mount();
    expect(f.sdk.logScreenView).not.toHaveBeenCalled();
    f.focused = true;
    await act(async () => { tree!.update(React.createElement(Screen)); });
    f.focused = false;
    await act(async () => { tree!.update(React.createElement(Screen)); });
    f.focused = true;
    await act(async () => { tree!.update(React.createElement(Screen)); });
    expect(f.sdk.logScreenView).toHaveBeenCalledTimes(2);
    expect(f.listeners.size).toBe(1);
  });
  it("waits for active foreground and counts a resume once, not background transitions", async () => {
    f.appState = "background";
    await mount();
    expect(f.sdk.logScreenView).not.toHaveBeenCalled();
    await state("active"); await state("inactive"); await state("background");
    expect(f.sdk.logScreenView).toHaveBeenCalledTimes(1);
    await state("active"); await state("active");
    expect(f.sdk.logScreenView).toHaveBeenCalledTimes(2);
  });
  it.each(["blur", "background", "unmount"])("drops a pending startup view after %s", async kind => {
    const read = deferred<string | null>(); f.read = read.promise;
    const { Screen } = await mount();
    if (kind === "blur") {
      f.focused = false;
      await act(async () => { tree!.update(React.createElement(Screen)); });
    } else if (kind === "background") await state("background");
    else await act(async () => { tree!.unmount(); tree = undefined; });
    await act(async () => { read.resolve(stored(true)); });
    expect(f.sdk.logScreenView).not.toHaveBeenCalled();
  });
  it("does not replay a denied visit when consent is newly granted; next visit counts", async () => {
    const { privacy, Screen } = await mount(false);
    await act(async () => { await privacy.saveUsagePrivacyChoice(true); });
    expect(f.sdk.logScreenView).not.toHaveBeenCalled();
    f.focused = false;
    await act(async () => { tree!.update(React.createElement(Screen)); });
    f.focused = true;
    await act(async () => { tree!.update(React.createElement(Screen)); });
    expect(f.sdk.logScreenView).toHaveBeenCalledTimes(1);
  });
  it("does not retry a failed dispatch on redraw; a fresh visit may try once", async () => {
    f.sdk.logScreenView.mockRejectedValueOnce(new Error("PRIVATE-CREDENTIAL-MARKER"));
    const { Screen } = await mount();
    await act(async () => { tree!.update(React.createElement(Screen, { redraw: 1 })); });
    expect(f.sdk.logScreenView).toHaveBeenCalledTimes(1);
    f.focused = false;
    await act(async () => { tree!.update(React.createElement(Screen)); });
    f.focused = true;
    await act(async () => { tree!.update(React.createElement(Screen)); });
    expect(f.sdk.logScreenView).toHaveBeenCalledTimes(2);
    expect(console.warn).toHaveBeenCalledWith("[usage analytics] screen_failed");
    expect(JSON.stringify(vi.mocked(console.warn).mock.calls)).not.toContain("PRIVATE-CREDENTIAL");
  });
  it("cancels a pending backgrounded visit even if focus resumes before SDK setup completes", async () => {
    const setup = deferred<void>();
    f.sdk.setConsent.mockImplementationOnce(() => setup.promise);
    await mount();
    expect(f.listeners.size).toBe(1);
    expect(f.sdk.setConsent).toHaveBeenCalledTimes(1);
    await state("background"); await state("active");
    await act(async () => { setup.resolve(); });
    await vi.waitFor(() => expect(f.sdk.logScreenView).toHaveBeenCalledTimes(1));
  });
});
describe("saved-consent startup, withdrawal, accounts and bounded failure recovery", () => {
  it.each(["android", "ios"])("awaits original stored grant in %s before dispatching the current event once", async platform => {
    f.platform = platform;
    const read = deferred<string | null>(); f.read = read.promise;
    const analytics = await import("../lib/analytics");
    const pending = analytics.logAnalyticsEvent("membership_options_viewed");
    expect(f.sdk.logEvent).not.toHaveBeenCalled();
    read.resolve(stored(true)); await pending;
    expect(f.sdk.logEvent).toHaveBeenCalledExactlyOnceWith("membership_options_viewed", {});
    expect(f.sdk.setConsent).toHaveBeenLastCalledWith({
      analytics_storage: true, ad_storage: false, ad_user_data: false, ad_personalization: false,
    });
  });
  it.each([null, stored(false), "malformed"])("drops startup with absent/denied/invalid choice %# without native event setup", async raw => {
    const read = deferred<string | null>(); f.read = read.promise;
    const analytics = await import("../lib/analytics");
    const pending = analytics.logAnalyticsEvent("membership_options_viewed");
    read.resolve(raw); await pending;
    expect(f.sdk.logEvent).not.toHaveBeenCalled();
    expect(f.sdk.setConsent).not.toHaveBeenCalled();
  });
  it("does not authorize pre-grant work even when a save was requested during storage loading", async () => {
    const read = deferred<string | null>(); f.read = read.promise;
    const analytics = await import("../lib/analytics");
    const privacy = await import("../lib/privacy");
    const past = analytics.logAnalyticsEvent("paywall_viewed");
    const save = privacy.saveUsagePrivacyChoice(true);
    read.resolve(null); await Promise.all([past, save]);
    expect(f.sdk.logEvent).not.toHaveBeenCalled();
    await analytics.logAnalyticsEvent("membership_options_viewed");
    expect(f.sdk.logEvent).toHaveBeenCalledTimes(1);
  });
  it("fences consent revisions while startup storage is still pending", async () => {
    const read = deferred<string | null>(); f.read = read.promise;
    const analytics = await import("../lib/analytics");
    const privacy = await import("../lib/privacy");
    privacy.setUsageAnalyticsOwner("synthetic_A");
    const pending = analytics.logAnalyticsEvent("membership_options_viewed");
    privacy.setUsageAnalyticsOwner("synthetic_B");
    read.resolve(stored(true)); await pending;
    expect(f.sdk.logEvent).not.toHaveBeenCalled();
  });
  it("blocks events during save, after withdrawal and after cold restart of withdrawn choice", async () => {
    const { analytics, privacy } = await mount();
    const withdrawal = privacy.saveUsagePrivacyChoice(false);
    await Promise.resolve(); // enter save after its privacyReady await
    const pending = analytics.logAnalyticsEvent("membership_options_viewed");
    await Promise.all([pending, withdrawal]);
    await analytics.logAnalyticsEvent("paywall_viewed");
    expect(f.sdk.logEvent).not.toHaveBeenCalled();
    vi.resetModules();
    const restarted = await import("../lib/analytics");
    await restarted.logAnalyticsEvent("membership_options_viewed");
    expect(f.sdk.logEvent).not.toHaveBeenCalled();
  });
  it.each(["withdraw", "account", "signout", "unresolved"])("invalidates old pending work on %s, with no stale regrant", async kind => {
    f.store.set(KEY, stored(true));
    const privacy = await import("../lib/privacy"); await privacy.privacyReady;
    privacy.setUsageAnalyticsOwner("synthetic_A");
    const analytics = await import("../lib/analytics");
    const setup = deferred<void>();
    f.sdk.setConsent.mockImplementationOnce(() => setup.promise);
    const pending = analytics.logAnalyticsEvent("membership_options_viewed");
    await vi.waitFor(() => expect(f.sdk.setConsent).toHaveBeenCalled());
    let change: Promise<void> | undefined;
    if (kind === "withdraw") change = privacy.saveUsagePrivacyChoice(false);
    else privacy.setUsageAnalyticsOwner(kind === "account" ? "synthetic_B" : kind === "signout" ? null : undefined);
    await Promise.resolve(); setup.resolve();
    await pending; await change;
    expect(f.sdk.logEvent).not.toHaveBeenCalled();
    if (kind === "withdraw" || kind === "unresolved") {
      await analytics.logAnalyticsEvent("paywall_viewed");
      expect(f.sdk.logEvent).not.toHaveBeenCalled();
    } else {
      await analytics.logAnalyticsEvent("paywall_viewed");
      expect(f.sdk.resetAnalyticsData).toHaveBeenCalled();
      expect(f.sdk.logEvent).toHaveBeenCalledExactlyOnceWith("paywall_viewed", {});
    }
  });
  it("does not reuse an earlier SDK setup while an account reset is pending", async () => {
    const { analytics, privacy } = await mount();
    privacy.setUsageAnalyticsOwner("synthetic_A");
    const reset = deferred<void>(); f.sdk.resetAnalyticsData.mockImplementationOnce(() => reset.promise);
    privacy.setUsageAnalyticsOwner("synthetic_B");
    const pending = analytics.logAnalyticsEvent("membership_options_viewed");
    await vi.waitFor(() => expect(f.sdk.resetAnalyticsData).toHaveBeenCalled());
    expect(f.sdk.logEvent).not.toHaveBeenCalled();
    reset.resolve(); await pending;
    expect(f.sdk.logEvent).toHaveBeenCalledTimes(1);
  });
  it("retains a failed account reset as mandatory on the next setup attempt", async () => {
    const { analytics, privacy } = await mount();
    privacy.setUsageAnalyticsOwner("synthetic_A");
    f.sdk.resetAnalyticsData.mockRejectedValueOnce(new Error("PRIVATE-CREDENTIAL-MARKER"));
    privacy.setUsageAnalyticsOwner("synthetic_B");
    await analytics.logAnalyticsEvent("membership_options_viewed");
    expect(f.sdk.logEvent).not.toHaveBeenCalled();
    expect(f.sdk.resetAnalyticsData).toHaveBeenCalledTimes(1);
    await analytics.logAnalyticsEvent("paywall_viewed");
    expect(f.sdk.resetAnalyticsData).toHaveBeenCalledTimes(2);
    expect(f.sdk.logEvent).toHaveBeenCalledExactlyOnceWith("paywall_viewed", {});
  });
  it("retries native setup only on a new eligible action, never replays a failed event", async () => {
    f.store.set(KEY, stored(true));
    f.sdk.setConsent.mockRejectedValueOnce(new Error("PRIVATE-CREDENTIAL-MARKER"));
    const analytics = await import("../lib/analytics");
    await analytics.logAnalyticsEvent("membership_options_viewed");
    expect(f.sdk.logEvent).not.toHaveBeenCalled();
    await analytics.logAnalyticsEvent("paywall_viewed");
    expect(f.sdk.logEvent).toHaveBeenCalledExactlyOnceWith("paywall_viewed", {});
    const { usageDiagnostics } = await import("../lib/usageDiagnostics");
    expect(usageDiagnostics()).toMatchObject({ native: "ready", eventsHandedToSDK: 1, lastFailure: "event_failed" });
    expect(JSON.stringify(usageDiagnostics())).not.toContain("PRIVATE");
    expect(JSON.stringify(vi.mocked(console.warn).mock.calls)).not.toContain("PRIVATE");
  });
  it("fails closed with a bounded diagnostic on storage read failure", async () => {
    f.failRead = true;
    const analytics = await import("../lib/analytics");
    await analytics.logAnalyticsEvent("membership_options_viewed");
    expect(f.sdk.logEvent).not.toHaveBeenCalled();
    expect(console.warn).toHaveBeenCalledExactlyOnceWith("[usage analytics] consent_read_failed");
  });
  it("does not retry a dispatch rejected after SDK handoff; the next action is independent", async () => {
    f.store.set(KEY, stored(true));
    const analytics = await import("../lib/analytics");
    f.sdk.logEvent.mockRejectedValueOnce(new Error("PRIVATE-CREDENTIAL-MARKER"));
    await analytics.logAnalyticsEvent("membership_options_viewed");
    expect(f.sdk.logEvent).toHaveBeenCalledTimes(1);
    await analytics.logAnalyticsEvent("paywall_viewed");
    expect(f.sdk.logEvent.mock.calls.map(call => call[0])).toEqual(["membership_options_viewed", "paywall_viewed"]);
  });
});
