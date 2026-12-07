import React, { createContext, useContext, useEffect } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { startupComponents } from "./firebaseStartupSource";

// Synthetic native/auth/navigation/storage boundaries. No Clerk session,
// Firebase transport, production provider or real credential is used here.
const f = vi.hoisted(() => ({
  state: "active",
  read: null as Promise<string | null> | null,
  store: new Map<string, string>(),
  listeners: new Set<(state: string) => void>(),
  focus: undefined as undefined | ((callback: () => void | (() => void)) => void),
  operations: [] as string[],
  sdk: {
    setAnalyticsCollectionEnabled: vi.fn(async (_value: boolean) => {}),
    setConsent: vi.fn(async (_value: unknown) => {}),
    resetAnalyticsData: vi.fn(async () => {}),
    logScreenView: vi.fn(async (_value: unknown) => {}),
    logEvent: vi.fn(async (_name: string, _value: unknown) => {}),
  },
}));
vi.mock("react-native", () => ({
  Platform: { OS: "android" },
  AppState: {
    get currentState() { return f.state; },
    addEventListener: (_name: string, callback: (state: string) => void) => {
      f.listeners.add(callback);
      return { remove: () => { f.listeners.delete(callback); } };
    },
  },
}));
vi.mock("expo-router", () => ({
  useFocusEffect: (callback: () => void | (() => void)) => f.focus!(callback),
}));
vi.mock("expo-constants", () => ({ default: { executionEnvironment: "standalone", appOwnership: null } }));
vi.mock("expo-crypto", () => ({ randomUUID: () => "synthetic-generation-only" }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: {
  getItem: async (key: string) => f.read ?? f.store.get(key) ?? null,
  setItem: async (key: string, value: string) => { f.store.set(key, value); },
  removeItem: async (key: string) => { f.store.delete(key); },
  multiRemove: async (keys: string[]) => { keys.forEach(key => f.store.delete(key)); },
} }));
vi.mock("@react-native-firebase/analytics", () => ({ default: () => f.sdk }));

