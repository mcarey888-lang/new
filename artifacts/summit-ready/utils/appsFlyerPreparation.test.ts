import { describe, it, expect, vi } from "vitest";
import { AppsFlyerSDK, type RpcEvent, type RpcTransport } from "@appsflyer-sdk/js-core-plugin";
import { createAppsFlyerPreparation, type AppsFlyerJournal } from "../lib/appsFlyerPreparation";
import { APPSFLYER_CONSENT_VERSION, appsFlyerReadiness, appsFlyerMayStart,
  parseAppsFlyerChoice, approvedAppsFlyerLink, type AppsFlyerReadiness } from "./appsFlyerPolicy";
import { parsePrivacyChoice } from "./privacyConsent";

const now = 1_800_000_000_000;
// Actual installed 7.1.0 wire event names; its public barrel does NOT export AF_EVENT.
const AF_EVENT = { SESSION_READY: "onSessionReady", CONVERSION_DATA_SUCCESS: "onConversionDataSuccess" };
const choice = { version: APPSFLYER_CONSENT_VERSION, owner: "user_A", allowed: true,
  generation: "synthetic-generation-A", choiceAt: now - 1000 };
function fixture() {
  const r: AppsFlyerReadiness = { releaseVerified: true, nativePrivacyVerified: true,
    erasureVerified: true, freeAllowanceVerified: true, partnerOnlyVerified: true,
    allowanceExpiresAt: now + 60000, devKey: "synthetic-not-a-provider-key", packageName: "uk.summitready.app" };
  let journal: AppsFlyerJournal | null = null, live = true, listener: (event: RpcEvent) => void = () => {};
  const calls: Array<{ method: string; params: unknown }> = [];
  const transport: RpcTransport = {
    platform: "android",
    call: async <T>(method: string, params?: Record<string, unknown>): Promise<T> => {
      calls.push({ method, params });
      return (method === "getAppsFlyerUID" ? "1800000000000-1234567" : undefined) as T;
    },
    subscribe(cb) { listener = cb; return { remove() {} }; },
  };
  const sdk = new AppsFlyerSDK(transport, { plugin: "synthetic-local-test", pluginVersion: "7.0.4" });
  const d = { now: () => now, readiness: () => r,
    readJournal: vi.fn(async () => journal), writeJournal: vi.fn(async (j: AppsFlyerJournal) => { journal = j; }),
    loadSDK: vi.fn(async () => sdk), bindHint: vi.fn(async (_id: string, _gen: string, _signal: AbortSignal) => {}) };
  const controller = createAppsFlyerPreparation(d);
  const context = { owner: "user_A", choice: { ...choice }, online: true, androidInstalled: true, current: () => live };
  return { r, d, sdk, calls, controller, context, setLive: (value: boolean) => { live = value; },
    emit: (event: string, data: unknown = {}) => listener({ event, data }), journal: () => journal };
}
const drain = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
describe("AppsFlyer 7 preparation — real JS core, synthetic RPC only", () => {
  it("shipped readiness is off: no SDK, storage or collection even with consent", async () => {
    const f = fixture(); f.d.readiness = () => appsFlyerReadiness;
    expect(await f.controller.reconcile(f.context)).toBe("blocked");
    expect(f.d.loadSDK).not.toHaveBeenCalled(); expect(f.d.readJournal).not.toHaveBeenCalled();
    expect(f.calls).toEqual([]);
  });
  it.each(["releaseVerified", "nativePrivacyVerified", "erasureVerified", "freeAllowanceVerified", "partnerOnlyVerified"] as const)(
    "missing %s fails before any SDK import", async flag => {
      const f = fixture(); f.r[flag] = false;
      expect(await f.controller.reconcile(f.context)).toBe("blocked");
      expect(f.d.loadSDK).not.toHaveBeenCalled(); expect(f.d.readJournal).not.toHaveBeenCalled();
    });
  it.each(["guest", "old-purpose", "future", "offline", "web-or-Go", "other-owner", "expired-allowance"])(
    "refuses %s before SDK", async mode => {
      const f = fixture();
      if (mode === "guest") f.context.owner = "";
      if (mode === "old-purpose") f.context.choice.version = "openai-android-v1" as any;
      if (mode === "future") f.context.choice.choiceAt = now + 1;
      if (mode === "offline") f.context.online = false;
      if (mode === "web-or-Go") f.context.androidInstalled = false;
      if (mode === "other-owner") f.context.choice.owner = "user_B";
      if (mode === "expired-allowance") f.r.allowanceExpiresAt = now;
      expect(await f.controller.reconcile(f.context)).toBe("blocked");
      expect(f.d.loadSDK).not.toHaveBeenCalled();
    });
  it("legacy grants never become AppsFlyer permission", () => {
    const c = parsePrivacyChoice(JSON.stringify({ version: 1, analytics: true, advertising: true,
      openai: true, openaiOwner: "user_A" }));
    expect(c?.appsFlyer).toBeUndefined();
    expect(parseAppsFlyerChoice({ ...choice, allowed: "true" })).toBeUndefined();
    expect(appsFlyerMayStart(fixture().r, undefined, "user_A", now)).toBe(false);
  });
  it("uses real 7.x object APIs, privacy settings and session-ready; never logs an install twice", async () => {
    const f = fixture();
    expect(await f.controller.reconcile(f.context)).toBe("prepared");
    expect(f.calls.some(c => c.method === "start")).toBe(false);
    f.emit(AF_EVENT.SESSION_READY); await drain();
    f.emit(AF_EVENT.SESSION_READY); await drain();
    await f.controller.reconcile(f.context);
    expect(f.calls.filter(c => c.method === "start")).toHaveLength(1);
    // Public {disable:true} is mapped by real plugin-core to Android {isDisable:true}.
    expect(f.calls.find(c => c.method === "setDisableAdvertisingIdentifiers")?.params).toEqual({ isDisable: true });
    expect(f.calls.find(c => c.method === "setCollectAndroidID")?.params).toEqual({ isCollect: false });
    expect(f.calls.find(c => c.method === "setSharingFilterForPartners")?.params).toEqual({ partners: ["all"] });
    expect(f.calls.some(c => /logEvent|Location|Customer|Email|Additional|Purchase/.test(c.method))).toBe(false);
  });
  it("an offline withdrawal stops immediately, aborts binding and cannot resume on regrant", async () => {
    const f = fixture(); await f.controller.reconcile(f.context);
    f.emit(AF_EVENT.SESSION_READY); await drain();
    f.controller.revoke();
    expect(f.calls.some(c => c.method === "stop")).toBe(true);
    await drain(); expect(f.journal()?.blocked).toBe(true);
    f.emit(AF_EVENT.SESSION_READY); await drain();
    expect(await f.controller.reconcile(f.context)).toBe("blocked");
    expect(f.calls.filter(c => c.method === "start")).toHaveLength(1);
    expect(f.calls.some(c => c.method === "stop" && (c.params as any)?.shouldStop === false)).toBe(false);
  });
  it("a delayed import after account switching is stopped, never initialized", async () => {
    const f = fixture(); let resolve!: (sdk: AppsFlyerSDK) => void;
    f.d.loadSDK.mockImplementation(() => new Promise(r => { resolve = r; }));
    const pending = f.controller.reconcile(f.context); await drain();
    f.setLive(false); f.controller.revoke(); resolve(f.sdk);
    expect(await pending).toBe("blocked");
    expect(f.calls.some(c => c.method === "init" || c.method === "start")).toBe(false);
  });
  it("withdrawal while the journal read is pending prevents a stale SDK import", async () => {
    const f = fixture(); let resolve!: (value: null) => void;
    f.d.readJournal.mockImplementation(() => new Promise(r => { resolve = r; }));
    const pending = f.controller.reconcile(f.context); await drain();
    await f.controller.reconcile({ ...f.context, choice: { ...choice, allowed: false } });
    resolve(null);
    expect(await pending).toBe("blocked"); expect(f.d.loadSDK).not.toHaveBeenCalled();
  });
  it("restart/ambiguous native cache and journal failures cannot initialize SDK", async () => {
    const f = fixture(); f.d.readJournal.mockResolvedValue({ started: true, owner: "user_A" });
    expect(await f.controller.reconcile(f.context)).toBe("blocked"); expect(f.d.loadSDK).not.toHaveBeenCalled();
    const g = fixture(); g.d.writeJournal.mockRejectedValue(new Error("synthetic private detail"));
    expect(await g.controller.reconcile(g.context)).toBe("unavailable"); expect(g.d.loadSDK).not.toHaveBeenCalled();
  });
  it("native init failure is swallowed; no delayed start or duplicate retries", async () => {
    const f = fixture(); vi.spyOn(f.sdk, "init").mockRejectedValue(new Error("synthetic SDK detail"));
    expect(await f.controller.reconcile(f.context)).toBe("unavailable");
    expect(await f.controller.reconcile(f.context)).toBe("blocked");
    f.emit(AF_EVENT.SESSION_READY); await drain();
    expect(f.calls.some(c => c.method === "start")).toBe(false);
  });
  it("only the genuine first-install OpenAI hint is bound once, without logging an SDK event", async () => {
    const f = fixture(); await f.controller.reconcile(f.context);
    f.emit(AF_EVENT.SESSION_READY); await drain();
    const data = { data: { is_first_launch: true, af_status: "Non-organic", media_source: "openai_int" } };
    f.emit(AF_EVENT.CONVERSION_DATA_SUCCESS, data); await drain();
    f.emit(AF_EVENT.CONVERSION_DATA_SUCCESS, data); await drain();
    expect(f.d.bindHint).toHaveBeenCalledTimes(1);
    expect(f.d.bindHint.mock.calls[0].slice(0, 2)).toEqual(["1800000000000-1234567", choice.generation]);
    expect(f.calls.some(c => c.method === "logEvent")).toBe(false);
  });
  it("a delayed UID cannot escape after consent withdrawal or deletion", async () => {
    const f = fixture(); let resolve!: (value: string) => void;
    vi.spyOn(f.sdk, "getAppsFlyerUID").mockImplementation(() => new Promise(r => { resolve = r; }));
    await f.controller.reconcile(f.context); f.emit(AF_EVENT.SESSION_READY); await drain();
    f.emit(AF_EVENT.CONVERSION_DATA_SUCCESS, { data: {
      is_first_launch: true, af_status: "Non-organic", media_source: "openai_int" } });
    await drain(); f.controller.revoke(); resolve("1800000000000-1234567"); await drain();
    expect(f.d.bindHint).not.toHaveBeenCalled();
  });
  it.each(["Organic", "unknown", "other-partner"])("does not bind %s as ChatGPT acquisition", async mode => {
    const f = fixture(); await f.controller.reconcile(f.context); f.emit(AF_EVENT.SESSION_READY); await drain();
    f.emit(AF_EVENT.CONVERSION_DATA_SUCCESS, { data: { is_first_launch: true,
      af_status: mode === "Organic" ? "Organic" : "Non-organic",
      media_source: mode === "other-partner" ? "other_int" : "unknown" } });
    await drain(); expect(f.d.bindHint).not.toHaveBeenCalled();
  });
});
describe("provider-generated link handoff, no URL resolution or ad change", () => {
  it("retains exact generated bytes and encoded click reference", () => {
    const u = "https://app.appsflyer.com/uk.summitready.app?pid=openai_int&clickid=original%2B%2F%25";
    expect(approvedAppsFlyerLink(u, "app.appsflyer.com")).toBe(u);
  });
  it.each([
    "https://play.google.com/store/apps/details?id=uk.summitready.app",
    "http://app.appsflyer.com/uk.summitready.app?pid=openai_int",
    "https://app.appsflyer.com.evil.example/?pid=openai_int",
    "https://app.appsflyer.com/uk.summitready.app?pid=organic",
    "https://app.appsflyer.com/uk.summitready.app?pid=openai_int&pid=other",
    "https://app.appsflyer.com/uk.summitready.app?pid=openai_int&af_r=https://evil.example",
    "https://app.appsflyer.com/another.package?pid=openai_int",
  ])("rejects unapproved destination %s", url => {
    expect(approvedAppsFlyerLink(url, "app.appsflyer.com")).toBeNull();
  });
});
