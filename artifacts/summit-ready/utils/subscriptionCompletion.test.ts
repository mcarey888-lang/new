import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Hook boundary harness: no native SDK, browser, store, credentials or network.
// Real TanStack MutationObserver option replacement; only React/native edges are mocked.
const h = vi.hoisted(() => ({
  owner: "owner-a" as string | null,
  cache: new Map<string, unknown>(),
  mutations: [] as any[],
  cursor: 0,
  client: null as any,
  reportPurchaseUsage: vi.fn(),
  sdk: {
    configure: vi.fn(), setLogLevel: vi.fn(), LOG_LEVEL: { DEBUG: 0 },
    logIn: vi.fn(async () => ({})), logOut: vi.fn(async () => ({})),
    purchasePackage: vi.fn(), restorePurchases: vi.fn(),
  },
}));
vi.mock("react", async () => {
  const real = await vi.importActual<any>("react");
  return { ...real, useEffect: () => {}, useState: (value: any) =>
    [typeof value === "function" ? value() : value, vi.fn()] };
});
vi.mock("react-native", () => ({ Platform: { OS: "android" } }));
vi.mock("expo-constants", () => ({ default: { executionEnvironment: "standalone" } }));
vi.mock("@clerk/expo", () => ({ useAuth: () => ({ isLoaded: true, userId: h.owner }) }));
vi.mock("@/lib/analytics", () => ({
  logPurchase: vi.fn(), logTrialStarted: vi.fn(),
  logSubscriptionStarted: vi.fn(), logAnalyticsEvent: vi.fn(),
}));
vi.mock("@/lib/membershipAnalytics", () => ({ onceMembershipAnalytics: vi.fn() }));
vi.mock("@/lib/purchaseUsage", () => ({ reportPurchaseUsage: h.reportPurchaseUsage }));
vi.mock("@/lib/revenuecatSdk", () => ({ loadPurchases: async () => h.sdk }));
vi.mock("@/utils/membershipTrial", async () => import("./membershipTrial"));
vi.mock("@/utils/subscriptionIdentity", async () => import("./subscriptionIdentity"));
vi.mock("@/context/LocalRecordingContext", () => ({ useLocalRecording: () => null }));
vi.mock("@tanstack/react-query", async () => {
  const { QueryClient, MutationObserver } = await vi.importActual<any>("@tanstack/react-query");
  const client = () => {
    if (!h.client) {
      h.client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
      const set = h.client.setQueryData.bind(h.client);
      h.client.setQueryData = (key: unknown, value: unknown) => {
        h.cache.set(JSON.stringify(key), value); return set(key, value);
      };
    }
    return h.client;
  };
  return {
  useQueryClient: client,
  useQuery: (options: any) => ({
    data: h.cache.get(JSON.stringify(options.queryKey)), refetch: vi.fn(),
  }),
  useMutation: (options: any) => {
    const index = h.cursor++;
    const observer = h.mutations[index] ??= new MutationObserver(client(), options);
    observer.setOptions(options);
    return { mutateAsync: (argument?: unknown) => observer.mutate(argument) };
  },
}; });

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(r => { resolve = r; });
  return { promise, resolve };
}
const info = { originalAppUserId: "owner-a", requestDate: new Date().toISOString(),
  entitlements: { active: { pro: { productIdentifier: "pro_monthly" } } } };