type Auth = { isLoaded: boolean; userId: string | null; sessionId?: string; getToken: () => Promise<string | null> };
const getToken = async () => "synthetic-token-never-used";
const initialAuth: Auth = { isLoaded: true, userId: "synthetic_A", getToken };
const AuthContext = createContext<Auth>(initialAuth);
const NavigationContext = createContext("subscription");
const FocusContext = createContext(false);
const KEY = "summitready_privacy_choice_v1";
const saved = (analytics = true) => JSON.stringify({ version: 1, analytics, advertising: false });
const deferred = () => {
  let resolve!: () => void;
  const promise = new Promise<void>(done => { resolve = done; });
  return { promise, resolve };
};
let tree: ReactTestRenderer | undefined;
let auth: Auth;
let route: string;
let Root: React.ComponentType;
let privacy: typeof import("../lib/privacy");
let analytics: typeof import("../lib/analytics");
let registration: typeof import("../lib/registrationMeasurement");
const pass = ({ children }: React.PropsWithChildren) => React.createElement(React.Fragment, null, children);
const tokenGetter = vi.fn();
const useAuth = () => useContext(AuthContext);
function focus(callback: () => void | (() => void)) {
  const focused = useContext(FocusContext);
  useEffect(() => { if (focused) return callback(); }, [focused, callback]);
}
function renderRoot() {
  return React.createElement(AuthContext.Provider, { value: auth },
    React.createElement(NavigationContext.Provider, { value: route }, React.createElement(Root)));
}
async function update(nextAuth = auth, nextRoute = route) {
  auth = nextAuth; route = nextRoute;
  await act(async () => { tree!.update(renderRoot()); });
}
async function advance(ms = 800) {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms); });
}
async function lifecycle(state: string) {
  await act(async () => {
    f.state = state;
    [...f.listeners].forEach(callback => callback(state));
  });
}
async function boot(raw: string | null = saved(), initial: Auth = initialAuth) {
  if (raw !== null) f.store.set(KEY, raw);
  auth = initial; route = "subscription";
  analytics = await import("../lib/analytics");
  privacy = await import("../lib/privacy");
  registration = await import("../lib/registrationMeasurement");
  function Screen({ name }: { name: string }) {
    analytics.useScreenView(name);
    return React.createElement("synthetic-screen", { name });
  }
  function Screens() {
    const active = useContext(NavigationContext);
    // Keep all tabs mounted, as in the app; focus remains a mocked boundary.
    return React.createElement(React.Fragment, null,
      ...["subscription", "virtual_tab", "expedition_profile"].map(name =>
        React.createElement(FocusContext.Provider, { value: active === name, key: name },
          React.createElement(Screen, { name }))));
  }
  const bindings: Record<string, unknown> = {
    React, useState: React.useState, useRef: React.useRef, useEffect,
    useLayoutEffect: React.useLayoutEffect, useAuth, setAuthTokenGetter: tokenGetter,
    setUsageAnalyticsOwner: privacy.setUsageAnalyticsOwner,
    setRegistrationMeasurementOwner: registration.setRegistrationMeasurementOwner,
    logAppOpen: analytics.logAppOpen, logFirstOpenForReddit: analytics.logFirstOpenForReddit,
    privacySnapshot: privacy.privacySnapshot, privacyLoaded: privacy.privacyLoaded,
    subscribePrivacy: privacy.subscribePrivacy, savePrivacyChoice: privacy.savePrivacyChoice,
    initialiseNativePrivacy: privacy.initialiseNativePrivacy,
    Platform: { OS: "android" }, setTimeout, clearTimeout,
    useFonts: () => [true, null], SplashScreen: { hideAsync: vi.fn() },
    Inter_400Regular: "synthetic-font", Inter_500Medium: "synthetic-font",
    Inter_600SemiBold: "synthetic-font", Inter_700Bold: "synthetic-font",
    publishableKey: "synthetic-public-placeholder", clerkTokenCache: {},
    queryClient: {}, RootLayoutNav: Screens, SyncOutboxBridge: () => null,
    OfflineMapLifecycle: () => null, SharingDefaults: () => null,
    MeasurementTestStatus: () => null, styles: {}, ls: {}, T: { bgGrad: [] },
    LinearGradient: "loading", Image: "image", ActivityIndicator: "spinner",
    Text: "text", View: "view", Switch: "switch", Pressable: "button",
    ScrollView: pass,
    Modal: ({ visible, children }: { visible: boolean; children?: React.ReactNode }) => visible ? children : null,
    require: () => "synthetic-logo",
    scheduleClerkStartupFallback: (slow: () => void, timeout: () => void) => {
      const a = setTimeout(slow, 8000), b = setTimeout(timeout, 30000);
      return () => { clearTimeout(a); clearTimeout(b); };
    },
  };
  // Not executed: unrelated product providers, native advertising gates,
  // offline recording, purchases, fonts, map/outbox network and Clerk itself.
  for (const name of ["ClerkProvider", "OfflineRecordingGate", "SafeAreaProvider",
    "QueryClientProvider", "SubscriptionProvider", "GestureHandlerRootView",
    "KeyboardProvider", "UserSwitchGuard", "AppProvider", "ChallengesProvider",
    "Stage8Provider", "AppsFlyerPreparationGate", "OpenAIMeasurementGate"]) bindings[name] = pass;
  Root = startupComponents(bindings).RootApp;
  await act(async () => { tree = create(renderRoot()); });
}
const screens = () => f.sdk.logScreenView.mock.calls.map(([payload]) =>
  (payload as { screen_name: string }).screen_name);

