import { describe, expect, it, vi } from "vitest";
import { AppsFlyerSDK, type RpcTransport } from "@appsflyer-sdk/js-core-plugin";
import { createAppsFlyerAndroidAdapter, loadAppsFlyerAndroid } from "../lib/appsFlyerAndroid";
import { createAppsFlyerPreparation } from "../lib/appsFlyerPreparation";
import { APPSFLYER_CONSENT_VERSION, type AppsFlyerReadiness } from "./appsFlyerPolicy";

const now = 1_800_000_000_000;
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(r => { resolve = r; });
  return { promise, resolve };
}
function fixture() {
  let live = true, listener: (raw: unknown) => void = () => {};
  const calls: Array<{ method: string; params: any }> = [];
  const remove = vi.fn();
  const native = {
    executeRpc: vi.fn(async (raw: string) => {
      const request = JSON.parse(raw); calls.push(request);
      return JSON.stringify({ success: true, data: request.method === "getAppsFlyerUID" ? "1800000000000-1234567" : null });
    }),
    addListener: vi.fn(), removeListeners: vi.fn(),
  };
  const env = { androidInstalled: true, module: vi.fn(() => native as typeof native | null),
    subscribe: vi.fn((_module: any, callback: (raw: unknown) => void) => { listener = callback; return { remove }; }) };
  const d = { releaseVerified: true, environment: vi.fn(async () => env),
    core: vi.fn(async (transport: RpcTransport) => new AppsFlyerSDK(transport, { plugin: "expo", pluginVersion: "7.0.4" })) };
  const load = () => createAppsFlyerAndroidAdapter(() => live, d);
  return { native, env, d, remove, calls, load, current: () => live, revoke: () => { live = false; },
    emit: (raw: unknown) => listener(raw) };
}
describe("7.0.4 Android RPC adapter with real 7.1.0 JS core, synthetic native host", () => {
  it("default production binding stays off even with a current caller", async () => {
    expect(await loadAppsFlyerAndroid(() => true)).toBeNull();
  });
  it.each(["disabled", "no-consent"])("%s never reads environment/module or creates SDK", async mode => {
    const f = fixture();
    if (mode === "disabled") f.d.releaseVerified = false; else f.revoke();
    expect(await f.load()).toBeNull();
    expect(f.d.environment).not.toHaveBeenCalled(); expect(f.env.module).not.toHaveBeenCalled();
    expect(f.d.core).not.toHaveBeenCalled(); expect(f.native.executeRpc).not.toHaveBeenCalled();
  });
  it.each(["web", "iOS", "Expo Go"])("%s cannot look up the native module or create SDK", async () => {
    const f = fixture(); f.env.androidInstalled = false;
    expect(await f.load()).toBeNull(); expect(f.env.module).not.toHaveBeenCalled();
    expect(f.d.core).not.toHaveBeenCalled();
  });
  it.each(["missing", "wrong-shape", "lookup-throws"])("safe %s module returns unavailable without an overlay error", async mode => {
    const f = fixture();
    if (mode === "missing") f.env.module.mockReturnValue(null);
    if (mode === "wrong-shape") f.env.module.mockReturnValue({ executeRpc: 1 } as any);
    if (mode === "lookup-throws") f.env.module.mockImplementation(() => { throw new Error("synthetic native error"); });
    await expect(f.load()).resolves.toBeNull();
    expect(f.d.core).not.toHaveBeenCalled(); expect(f.env.subscribe).not.toHaveBeenCalled();
  });
  it("uses verified RPC JSON and native topic envelopes without importing vendor PurchaseConnector", async () => {
    const f = fixture(), sdk = (await f.load())!;
    expect(f.calls).toEqual([]); // constructing the adapter does not initialize
    await sdk.setDisableAdvertisingIdentifiers({ disable: true });
    expect(f.calls[0]).toEqual({ method: "setDisableAdvertisingIdentifiers", params: { isDisable: true } });
    expect(await sdk.getAppsFlyerUID()).toBe("1800000000000-1234567");
    const callback = vi.fn(); await sdk.registerSessionReadyListener(callback);
    f.emit(JSON.stringify({ event: "onSessionReady", data: {} }));
    expect(callback).toHaveBeenCalledTimes(1);
    expect(f.env.subscribe).toHaveBeenCalledTimes(1);
  });
  it("never logs native error content and never returns a raw nested error", async () => {
    const f = fixture(), sdk = (await f.load())!;
    f.native.executeRpc.mockResolvedValue(JSON.stringify({ success: false, error: { message: "synthetic private details" } }));
    await expect(sdk.getAppsFlyerUID()).rejects.toThrow("Optional Android measurement unavailable");
    f.native.executeRpc.mockResolvedValue("invalid-json");
    await expect(sdk.getAppsFlyerUID()).rejects.not.toThrow("invalid-json");
  });
  it("ignores malformed/foreign/late events and removes subscriptions on disposal", async () => {
    const f = fixture(), sdk = (await f.load())!, callback = vi.fn();
    await sdk.registerSessionReadyListener(callback);
    f.emit("broken"); f.emit({ event: "otherEvent", data: {} }); expect(callback).not.toHaveBeenCalled();
    f.revoke(); f.emit({ event: "onSessionReady", data: {} }); expect(callback).not.toHaveBeenCalled();
    sdk.dispose?.(); expect(f.remove).toHaveBeenCalledTimes(1);
    await sdk.stop({ shouldStop: true }); // deny-only cleanup can use captured native object
    await expect(sdk.stop({ shouldStop: false })).rejects.toThrow();
    expect(f.calls.filter(c => c.method === "stop").map(c => c.params)).toEqual([{ shouldStop: true }]);
  });
  it("late environment resolution after withdrawal never looks up a module", async () => {
    const f = fixture(), env = deferred<typeof f.env>();
    f.d.environment.mockReturnValue(env.promise);
    const pending = f.load(); f.revoke(); env.resolve(f.env);
    expect(await pending).toBeNull(); expect(f.env.module).not.toHaveBeenCalled();
  });
  it("late core creation is disposed and cannot initialize after account switch", async () => {
    const f = fixture(), core = deferred<AppsFlyerSDK>();
    let transport!: RpcTransport;
    f.d.core.mockImplementation(t => {
      transport = t; t.subscribe(() => {}); return core.promise;
    });
    const pending = f.load();
    for (let i = 0; i < 8; i++) await Promise.resolve();
    f.revoke(); core.resolve(new AppsFlyerSDK(transport, { plugin: "expo", pluginVersion: "7.0.4" }));
    expect(await pending).toBeNull(); expect(f.remove).toHaveBeenCalledTimes(1);
    expect(f.native.executeRpc).not.toHaveBeenCalled();
  });
  it("rejected core creation cleans up any already attached listener", async () => {
    const f = fixture();
    f.d.core.mockImplementation(async t => { t.subscribe(() => {}); throw new Error("synthetic"); });
    expect(await f.load()).toBeNull(); expect(f.remove).toHaveBeenCalledTimes(1);
  });
  it("late UID response after withdrawal is not returned to the caller", async () => {
    const f = fixture(), sdk = (await f.load())!, result = deferred<string>();
    f.native.executeRpc.mockReturnValue(result.promise);
    const pending = sdk.getAppsFlyerUID(); f.revoke();
    result.resolve(JSON.stringify({ success: true, data: "1800000000000-1234567" }));
    await expect(pending).rejects.toThrow("Optional Android measurement unavailable");
  });
  it("runs controller-to-native RPC delivery only after privacy settings, then blocks late callbacks after withdrawal", async () => {
    const f = fixture();
    const readiness: AppsFlyerReadiness = { releaseVerified: true, nativePrivacyVerified: true,
      erasureVerified: true, freeAllowanceVerified: true, partnerOnlyVerified: true, allowanceExpiresAt: now + 60000,
      packageName: "uk.summitready.app", devKey: "synthetic-not-a-key" };
    const generation = "synthetic-generation";
    const authorize = vi.fn(async () => ({ status: "accepted", attribution: "mmp-decides" as const,
      generation, issuedAt: now, events: [
        { id: "a".repeat(64), name: "sr_registration" as const, occurredAt: now - 1000 },
        { id: "b".repeat(64), name: "sr_first_paid" as const, occurredAt: now,
          revenue: "4.99", currency: "GBP", product: "summit_ready_premium_monthly:monthly-base" },
      ] }));
    const controller = createAppsFlyerPreparation({ now: () => now, readiness: () => readiness,
      readJournal: async () => null, writeJournal: async () => {},
      loadSDK: current => createAppsFlyerAndroidAdapter(current, f.d), authorize });
    const context = { owner: "user_A", choice: { version: APPSFLYER_CONSENT_VERSION,
      owner: "user_A", allowed: true, generation, choiceAt: now },
      online: true, androidInstalled: true, current: f.current };
    expect(await controller.reconcile(context)).toBe("prepared");
    const index = (method: string) => f.calls.findIndex(c => c.method === method);
    expect(index("setDisableAdvertisingIdentifiers")).toBeLessThan(index("init"));
    expect(f.calls[index("setSharingFilterForPartners")].params).toEqual({ partners: ["all"] });
    expect(f.calls.some(c => c.method === "start")).toBe(false);
    f.emit({ event: "onSessionReady", data: {} });
    for (let i = 0; i < 50; i++) await Promise.resolve();
    expect(f.calls.filter(c => c.method === "start")).toHaveLength(1);
    expect(f.calls.filter(c => c.method === "logEvent")).toHaveLength(2);
    expect(authorize).toHaveBeenCalledTimes(1);
    f.revoke(); controller.revoke();
    f.emit({ event: "onSessionReady", data: {} });
    expect(await controller.reconcile(context)).toBe("blocked");
    expect(f.calls.filter(c => c.method === "logEvent")).toHaveLength(2);
    expect(f.remove).toHaveBeenCalledTimes(1);
  });
  it("controller revocation during native init stops and never starts from a delayed session callback", async () => {
    const f = fixture(), init = deferred<string>();
    const original = f.native.executeRpc.getMockImplementation()!;
    f.native.executeRpc.mockImplementation(raw => JSON.parse(raw).method === "init" ? init.promise : original(raw));
    const readiness: AppsFlyerReadiness = { releaseVerified: true, nativePrivacyVerified: true,
      erasureVerified: true, freeAllowanceVerified: true, partnerOnlyVerified: true, allowanceExpiresAt: now + 60000,
      packageName: "uk.summitready.app", devKey: "synthetic-not-a-key" };
    const controller = createAppsFlyerPreparation({ now: () => now, readiness: () => readiness,
      readJournal: async () => null, writeJournal: async () => {}, loadSDK: current => createAppsFlyerAndroidAdapter(current, f.d) });
    const context = { owner: "user_A", choice: { version: APPSFLYER_CONSENT_VERSION,
      owner: "user_A", allowed: true, generation: "synthetic-generation", choiceAt: now },
      online: true, androidInstalled: true, current: f.current };
    const pending = controller.reconcile(context);
    for (let i = 0; i < 40; i++) await Promise.resolve();
    f.revoke(); controller.revoke();
    init.resolve(JSON.stringify({ success: true, data: null }));
    f.emit({ event: "onSessionReady", data: {} });
    expect(await pending).toBe("unavailable"); // stale native response is rejected, not a preview crash
    expect(f.calls.some(c => c.method === "start")).toBe(false);
    expect(f.calls.some(c => c.method === "stop" && c.params.shouldStop === true)).toBe(true);
    expect(await controller.reconcile(context)).toBe("blocked");
  });
});
