import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("expo-router", () => ({ useFocusEffect: vi.fn() }));
const mock = vi.hoisted(() => ({
  platform: "android",
  executionEnvironment: "standalone",
  appOwnership: null as string | null,
  firebaseLoaded: vi.fn(),
  failWrite: false,
  store: new Map<string, string>(),
  sdk: {
    setAnalyticsCollectionEnabled: vi.fn(async (_enabled: boolean) => {}),
    setConsent: vi.fn(async (_settings: unknown) => {}),
    resetAnalyticsData: vi.fn(async () => {}),
    logEvent: vi.fn(async (_name: string, _params: unknown) => {}),
    logScreenView: vi.fn(async (_params: unknown) => {}),
  },
}));
vi.mock("react-native", () => ({ Platform: { get OS() { return mock.platform; } } }));
vi.mock("expo-constants", () => ({ default: {
  get executionEnvironment() { return mock.executionEnvironment; },
  get appOwnership() { return mock.appOwnership; },
} }));
vi.mock("expo-crypto", () => ({ randomUUID: () => "00000000-0000-4000-8000-000000000001" }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: {
  getItem: async (key: string) => mock.store.get(key) ?? null,
  setItem: async (key: string, value: string) => {
    if (mock.failWrite) throw new Error("Synthetic storage failure");
    mock.store.set(key, value);
  },
  removeItem: async (key: string) => { mock.store.delete(key); },
  multiRemove: async (keys: string[]) => keys.forEach(key => mock.store.delete(key)),
} }));
vi.mock("@react-native-firebase/analytics", () => {
  mock.firebaseLoaded();
  if (mock.executionEnvironment === "storeClient" || mock.appOwnership === "expo") {
    throw new Error("Native module RNFBAppModule not found");
  }
  return { default: () => mock.sdk };
});
beforeEach(() => {
  vi.resetModules(); vi.clearAllMocks(); mock.store.clear();
  mock.platform = "android"; mock.failWrite = false;
  mock.executionEnvironment = "standalone"; mock.appOwnership = null;
  vi.stubGlobal("__DEV__", false);
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true })));
});
describe("SDK and relay runtime consent (mock SDKs; no real measurement)", () => {
  it("recovers from an initial native setup rejection after a later successful save, without replaying the failed event", async () => {
    mock.store.set("summitready_privacy_choice_v1", JSON.stringify({ version: 1, analytics: true, advertising: false }));
    const privacy = await import("../lib/privacy"); await privacy.privacyReady;
    const analytics = await import("../lib/analytics");
    mock.sdk.setConsent.mockRejectedValueOnce(new Error("Synthetic transient SDK failure"));
    await analytics.logAnalyticsEvent("paywall_viewed", { tier: "pro" });
    expect(mock.sdk.logEvent).not.toHaveBeenCalled();
    await privacy.saveUsagePrivacyChoice(true);
    await analytics.logAnalyticsEvent("membership_options_viewed");
    expect(mock.sdk.logEvent).toHaveBeenCalledExactlyOnceWith("membership_options_viewed", {});
    expect(mock.sdk.setConsent).toHaveBeenLastCalledWith({
      analytics_storage: true, ad_storage: false, ad_user_data: false, ad_personalization: false,
    });
    expect(fetch).not.toHaveBeenCalled();
  });
  it("onboarding usage-only choices never widen or rewrite independent partner evidence", async () => {
    const privacy = await import("../lib/privacy");
    await privacy.savePrivacyChoice(false, false, false, "user_A", true, false);
    const previous = privacy.privacySnapshot();
    await privacy.saveUsagePrivacyChoice(true);
    expect(privacy.privacySnapshot()).toEqual({ ...previous, analytics: true });
    await privacy.saveUsagePrivacyChoice(false);
    expect(privacy.privacySnapshot()).toEqual(previous);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("early refusal permits no events and grants no advertising purpose, including after restart", async () => {
    const privacy = await import("../lib/privacy");
    await privacy.saveUsagePrivacyChoice(false);
    const analytics = await import("../lib/analytics");
    await analytics.logAnalyticsEvent("membership_options_viewed");
    expect(mock.sdk.logEvent).not.toHaveBeenCalled();
    vi.resetModules();
    const restored = await import("../lib/privacy"); await restored.privacyReady;
    expect(restored.privacySnapshot()).toMatchObject({ analytics: false, advertising: false });
    expect(restored.privacySnapshot()?.appsFlyer).toBeUndefined();
  });
  it("deduplicated client actions are not saved or replayed when observed before consent", async () => {
    const privacy = await import("../lib/privacy"); await privacy.privacyReady;
    const { onceMembershipAnalytics } = await import("../lib/membershipAnalytics");
    const emit = vi.fn(async () => true);
    await onceMembershipAnalytics("user_A", "client_action", "synthetic-identity", emit);
    await privacy.saveUsagePrivacyChoice(true);
    expect(emit).not.toHaveBeenCalled();
    await onceMembershipAnalytics("user_A", "client_action", "synthetic-identity", emit);
    await onceMembershipAnalytics("user_A", "client_action", "synthetic-identity", emit);
    expect(emit).toHaveBeenCalledTimes(1);
  });
  it("usage-only storage failure stays denied across restart", async () => {
    const privacy = await import("../lib/privacy");
    mock.failWrite = true;
    await expect(privacy.saveUsagePrivacyChoice(true)).rejects.toThrow();
    expect(privacy.captureUsagePermission()).toBeNull();
    vi.resetModules();
    const restored = await import("../lib/privacy"); await restored.privacyReady;
    expect(restored.captureUsagePermission()).toBeNull();
  });
  it("client commerce events expose only bounded action categories, never paid proof or raw content", async () => {
    const privacy = await import("../lib/privacy"); await privacy.saveUsagePrivacyChoice(true);
    const analytics = await import("../lib/analytics");
    await analytics.logAnalyticsEvent("paywall_purchase_failed", {
      tier: "pro", plan: "monthly", trigger: "private route", value: 19, currency: "GBP",
      email: "synthetic@example.test", error: "nested private failure",
    });
    expect(mock.sdk.logEvent).toHaveBeenLastCalledWith("paywall_purchase_failed", { tier: "pro", plan: "monthly" });
    expect(fetch).not.toHaveBeenCalled();
  });
  it("new Reddit AppsFlyer consent is independent, owner-scoped and revoked offline across restart", async () => {
    const privacy = await import("../lib/privacy");
    await privacy.savePrivacyChoice(false, true, false, "user_A", true);
    expect(privacy.privacySnapshot()?.redditAppsFlyer).toBeUndefined();
    await privacy.savePrivacyChoice(false, false, false, "user_A", false, true);
    expect(privacy.privacySnapshot()?.redditAppsFlyer).toMatchObject({ owner: "user_A", allowed: true });
    expect(privacy.privacySnapshot()?.appsFlyer?.allowed).toBe(false);
    await privacy.savePrivacyChoice(false, false, false, "user_B", true, false);
    expect(privacy.privacySnapshot()?.redditAppsFlyer).toMatchObject({ owner: "user_B", allowed: false });
    await privacy.savePrivacyChoice(false, false, false, "user_B", true, true);
    await privacy.savePrivacyChoice(false, false);
    vi.resetModules();
    const restart = await import("../lib/privacy"); await restart.privacyReady;
    expect(restart.privacySnapshot()?.redditAppsFlyer).toMatchObject({ owner: "user_B", allowed: false });
    expect(restart.privacySnapshot()?.appsFlyer?.allowed).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("a failed new-purpose choice write fails closed without reviving a prior grant", async () => {
    const privacy = await import("../lib/privacy");
    await privacy.savePrivacyChoice(false, false, false, "user_A", false, true);
    mock.failWrite = true;
    await expect(privacy.savePrivacyChoice(false, false)).rejects.toThrow();
    expect(privacy.privacySnapshot()?.redditAppsFlyer?.allowed).toBe(false);
    expect(mock.store.has("summitready_privacy_choice_v1")).toBe(false);
  });
  it("usage milestones are opt-in only, bounded, separate from partner posts and do not replay", async () => {
    const privacy = await import("../lib/privacy"); await privacy.privacyReady;
    const analytics = await import("../lib/analytics");
    await analytics.logUsageMilestone("onboarding_step_viewed", { step: "welcome" });
    expect(mock.sdk.logEvent).not.toHaveBeenCalled();
    await privacy.savePrivacyChoice(true, false);
    await analytics.logUsageMilestone("route_selected", { surface: "explore", ...{ name: "private", coordinates: [1, 2] } });
    await analytics.logUsageMilestone("onboarding_completed", { step: "ready" });
    await analytics.logUsageMilestone("onboarding_skipped", { step: "bank" });
    await analytics.logWorkoutStarted({ workout_type: "private" });
    await analytics.logUsageMilestone("onboarding_step_viewed", { step: "private" });
    expect(mock.sdk.logEvent.mock.calls).toEqual([
      ["route_selected", { surface: "explore" }], ["onboarding_completed", { step: "ready" }],
      ["onboarding_skipped", { step: "bank" }], ["workout_started", { surface: "training" }],
    ]);
    await privacy.savePrivacyChoice(false, false);
    await analytics.logUsageMilestone("route_viewed", { surface: "community" });
    expect(mock.sdk.logEvent).toHaveBeenCalledTimes(4);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("withdraw/regrant fences an older event waiting for native privacy initialization", async () => {
    const privacy = await import("../lib/privacy");
    await privacy.savePrivacyChoice(true, false);
    const analytics = await import("../lib/analytics");
    let release!: () => void;
    const blocked = new Promise<void>(resolve => { release = resolve; });
    mock.sdk.setAnalyticsCollectionEnabled.mockImplementationOnce(async () => blocked);
    const old = analytics.logUsageMilestone("route_viewed", { surface: "explore" });
    // Let the native initialization enter the synthetic blocked SDK.
    await vi.waitFor(() => expect(mock.sdk.setAnalyticsCollectionEnabled).toHaveBeenCalledTimes(3));
    const revoke = privacy.savePrivacyChoice(false, false);
    await Promise.resolve();
    const regrant = privacy.savePrivacyChoice(true, false);
    await Promise.resolve();
    release();
    await Promise.all([old, revoke, regrant]);
    expect(mock.sdk.logEvent).not.toHaveBeenCalled();
  });
  it("client purchase completion is not a unique first-paid or attributed event", async () => {
    const privacy = await import("../lib/privacy");
    await privacy.savePrivacyChoice(true, false);
    const analytics = await import("../lib/analytics");
    await analytics.logSubscriptionStarted({ plan: "synthetic" });
    await analytics.logPurchase({ plan: "synthetic", value: 1, currency: "GBP" });
    expect(mock.sdk.logEvent.mock.calls.map(c => c[0])).toEqual(["subscription_purchase_completed", "purchase_completed"]);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("AppsFlyer needs a new explicit choice, independent from legacy analytics/Reddit/OpenAI", async () => {
    const privacy = await import("../lib/privacy");
    await privacy.savePrivacyChoice(true, true, true, "user_A");
    expect(privacy.privacySnapshot()?.appsFlyer).toBeUndefined();
    await privacy.savePrivacyChoice(false, false, false, "user_A", true);
    expect(privacy.privacySnapshot()?.appsFlyer).toMatchObject({
      version: "appsflyer-openai-android-v1", owner: "user_A", allowed: true,
    });
    expect(privacy.optionalAllowed("analytics")).toBe(false);
    expect(privacy.optionalAllowed("advertising")).toBe(false);
    expect(privacy.optionalAllowed("openai")).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("offline withdraw-all preserves denied AppsFlyer ordering and does not revive on restart", async () => {
    const privacy = await import("../lib/privacy");
    await privacy.savePrivacyChoice(false, false, false, "user_A", true);
    await privacy.savePrivacyChoice(false, false);
    expect(privacy.privacySnapshot()?.appsFlyer).toMatchObject({ owner: "user_A", allowed: false });
    vi.resetModules();
    const restart = await import("../lib/privacy"); await restart.privacyReady;
    expect(restart.privacySnapshot()?.appsFlyer?.allowed).toBe(false);
  });
  it("failed AppsFlyer consent persistence removes the old grant", async () => {
    const privacy = await import("../lib/privacy");
    await privacy.savePrivacyChoice(false, false, false, "user_A", true);
    mock.failWrite = true;
    await expect(privacy.savePrivacyChoice(false, false, false, "user_A", false)).rejects.toThrow();
    expect(privacy.privacySnapshot()?.appsFlyer?.allowed).toBe(false);
    expect(mock.store.has("summitready_privacy_choice_v1")).toBe(false);
  });
  it.each(["android", "ios"])("never imports Firebase in %s Expo Go, including after consent", async platform => {
    mock.platform = platform;
    mock.executionEnvironment = "storeClient";
    const privacy = await import("../lib/privacy");
    const analytics = await import("../lib/analytics");
    await privacy.initialiseNativePrivacy();
    await privacy.savePrivacyChoice(true, false);
    await analytics.logAnalyticsEvent("login", { method: "email" });
    await analytics.logScreenView("Basecamp");
    expect(await privacy.privacyErasureIdentifiers()).toEqual({});
    await privacy.savePrivacyChoice(false, false);
    expect(mock.firebaseLoaded).not.toHaveBeenCalled();
    expect(mock.sdk.logEvent).not.toHaveBeenCalled();
    expect(mock.sdk.logScreenView).not.toHaveBeenCalled();
    expect(privacy.optionalAllowed("analytics")).toBe(false);
  });
  it("recognises the legacy Expo Go ownership marker before importing Firebase", async () => {
    mock.appOwnership = "expo";
    const privacy = await import("../lib/privacy");
    await privacy.initialiseNativePrivacy();
    await privacy.savePrivacyChoice(true, false);
    const analytics = await import("../lib/analytics");
    await analytics.logAnalyticsEvent("login");
    expect(mock.firebaseLoaded).not.toHaveBeenCalled();
  });
  it("treats an upgraded install with malformed or absent consent as no consent", async () => {
    mock.store.set("summitready_privacy_choice_v1", '{"version":0,"analytics":true}');
    const privacy = await import("../lib/privacy");
    await privacy.initialiseNativePrivacy();
    expect(privacy.optionalAllowed("analytics")).toBe(false);
    expect(mock.sdk.setAnalyticsCollectionEnabled).not.toHaveBeenCalledWith(true);
  });
  it("does not resurrect an old grant if saving withdrawal fails", async () => {
    const privacy = await import("../lib/privacy");
    await privacy.savePrivacyChoice(true, true);
    mock.failWrite = true;
    await expect(privacy.savePrivacyChoice(false, false)).rejects.toThrow("Synthetic storage failure");
    expect(privacy.optionalAllowed("analytics")).toBe(false);
    expect(privacy.optionalAllowed("advertising")).toBe(false);
    expect(mock.store.has("summitready_privacy_choice_v1")).toBe(false);
    vi.resetModules();
    const restarted = await import("../lib/privacy");
    await restarted.privacyReady;
    expect(restarted.optionalAllowed("analytics")).toBe(false);
  });
  it("allows iOS analytics only after consent and never emits Reddit conversions", async () => {
    mock.platform = "ios";
    const privacy = await import("../lib/privacy");
    const analytics = await import("../lib/analytics");
    await analytics.logAnalyticsEvent("login");
    expect(mock.sdk.logEvent).not.toHaveBeenCalled();
    await privacy.savePrivacyChoice(true, true);
    await analytics.logAnalyticsEvent("login", { method: "google" });
    await analytics.logFirstOpenForReddit();
    expect(mock.sdk.logEvent).toHaveBeenCalledWith("login", { method: "google" });
    expect(fetch).not.toHaveBeenCalled();
  });
  it("does not initialise native measurement from the browser app", async () => {
    mock.platform = "web";
    const privacy = await import("../lib/privacy");
    const analytics = await import("../lib/analytics");
    await privacy.savePrivacyChoice(true, true);
    await analytics.logAnalyticsEvent("login");
    await analytics.logFirstOpenForReddit();
    expect(mock.sdk.setAnalyticsCollectionEnabled).not.toHaveBeenCalled();
    expect(mock.sdk.logEvent).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });
  it("drops optional events before any choice, including first_open", async () => {
    const analytics = await import("../lib/analytics");
    await analytics.logAnalyticsEvent("login", { method: "google" });
    await analytics.logFirstOpenForReddit();
    expect(mock.sdk.logEvent).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
    expect(mock.store.has("analytics_install_id_v1")).toBe(false);
  });
  it("allows only selected analytics, filters sensitive event parameters and stops on withdrawal", async () => {
    const privacy = await import("../lib/privacy");
    const analytics = await import("../lib/analytics");
    await privacy.savePrivacyChoice(true, false);
    await analytics.logAnalyticsEvent("readiness_test_completed", { readiness_score: 78, mountain_name: "Synthetic", method: "email" });
    expect(mock.sdk.logEvent).toHaveBeenCalledWith("readiness_test_completed", { method: "email" });
    await analytics.logFirstOpenForReddit();
    expect(fetch).not.toHaveBeenCalled();
    await privacy.savePrivacyChoice(false, false);
    await analytics.logAnalyticsEvent("login");
    expect(mock.sdk.logEvent).toHaveBeenCalledTimes(1);
    expect(mock.sdk.setConsent).toHaveBeenLastCalledWith({ analytics_storage: false, ad_storage: false, ad_user_data: false, ad_personalization: false });
    expect(mock.sdk.resetAnalyticsData).toHaveBeenCalled();
  });
  it("keeps the Reddit release locked despite opt-in and discards old identifiers on withdrawal", async () => {
    const privacy = await import("../lib/privacy");
    const analytics = await import("../lib/analytics");
    await privacy.savePrivacyChoice(false, true);
    await analytics.logFirstOpenForReddit();
    expect(fetch).not.toHaveBeenCalled();
    expect(mock.store.has("analytics_install_id_v1")).toBe(false);
    mock.store.set("analytics_install_id_v1", "synthetic-legacy-install");
    expect(mock.sdk.logEvent).not.toHaveBeenCalled();
    await privacy.savePrivacyChoice(false, false);
    await analytics.logFirstOpenForReddit();
    expect(fetch).not.toHaveBeenCalled();
    expect(mock.store.has("analytics_install_id_v1")).toBe(false);
  });
});