beforeEach(() => {
  vi.resetModules(); vi.clearAllMocks(); vi.useFakeTimers();
  vi.stubEnv("EXPO_PUBLIC_BUILD_VARIANT", "measurement-internal");
  vi.stubEnv("EXPO_PUBLIC_SCREEN_DIAGNOSTICS", "true");
  f.store.clear(); f.listeners.clear(); f.read = null; f.state = "active"; f.focus = focus;
  f.operations = [];
  f.sdk.setAnalyticsCollectionEnabled.mockReset().mockImplementation(async enabled => {
    f.operations.push(`collection:${enabled}`);
  });
  f.sdk.setConsent.mockReset().mockImplementation(async () => { f.operations.push("consent"); });
  f.sdk.resetAnalyticsData.mockReset().mockImplementation(async () => { f.operations.push("reset"); });
  f.sdk.logScreenView.mockReset().mockImplementation(async () => { f.operations.push("screen"); });
  f.sdk.logEvent.mockReset().mockImplementation(async name => { f.operations.push(`event:${name}`); });
  vi.stubGlobal("fetch", vi.fn(() => { throw new Error("Network forbidden in startup test"); }));
  vi.spyOn(console, "warn").mockImplementation(() => {});
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(async () => {
  if (tree) await act(async () => { tree!.unmount(); });
  tree = undefined;
  expect(fetch).not.toHaveBeenCalled();
  for (const [consent] of f.sdk.setConsent.mock.calls) expect(consent).toMatchObject({
    ad_storage: false, ad_user_data: false, ad_personalization: false,
  });
  vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals();
});

describe("actual root declarations with synthetic retained auth and native boundaries", () => {
  it("binds the pre-registration choice through actual AuthBridge without losing consented signup usage", async () => {
    await boot(saved(), { isLoaded: true, userId: null, getToken });
    registration.chooseRegistrationMeasurement(true, false);
    const chosenAt = registration.registrationMeasurementSnapshot()!.choiceAt;
    const completeRegistration = registration.prepareRegistrationMeasurement();
    const completeUsage = analytics.prepareAuthenticationUsage("synthetic-activated-session");
    const completed = completeUsage("sign_up", "google").then(() =>
      completeRegistration("sign_up", "synthetic-activated-session"));
    await update({ isLoaded: true, userId: "user_A", sessionId: "synthetic-activated-session", getToken });
    expect(await completed).toBe(true);
    expect(f.sdk.logEvent).toHaveBeenCalledExactlyOnceWith("sign_up", { method: "google" });
    expect(privacy.privacySnapshot()?.appsFlyer).toMatchObject({ owner: "user_A", allowed: true, choiceAt: chosenAt });
    expect(privacy.privacySnapshot()?.redditAppsFlyer?.allowed).toBe(false);
  });
  it.each(["sign_up", "login"] as const)("hands off successful %s through the actual AuthBridge transition", async event => {
    await boot(saved(), { isLoaded: true, userId: null, getToken });
    const complete = analytics.prepareAuthenticationUsage("synthetic-activated-session");
    // Successful finalize may resolve before the bridge's next React commit.
    const pending = complete(event, "google");
    await update({ isLoaded: true, userId: "synthetic_A", sessionId: "synthetic-activated-session", getToken });
    expect(await pending).toBe(true);
    expect(f.sdk.logEvent).toHaveBeenCalledWith(event, { method: "google" });
    expect(f.operations.indexOf("reset")).toBeLessThan(f.operations.indexOf(`event:${event}`));
  });
  it("starts with retained login and saved consent, navigates and resumes without sign-in or reset", async () => {
    await boot(); await advance();
    await update(auth, "virtual_tab"); await update(auth, "expedition_profile");
    await lifecycle("background"); await lifecycle("active");
    expect(screens()).toEqual(["subscription", "virtual_tab", "expedition_profile", "expedition_profile"]);
    expect(f.sdk.resetAnalyticsData).not.toHaveBeenCalled();
    expect(f.sdk.logEvent.mock.calls.map(([name]) => name)).toEqual(["app_ready"]);
    expect(f.operations.indexOf("collection:true")).toBeLessThan(f.operations.indexOf("screen"));
  });
  it("waits for original stored consent while retained authentication restores", async () => {
    let resolve!: (value: string | null) => void;
    f.read = new Promise(done => { resolve = done; });
    await boot(null, { ...initialAuth, isLoaded: false, userId: null });
    await advance();
    expect(screens()).toEqual([]);
    await update(initialAuth);
    expect(screens()).toEqual([]);
    await act(async () => { resolve(saved()); });
    await advance();
    expect(screens()).toEqual(["subscription"]);
    expect(f.sdk.resetAnalyticsData).not.toHaveBeenCalled();
  });
  it("restores login after consent has already loaded without requiring a new authentication action", async () => {
    await boot(saved(), { ...initialAuth, isLoaded: false, userId: null });
    await privacy.privacyReady;
    await update(initialAuth); await advance();
    expect(screens()).toEqual(["subscription"]);
    expect(f.sdk.setAnalyticsCollectionEnabled).toHaveBeenLastCalledWith(true);
    expect(f.sdk.resetAnalyticsData).not.toHaveBeenCalled();
  });
  it("does not reset or repeat a screen on same-user token-getter refresh and ordinary redraw", async () => {
    await boot(); await advance();
    const initial = [...f.operations];
    await update({ ...auth, getToken: async () => "synthetic-refreshed-token" });
    await update({ ...auth });
    expect(f.operations).toEqual(initial);
    expect(f.sdk.resetAnalyticsData).not.toHaveBeenCalled();
  });
  it("cold restarts with the same retained login and stored grant without resetting the anonymous instance", async () => {
    await boot(); await advance();
    await act(async () => { tree!.unmount(); }); tree = undefined;
    const retainedChoice = f.store.get(KEY)!;
    vi.resetModules();
    await boot(retainedChoice); await advance();
    expect(screens()).toEqual(["subscription", "subscription"]);
    expect(f.sdk.logEvent.mock.calls.map(([name]) => name)).toEqual(["app_ready", "app_ready"]);
    expect(f.sdk.resetAnalyticsData).not.toHaveBeenCalled();
    expect(f.sdk.setAnalyticsCollectionEnabled.mock.calls.map(([enabled]) => enabled))
      .toEqual([false, true, false, true]);
  });
  it("treats a forced unresolved auth state as a privacy fence, not as an ordinary same-user token refresh", async () => {
    await boot(); await advance();
    await update({ ...auth, isLoaded: false });
    expect(f.sdk.setAnalyticsCollectionEnabled).toHaveBeenLastCalledWith(false);
    await update(initialAuth); await advance();
    expect(f.sdk.resetAnalyticsData).toHaveBeenCalledTimes(2);
    expect(f.sdk.setAnalyticsCollectionEnabled).toHaveBeenLastCalledWith(true);
    await update(auth, "virtual_tab");
    expect(screens().at(-1)).toBe("virtual_tab");
    // We force isLoaded=false here. This does NOT establish that Clerk does
    // so during routine real-device token refresh, or justify removing fencing.
  });
  it("compares sign-out/sign-in with retained startup: resets are transitions, not an analytics prerequisite", async () => {
    await boot(); await advance();
    expect(screens()).toEqual(["subscription"]); // Already works before signing out.
    await update({ ...initialAuth, userId: null }); await advance();
    await update(initialAuth); await advance();
    expect(f.sdk.resetAnalyticsData).toHaveBeenCalledTimes(2);
    expect(f.sdk.setAnalyticsCollectionEnabled).toHaveBeenLastCalledWith(true);
    expect(privacy.privacySnapshot()?.analytics).toBe(true);
    await update(auth, "virtual_tab");
    expect(screens().at(-1)).toBe("virtual_tab");
  });
  it("holds a retained-session screen until native setup resolves, without resending on redraw", async () => {
    const setup = deferred();
    f.sdk.setConsent.mockImplementationOnce(async () => { await setup.promise; });
    await boot(); await advance();
    expect(screens()).toEqual([]);
    await update({ ...auth });
    await act(async () => { setup.resolve(); });
    expect(screens()).toEqual(["subscription"]);
    expect(f.sdk.resetAnalyticsData).not.toHaveBeenCalled();
  });
  it("drops a startup screen blurred during setup and dispatches only the resumed focused tab", async () => {
    const setup = deferred();
    f.sdk.setConsent.mockImplementationOnce(async () => { await setup.promise; });
    await boot();
    await lifecycle("background");
    await update(auth, "virtual_tab");
    await act(async () => { setup.resolve(); });
    expect(screens()).toEqual([]);
    await lifecycle("active");
    expect(screens()).toEqual(["virtual_tab"]);
    await lifecycle("active");
    expect(screens()).toEqual(["virtual_tab"]);
    expect(f.sdk.resetAnalyticsData).not.toHaveBeenCalled();
  });
  it("drops pre-reset pending work rather than reassigning it to a signed-out or new account", async () => {
    const setup = deferred();
    f.sdk.setConsent.mockImplementationOnce(async () => { await setup.promise; });
    await boot();
    await update({ ...initialAuth, userId: null }, "virtual_tab");
    await update({ ...initialAuth, userId: "synthetic_B" }, "expedition_profile");
    await act(async () => { setup.resolve(); });
    expect(screens()).not.toContain("subscription");
    expect(screens()).not.toContain("virtual_tab");
    expect(screens()).toEqual(["expedition_profile"]);
    expect(f.sdk.resetAnalyticsData).toHaveBeenCalled();
  });
  it("does not recall a native call already invoked when sign-out resets analytics", async () => {
    const handoff = deferred();
    f.sdk.logScreenView.mockImplementationOnce(async () => { await handoff.promise; });
    await boot();
    expect(screens()).toEqual(["subscription"]);
    await update({ ...initialAuth, userId: null }, "virtual_tab");
    await act(async () => { handoff.resolve(); });
    expect(screens().filter(name => name === "subscription")).toHaveLength(1);
    expect(f.sdk.resetAnalyticsData).toHaveBeenCalled();
    // SDK received the earlier invocation; a mock cannot prove whether native
    // reset discarded queued data or whether a provider had already received it.
  });
  it("blocks retained-session startup and navigation with saved denial", async () => {
    await boot(saved(false)); await advance();
    await update(auth, "virtual_tab"); await lifecycle("background"); await lifecycle("active");
    expect(screens()).toEqual([]);
    expect(f.sdk.logEvent).not.toHaveBeenCalled();
    expect(f.sdk.setAnalyticsCollectionEnabled).not.toHaveBeenCalledWith(true);
  });
  it("does not replay pre-consent screens or app_ready after a new grant", async () => {
    await boot(null); await advance();
    expect(screens()).toEqual([]);
    await act(async () => { await privacy.saveUsagePrivacyChoice(true); });
    await update({ ...auth });
    expect(screens()).toEqual([]);
    expect(f.sdk.logEvent).not.toHaveBeenCalled();
    await update(auth, "virtual_tab");
    expect(screens()).toEqual(["virtual_tab"]);
  });
  it("keeps withdrawal effective across navigation, sign-out/sign-in and a cold JS restart", async () => {
    await boot(); await advance();
    await act(async () => { await privacy.saveUsagePrivacyChoice(false); });
    const before = f.sdk.logScreenView.mock.calls.length;
    await update({ ...initialAuth, userId: null }, "virtual_tab");
    await update(initialAuth, "expedition_profile"); await advance();
    expect(f.sdk.logScreenView).toHaveBeenCalledTimes(before);
    await act(async () => { tree!.unmount(); }); tree = undefined;
    vi.resetModules();
    await boot(f.store.get(KEY)!); await advance();
    expect(f.sdk.logScreenView).toHaveBeenCalledTimes(before);
    expect(f.sdk.setAnalyticsCollectionEnabled).toHaveBeenLastCalledWith(false);
  });
  it("records setup failure and allows only a fresh eligible visit to retry", async () => {
    f.sdk.setConsent.mockRejectedValueOnce(new Error("synthetic setup failure"));
    await boot();
    expect(screens()).toEqual([]);
    const { usageDiagnostics } = await import("../lib/usageDiagnostics");
    expect(usageDiagnostics().lastFailure).toBe("screen_failed");
    await update(auth, "virtual_tab");
    expect(screens()).toEqual(["virtual_tab"]);
  });
  it("does not dispatch under a changed account until a failed mandatory reset succeeds on a new action", async () => {
    await boot(); await advance();
    f.sdk.resetAnalyticsData.mockRejectedValueOnce(new Error("synthetic reset failure"));
    await update({ ...initialAuth, userId: "synthetic_B" }, "virtual_tab");
    expect(screens()).toEqual(["subscription"]);
    expect(f.sdk.resetAnalyticsData).toHaveBeenCalledTimes(1);
    await update(auth, "expedition_profile");
    expect(f.sdk.resetAnalyticsData).toHaveBeenCalledTimes(2);
    expect(screens()).toEqual(["subscription", "expedition_profile"]);
  });
});
