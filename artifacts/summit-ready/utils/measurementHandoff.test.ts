import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { reportPurchaseUsage as ReportPurchaseUsageType } from "../lib/purchaseUsage";

// Real consent, analytics and dedup modules; synthetic SDK/storage only.
const f = vi.hoisted(() => ({
  store: new Map<string, string>(),
  sdk: {
    setConsent: vi.fn(async () => {}),
    setAnalyticsCollectionEnabled: vi.fn(async () => {}),
    resetAnalyticsData: vi.fn(async () => {}),
    logEvent: vi.fn(async (_name: string, _fields: unknown) => {}),
  },
}));
vi.mock("react-native", () => ({ Platform: { OS: "android" }, AppState: {} }));
vi.mock("expo-router", () => ({ useFocusEffect: vi.fn() }));
vi.mock("expo-constants", () => ({ default: { executionEnvironment: "standalone" } }));
vi.mock("expo-crypto", () => ({ randomUUID: () => "synthetic-generation" }));
vi.mock("@react-native-firebase/analytics", () => ({ default: () => f.sdk }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: {
  getItem: async (key: string) => f.store.get(key) ?? null,
  setItem: async (key: string, value: string) => { f.store.set(key, value); },
  removeItem: async (key: string) => { f.store.delete(key); },
  multiRemove: async (keys: string[]) => { keys.forEach(key => f.store.delete(key)); },
} }));
const deferred = () => {
  let resolve!: () => void;
  const promise = new Promise<void>(done => { resolve = done; });
  return { promise, resolve };
};
async function boot(allowed = true) {
  f.store.set("summitready_privacy_choice_v1", JSON.stringify({
    version: 1, analytics: allowed, advertising: false,
  }));
  const privacy = await import("../lib/privacy");
  await privacy.privacyReady;
  privacy.setUsageAnalyticsOwner(null);
  return { privacy, analytics: await import("../lib/analytics") };
}
beforeEach(() => {
  vi.resetModules(); vi.clearAllMocks();
  f.store.clear();
  f.sdk.setConsent.mockReset().mockResolvedValue(undefined);
  f.sdk.logEvent.mockReset().mockResolvedValue(undefined);
  vi.stubGlobal("fetch", vi.fn(() => { throw new Error("Live events forbidden"); }));
});
afterEach(() => { expect(fetch).not.toHaveBeenCalled(); vi.unstubAllGlobals(); });

