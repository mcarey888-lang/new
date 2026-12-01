import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Real React effects and QueryClient. Native/store/auth/analytics boundaries only
// are synthetic. Listener payloads deliberately have no reliable current owner.
const h = vi.hoisted(() => ({
  owner: "listener-a" as string | null, sdkOwner: "", latest: null as any,
  callbacks: new Set<(value: any) => void>(), allCallbacks: [] as ((value: any) => void)[],
  info: (owner: string, paid = owner === "listener-a") => ({
    marker: owner, originalAppUserId: "synthetic-legacy-alias",
    requestDate: new Date().toISOString(),
    entitlements: { active: paid ? { pro: { productIdentifier: "pro_monthly" } } : {} },
  }),
  sdk: {
    configure: vi.fn(), setLogLevel: vi.fn(), LOG_LEVEL: { DEBUG: 0 },
    logIn: vi.fn(), logOut: vi.fn(), getCustomerInfo: vi.fn(),
    getOfferings: vi.fn(async () => ({ all: {}, current: null })),
    addCustomerInfoUpdateListener: vi.fn(), removeCustomerInfoUpdateListener: vi.fn(),
  },
}));
vi.mock("react-native", () => ({ Platform: { OS: "android" } }));
vi.mock("expo-constants", () => ({ default: { executionEnvironment: "standalone" } }));
vi.mock("@clerk/expo", () => ({ useAuth: () => ({ isLoaded: true, userId: h.owner }) }));
vi.mock("@/lib/revenuecatSdk", () => ({ loadPurchases: async () => h.sdk }));
vi.mock("@/lib/analytics", () => ({
  logPurchase: vi.fn(), logTrialStarted: vi.fn(), logSubscriptionStarted: vi.fn(),
  logAnalyticsEvent: vi.fn(),
}));
vi.mock("@/lib/membershipAnalytics", () => ({ onceMembershipAnalytics: vi.fn() }));
vi.mock("@/lib/purchaseUsage", () => ({ reportPurchaseUsage: vi.fn() }));
vi.mock("@/utils/membershipTrial", async () => import("./membershipTrial"));
vi.mock("@/utils/subscriptionIdentity", async () => import("./subscriptionIdentity"));
vi.mock("@/context/LocalRecordingContext", () => ({ useLocalRecording: () => null }));

describe("mounted subscription SDK listener ownership", () => {
  let tree: ReactTestRenderer, client: QueryClient, api: typeof import("../lib/revenuecat");
  let Provider: typeof api.SubscriptionProvider;
  function Consumer() { h.latest = api.useSubscription(); return null; }
  const view = () => React.createElement(QueryClientProvider, { client },
    React.createElement(Provider, null, React.createElement(Consumer)));
  async function settle(ms = 20) {
    await act(async () => { await vi.advanceTimersByTimeAsync(ms); });
  }
  async function owner(value: string | null) {
    h.owner = value;
    await act(async () => { tree.update(view()); });
    await settle(800); await settle();
  }
  beforeEach(async () => {
    vi.resetModules(); vi.clearAllMocks(); vi.useFakeTimers();
    vi.stubGlobal("__DEV__", false);
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    for (const key of ["TEST", "IOS", "ANDROID"])
      vi.stubEnv(`EXPO_PUBLIC_REVENUECAT_${key}_API_KEY`, "synthetic-local-only");
    h.owner = "listener-a"; h.sdkOwner = ""; h.latest = null;
    h.callbacks.clear(); h.allCallbacks = [];
    h.sdk.logIn.mockImplementation(async value => { h.sdkOwner = value; return {}; });
    h.sdk.logOut.mockImplementation(async () => { h.sdkOwner = ""; return {}; });
    h.sdk.getCustomerInfo.mockImplementation(async () => h.info(h.sdkOwner));
    h.sdk.addCustomerInfoUpdateListener.mockImplementation(fn => {
      h.callbacks.add(fn); h.allCallbacks.push(fn);
    });
    h.sdk.removeCustomerInfoUpdateListener.mockImplementation(fn => h.callbacks.delete(fn));
    client = new QueryClient({ defaultOptions: {
      queries: { retry: false, gcTime: Infinity }, mutations: { retry: false },
    } });
    api = await import("../lib/revenuecat"); Provider = api.SubscriptionProvider;
    await act(async () => { tree = create(view()); });
    await settle(800); await settle();
    expect(h.latest.isSubscribed).toBe(true);
    expect(h.callbacks.size).toBe(1);
  });
  afterEach(async () => {
    if (tree) await act(async () => tree.unmount());
    client?.clear(); vi.useRealTimers(); vi.unstubAllEnvs(); vi.unstubAllGlobals();
  });

  it("ignores an old removed callback after switching accounts", async () => {
    const old = h.allCallbacks[0];
    await owner("listener-b");
    await act(async () => { old(h.info("listener-a")); });
    await settle();
    expect(h.latest.isSubscribed).toBe(false);
    expect(client.getQueryData<any>(["revenuecat", "customer-info", "listener-b"])?.marker)
      .toBe("listener-b");
    expect(h.sdk.removeCustomerInfoUpdateListener).toHaveBeenCalledWith(old);
  });

  it("does not trust a delayed old-owner SDK broadcast delivered to the new listener", async () => {
    await owner("listener-b");
    await act(async () => {
      for (const callback of h.callbacks) callback(h.info("listener-a"));
    });
    await settle();
    expect(h.latest.isSubscribed).toBe(false);
    expect(client.getQueryData<any>(["revenuecat", "customer-info", "listener-b"])?.marker)
      .toBe("listener-b");
  });

  it.each([false, true])("fences queued events after logout (SDK fails=%s)", async fails => {
    const old = h.allCallbacks[0];
    if (fails) h.sdk.logOut.mockRejectedValueOnce(new Error("synthetic logout failure"));
    await act(async () => { await api.logoutRevenueCat().catch(() => {}); });
    await act(async () => { old(h.info("listener-a")); });
    expect(h.latest.isSubscribed).toBe(false);
    await owner(null);
    await act(async () => { old(h.info("listener-a")); });
    expect(h.latest.isSubscribed).toBe(false);
    expect(client.getQueryData(["revenuecat", "customer-info", "anonymous"])).toBeUndefined();
  });

  it("refreshes same-owner entitlement changes without trusting the event payload", async () => {
    h.sdk.getCustomerInfo.mockImplementation(async () => h.info(h.sdkOwner, false));
    await act(async () => {
      for (const callback of h.callbacks) callback(h.info("listener-a", false));
    });
    await settle();
    expect(h.latest.isSubscribed).toBe(false);
  });
});