describe("actual subscription provider delayed completion", () => {
  beforeEach(() => {
    vi.resetModules(); vi.clearAllMocks();
    h.owner = "owner-a"; h.cache.clear(); h.mutations = []; h.cursor = 0; h.client = null;
    vi.stubGlobal("__DEV__", false);
    h.sdk.logIn.mockResolvedValue({}); h.sdk.logOut.mockResolvedValue({});
    // Synthetic process-local inputs only.
    process.env.EXPO_PUBLIC_REVENUECAT_TEST_API_KEY = "synthetic-test";
    process.env.EXPO_PUBLIC_REVENUECAT_IOS_API_KEY = "synthetic-ios";
    process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_API_KEY = "synthetic-android";
  });
  afterEach(() => { h.client?.clear(); vi.unstubAllGlobals(); });

  it.each(["NORMAL", "TRIAL"])("keeps sandbox %s entitlement access and passes its environment to usage labelling", async periodType => {
    const module = await import("../lib/revenuecat");
    h.cursor = 0;
    const api = (module.SubscriptionProvider({ children: null }) as any).props.value;
    const entitlement = { productIdentifier: "pro_monthly", periodType, isSandbox: true,
      latestPurchaseDate: "synthetic-date", expirationDate: null };
    h.sdk.purchasePackage.mockResolvedValueOnce({ customerInfo: {
      ...info, entitlements: { active: { pro: entitlement } },
    } });
    await api.purchase({ identifier: "pro_monthly", product: { identifier: "pro_monthly" } });
    expect(h.cache.size).toBeGreaterThan(0);
    expect(h.reportPurchaseUsage).toHaveBeenCalledWith("owner-a", entitlement, expect.any(String), false);
    h.cursor = 0;
    expect((module.SubscriptionProvider({ children: null }) as any).props.value.isSubscribed).toBe(true);
  });

  it.each(["restore", "cancelled"] as const)("does not label %s as a purchase success", async operation => {
    const module = await import("../lib/revenuecat");
    h.cursor = 0;
    const api = (module.SubscriptionProvider({ children: null }) as any).props.value;
    if (operation === "restore") {
      h.sdk.restorePurchases.mockResolvedValueOnce(info);
      await api.restore();
      expect(h.cache.size).toBeGreaterThan(0);
    } else {
      h.sdk.purchasePackage.mockRejectedValueOnce({ userCancelled: true });
      await expect(api.purchase({ identifier: "pro_monthly" })).rejects.toBeDefined();
    }
    expect(h.reportPurchaseUsage).not.toHaveBeenCalled();
  });

  it.each(["purchase", "restore"] as const)(
    "%s cannot complete into the next account's cache", async operation => {
      const module = await import("../lib/revenuecat");
      function render() {
        h.cursor = 0;
        return (module.SubscriptionProvider({ children: null }) as any).props.value;
      }
      const delayed = deferred<any>();
      const started = deferred<void>();
      if (operation === "purchase") h.sdk.purchasePackage.mockImplementation(() => {
        started.resolve(); return delayed.promise;
      });
      else h.sdk.restorePurchases.mockImplementation(() => {
        started.resolve(); return delayed.promise;
      });
      const first = render();
      const pending = operation === "purchase"
        ? first.purchase({ identifier: "pro_monthly" }) : first.restore();
      await started.promise;
      h.owner = "owner-b"; render();
      delayed.resolve(operation === "purchase" ? { customerInfo: info } : info);
      await expect(pending).rejects.toThrow(/account changed|identity|signed out/i);
      expect(h.cache.size).toBe(0);
    });

  it.each([
    ["purchase", false], ["purchase", true], ["restore", false], ["restore", true],
  ] as const)("logout invalidates pending %s even if SDK logout fails=%s", async (operation, fails) => {
    const module = await import("../lib/revenuecat");
    const render = () => {
      h.cursor = 0;
      return (module.SubscriptionProvider({ children: null }) as any).props.value;
    };
    const delayed = deferred<any>(); const started = deferred<void>();
    const sdkOperation = operation === "purchase" ? h.sdk.purchasePackage : h.sdk.restorePurchases;
    sdkOperation.mockImplementation(() => { started.resolve(); return delayed.promise; });
    const provider = render();
    const pending = operation === "purchase"
      ? provider.purchase({ identifier: "pro_monthly" }) : provider.restore();
    await started.promise;
    if (fails) h.sdk.logOut.mockRejectedValueOnce(new Error("synthetic SDK failure"));
    await module.logoutRevenueCat().catch(() => {});
    // Logout is fenced before Clerk finishes, including same-account rerenders.
    render();
    delayed.resolve(operation === "purchase" ? { customerInfo: info } : info);
    await expect(pending).rejects.toThrow(/account changed|identity|signed out/i);
    expect(h.cache.size).toBe(0);
    h.owner = "owner-b"; const next = render();
    h.sdk.restorePurchases.mockResolvedValueOnce({ ...info, originalAppUserId: "owner-b" });
    await next.restore();
    expect(h.sdk.logIn).toHaveBeenLastCalledWith("owner-b");
  });
});