describe("measurement handoff regressions", () => {
  it.each(["withdraw", "switch", "later-grant"] as const)(
    "never completes a pending onboarding action across %s", async change => {
      const { privacy, analytics } = await boot(change !== "later-grant");
      const complete = analytics.prepareUsageAction("onboarding_completed", { step: "ready" });
      if (change === "withdraw") await privacy.saveUsagePrivacyChoice(false);
      if (change === "switch") privacy.setUsageAnalyticsOwner("other-account", "other-session");
      if (change === "later-grant") await privacy.saveUsagePrivacyChoice(true);
      expect(await complete()).toBe(false);
      expect(f.sdk.logEvent).not.toHaveBeenCalled();
    });
  it("hands off a successful six-screen completion once with no private fields", async () => {
    const { analytics } = await boot();
    const complete = analytics.prepareUsageAction("onboarding_completed",
      { step: "ready", ...{ name: "private content" } });
    expect(await complete()).toBe(true); expect(await complete()).toBe(false);
    expect(f.sdk.logEvent).toHaveBeenCalledExactlyOnceWith("onboarding_completed", { step: "ready" });
  });
  it.each(["registration_attempt", "paywall_purchase_started", "paywall_purchase_cancelled",
    "paywall_purchase_failed", "paywall_access_confirmed", "membership_option_selected"])(
    "keeps %s consent-gated and drops caller content", async event => {
      const { privacy, analytics } = await boot(false);
      await analytics.logAnalyticsEvent(event, { tier: "pro", plan: "annual", method: "email", email: "private" });
      expect(f.sdk.logEvent).not.toHaveBeenCalled();
      await privacy.saveUsagePrivacyChoice(true);
      expect(f.sdk.logEvent).not.toHaveBeenCalled();
      await analytics.logAnalyticsEvent(event, { tier: "pro", plan: "annual", method: "email", email: "private" });
      expect(f.sdk.logEvent).toHaveBeenCalledExactlyOnceWith(event, { tier: "pro", plan: "annual", method: "email" });
    });
  it("retains a consented successful auth event across its own owner transition", async () => {
    const { privacy, analytics } = await boot();
    const setup = deferred();
    f.sdk.setConsent.mockImplementationOnce(() => setup.promise);
    // Models successful finalize resolving just before AuthBridge's layout effect.
    const complete = analytics.prepareAuthenticationUsage("synthetic-session-A");
    const event = complete("sign_up", "email");
    await Promise.resolve();
    privacy.setUsageAnalyticsOwner("synthetic-A", "synthetic-session-A");
    setup.resolve();
    await event;
    expect(f.sdk.logEvent).toHaveBeenCalledWith("sign_up", { method: "email" });
  });

  it("does not persist successful deduplication after rejected native handoff", async () => {
    await boot();
    const { logMembershipOnce } = await import("../lib/membershipAnalytics");
    f.sdk.logEvent.mockRejectedValueOnce(new Error("synthetic native failure"));
    await logMembershipOnce("synthetic-A", "purchase_completed", {}, "synthetic-receipt");
    await logMembershipOnce("synthetic-A", "purchase_completed", {}, "synthetic-receipt");
    expect(f.sdk.logEvent).toHaveBeenCalledTimes(2);
  });

  it.each(["sign_up", "login"] as const)("binds %s only to its activated session, including bridge-first ordering", async event => {
    const { privacy, analytics } = await boot();
    const complete = analytics.prepareAuthenticationUsage("synthetic-session-A");
    privacy.setUsageAnalyticsOwner("synthetic-A", "synthetic-session-A");
    expect(await complete(event, "google")).toBe(true);
    expect(await complete(event, "google")).toBe(false);
    expect(f.sdk.logEvent).toHaveBeenCalledExactlyOnceWith(event, { method: "google" });
  });

  it.each(["withdraw", "switch", "switch-back", "new-grant", "missing-session"] as const)(
    "rejects stale authentication usage: %s", async scenario => {
      const { privacy, analytics } = await boot(scenario !== "new-grant");
      const complete = analytics.prepareAuthenticationUsage(scenario === "missing-session" ? null : "session-A");
      if (scenario === "withdraw") await privacy.saveUsagePrivacyChoice(false);
      if (scenario === "new-grant") await privacy.saveUsagePrivacyChoice(true);
      if (scenario === "switch" || scenario === "switch-back")
        privacy.setUsageAnalyticsOwner("unrelated-B", "session-B");
      if (scenario !== "switch") privacy.setUsageAnalyticsOwner("synthetic-A", "session-A");
      expect(await complete("sign_up", "email")).toBe(false);
      expect(f.sdk.logEvent).not.toHaveBeenCalled();
    });

  it("ends a successful auth action without a matching bridge rather than journalling it", async () => {
    vi.useFakeTimers();
    try {
      const { analytics } = await boot();
      const event = analytics.prepareAuthenticationUsage("never-activated")("login", "email");
      await vi.advanceTimersByTimeAsync(5000);
      expect(await event).toBe(false);
      expect(f.sdk.logEvent).not.toHaveBeenCalled();
    } finally { vi.useRealTimers(); }
  });

  it.each(["withdraw", "account-switch"] as const)("fences activated auth awaiting native setup during %s", async change => {
    const { privacy, analytics } = await boot();
    const complete = analytics.prepareAuthenticationUsage("session-A");
    privacy.setUsageAnalyticsOwner("synthetic-A", "session-A");
    const setup = deferred();
    f.sdk.setConsent.mockImplementationOnce(() => setup.promise);
    const event = complete("login", "google");
    await vi.waitFor(() => expect(f.sdk.setConsent).toHaveBeenCalled());
    const withdrawal = change === "withdraw" ? privacy.saveUsagePrivacyChoice(false) : Promise.resolve();
    if (change === "account-switch") privacy.setUsageAnalyticsOwner("synthetic-B", "session-B");
    await Promise.resolve();
    setup.resolve(); await withdrawal;
    expect(await event).toBe(false);
    expect(f.sdk.logEvent).not.toHaveBeenCalled();
  });

  it("classifies setup failure as unsuccessful handoff, with no automatic auth replay", async () => {
    const { privacy, analytics } = await boot();
    const complete = analytics.prepareAuthenticationUsage("session-A");
    privacy.setUsageAnalyticsOwner("synthetic-A", "session-A");
    f.sdk.setConsent.mockRejectedValue(new Error("synthetic setup failure"));
    expect(await complete("sign_up", "google")).toBe(false);
    expect(await complete("sign_up", "google")).toBe(false);
    expect(f.sdk.logEvent).not.toHaveBeenCalled();
    // A fresh action may retry; the old successful-auth payload is not replayed.
    f.sdk.setConsent.mockResolvedValue(undefined);
    expect(await analytics.handoffAnalyticsEvent("membership_options_viewed")).toBe(true);
    expect(f.sdk.logEvent).toHaveBeenCalledExactlyOnceWith("membership_options_viewed", {});
  });

  it("does not persist dedup success when withdrawal occurs during SDK handoff", async () => {
    const { privacy } = await boot();
    const handoff = deferred();
    f.sdk.logEvent.mockImplementationOnce(() => handoff.promise);
    const { logMembershipOnce } = await import("../lib/membershipAnalytics");
    const event = logMembershipOnce("synthetic-A", "purchase_completed", {}, "withdrawal");
    await vi.waitFor(() => expect(f.sdk.logEvent).toHaveBeenCalledOnce());
    await privacy.saveUsagePrivacyChoice(false);
    handoff.resolve(); await event;
    expect([...f.store.keys()].some(key => key.startsWith("membership_analytics_"))).toBe(false);
  });

  it("deduplicates SDK-resolved handoffs and concurrent attempts, not provider delivery", async () => {
    await boot();
    const { logMembershipOnce } = await import("../lib/membershipAnalytics");
    await Promise.all(Array.from({ length: 3 }, () =>
      logMembershipOnce("synthetic-A", "purchase_completed", {}, "concurrent")));
    await logMembershipOnce("synthetic-A", "purchase_completed", {}, "concurrent");
    expect(f.sdk.logEvent).toHaveBeenCalledOnce();
  });

  it.each([
    [true, "NORMAL", "test_purchase_completed"],
    [true, "TRIAL", "test_trial_started"],
    [undefined, "NORMAL", "purchase_environment_unverified"],
    [false, "TRIAL", "trial_started"],
    [false, "NORMAL", "subscription_purchase_completed"],
  ] as const)("isolates purchase environment %s period %s", async (isSandbox, periodType, expected) => {
    await boot();
    const { reportPurchaseUsage } = await import("../lib/purchaseUsage");
    const report: Parameters<typeof ReportPurchaseUsageType> = ["synthetic-A", {
      productIdentifier: "synthetic-product", latestPurchaseDate: "synthetic-receipt",
      periodType, isSandbox,
    }, "pro", false];
    await reportPurchaseUsage(...report);
    await reportPurchaseUsage(...report);
    const names = f.sdk.logEvent.mock.calls.map(([name]) => name);
    expect(names.filter(name => name === expected)).toHaveLength(1);
    expect(names).not.toContain("sr_first_paid");
    if (isSandbox !== false || periodType === "TRIAL") expect(names).not.toContain("purchase_completed");
    for (const [, fields] of f.sdk.logEvent.mock.calls)
      expect(JSON.stringify(fields)).not.toMatch(/synthetic-product|synthetic-receipt|synthetic-A/);
  });

  it("retries only a fresh failed milestone, never an already resolved sibling", async () => {
    await boot();
    const { reportPurchaseUsage } = await import("../lib/purchaseUsage");
    f.sdk.logEvent.mockImplementation(async name => {
      if (name === "purchase_completed") throw new Error("synthetic failure");
    });
    const receipt = { productIdentifier: "synthetic", latestPurchaseDate: "receipt", periodType: "NORMAL", isSandbox: false };
    await reportPurchaseUsage("synthetic-A", receipt, "pro", false);
    f.sdk.logEvent.mockResolvedValue(undefined);
    await reportPurchaseUsage("synthetic-A", receipt, "pro", false);
    const names = f.sdk.logEvent.mock.calls.map(([name]) => name);
    expect(names.filter(name => name === "subscription_purchase_completed")).toHaveLength(1);
    expect(names.filter(name => name === "purchase_completed")).toHaveLength(2);
  });
});
