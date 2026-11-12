import { describe, it, expect, vi } from "vitest";
import { AppsFlyerSDK, type RpcTransport } from "@appsflyer-sdk/js-core-plugin";
import { deliverAppsFlyerAuthorization, requestAppsFlyerAuthorization } from "../lib/appsFlyerDelivery";
import { createAppsFlyerPreparation } from "../lib/appsFlyerPreparation";
import { APPSFLYER_CONSENT_VERSION, type AppsFlyerReadiness } from "./appsFlyerPolicy";
import type { AppsFlyerAuthorization } from "@workspace/api-client-react";
const now = 1_800_000_000_000;
function fixture() {
  let current = true;
  const abort = new AbortController();
  const context = { owner: "user_A", uid: "1800000000000-1234567",
    choice: { version: APPSFLYER_CONSENT_VERSION, owner: "user_A", allowed: true,
      generation: "00000000-0000-4000-8000-000000000001", choiceAt: now - 1000 },
    signal: abort.signal, current: () => current };
  const result: AppsFlyerAuthorization = { status: "accepted", generation: context.choice.generation,
    attribution: "mmp-decides", issuedAt: now, events: [
      { id: "a".repeat(64), name: "sr_registration", occurredAt: now - 1000 },
      { id: "b".repeat(64), name: "sr_first_paid", occurredAt: now - 100,
        revenue: "4.99", currency: "GBP", product: "summit_ready_premium_monthly:monthly-base" },
    ] };
  const calls: Array<{ method: string; params: any }> = [];
  let listener: (e: any) => void = () => {};
  const transport: RpcTransport = { platform: "android", async call<T>(method: string, params?: any) {
    calls.push({ method, params });
    return (method === "getAppsFlyerUID" ? context.uid : undefined) as T;
  }, subscribe(cb) { listener = cb; return { remove() {} }; } };
  const sdk = new AppsFlyerSDK(transport, { plugin: "synthetic-native-boundary", pluginVersion: "7.0.4" });
  const d = { now: () => now, installedAt: vi.fn(async () => now - 2000),
    token: vi.fn(async () => "synthetic-not-a-real-token"),
    post: vi.fn(async (_body: any, _token: string, _signal: AbortSignal) => result) };
  return { context, abort, result, calls, sdk, d, switchOwner: () => { current = false; },
    emit: (event: string) => listener({ event, data: {} }) };
}
describe("actual SDK core event delivery and authenticated HTTP seam, synthetic native RPC", () => {
  it("sends only allowlisted business facts using actual logEvent; SDK/provider decides attribution", async () => {
    const f = fixture(); const response = await requestAppsFlyerAuthorization(f.context, f.d);
    await deliverAppsFlyerAuthorization(f.context, response, f.sdk, f.d.now);
    const events = f.calls.filter(c => c.method === "logEvent");
    expect(events).toHaveLength(2);
    expect(JSON.stringify(events)).toContain("sr_registration");
    expect(JSON.stringify(events)).toContain("sr_first_paid");
    expect(JSON.stringify(events)).toContain("4.99");
    expect(JSON.stringify(events)).not.toMatch(/user_A|synthetic-not-a-real-token|email|gps|fitness|media_source|openai_int/);
    expect(f.d.post.mock.calls[0][0].choiceAt).toBe(now - 1000);
    expect(f.d.post.mock.calls[0][1]).toBe("synthetic-not-a-real-token");
  });
  it.each(["wrong-generation", "future", "expired", "wrong-status", "bad-attribution", "old-event", "bad-id"])(
    "refuses %s response before SDK events", async mode => {
      const f = fixture();
      if (mode === "wrong-generation") f.result.generation = "other-generation";
      if (mode === "future") f.result.issuedAt++;
      if (mode === "expired") f.result.issuedAt -= 60_001;
      if (mode === "wrong-status") f.result.status = "denied";
      if (mode === "bad-attribution") (f.result as any).attribution = "server-verified";
      if (mode === "old-event") f.result.events[0].occurredAt -= 8 * 86400_000;
      if (mode === "bad-id") f.result.events[0].id = "untrusted";
      await deliverAppsFlyerAuthorization(f.context, f.result, f.sdk, f.d.now);
      expect(f.calls).toEqual([]);
    });
  it("does not upload or log after an account switch while token retrieval is pending", async () => {
    const f = fixture(); f.d.token.mockImplementation(async () => { f.switchOwner(); return "synthetic-other-token"; });
    expect(await requestAppsFlyerAuthorization(f.context, f.d)).toBeNull();
    expect(f.d.post).not.toHaveBeenCalled();
    await deliverAppsFlyerAuthorization(f.context, f.result, f.sdk, f.d.now);
    expect(f.calls).toEqual([]);
  });
  it("offline withdrawal posts only the tombstone, without installation access, native initialization or event", async () => {
    const f = fixture(); f.context.choice.allowed = false;
    await requestAppsFlyerAuthorization(f.context, f.d);
    expect(f.d.installedAt).not.toHaveBeenCalled();
    expect(f.d.post.mock.calls[0][0]).toEqual({
      allowed: false, generation: f.context.choice.generation, choiceAt: now - 1000,
      consentVersion: APPSFLYER_CONSENT_VERSION,
    });
    await deliverAppsFlyerAuthorization(f.context, f.result, f.sdk, f.d.now);
    expect(f.calls).toEqual([]);
  });
  it("abort, unauthenticated and network failures leave essential operations independent", async () => {
    const f = fixture(); f.abort.abort();
    expect(await requestAppsFlyerAuthorization(f.context, f.d)).toBeNull();
    expect(f.d.installedAt).not.toHaveBeenCalled();
    const g = fixture(); g.d.token.mockResolvedValue(null as any);
    expect(await requestAppsFlyerAuthorization(g.context, g.d)).toBeNull();
    expect(g.d.post).not.toHaveBeenCalled();
    const h = fixture(); h.d.post.mockRejectedValue(new Error("synthetic private provider error"));
    await expect(requestAppsFlyerAuthorization(h.context, h.d)).resolves.toBeNull();
  });
  it("withdrawal between native event calls suppresses the next event", async () => {
    const f = fixture();
    const sdk = { logEvent: vi.fn(async () => { f.abort.abort(); }) };
    await deliverAppsFlyerAuthorization(f.context, f.result, sdk, f.d.now);
    expect(sdk.logEvent).toHaveBeenCalledTimes(1);
  });
  it("ambiguous SDK rejection is not automatically retried", async () => {
    const f = fixture();
    const sdk = { logEvent: vi.fn(async () => { throw new Error("synthetic rejection"); }) };
    await expect(deliverAppsFlyerAuthorization(f.context, f.result, sdk, f.d.now)).resolves.toBeUndefined();
    expect(sdk.logEvent).toHaveBeenCalledTimes(1);
  });
  it.each([
    { revenue: "0" }, { revenue: "NaN" }, { product: "other-product" }, { currency: "GBP/private" },
  ])("refuses malformed payment %j without sending purchase", async patch => {
    const f = fixture(); f.result.events = [{ ...f.result.events[1], ...patch }];
    await deliverAppsFlyerAuthorization(f.context, f.result, f.sdk, f.d.now);
    expect(f.calls).toEqual([]);
  });
  it("controller executes authenticated SDK delivery without any claimed GCD source or premium API", async () => {
    const f = fixture(); let responseCount = 0;
    const readiness: AppsFlyerReadiness = { releaseVerified: true, nativePrivacyVerified: true,
      erasureVerified: true, freeAllowanceVerified: true, partnerOnlyVerified: true,
      allowanceExpiresAt: now + 60000, devKey: "synthetic-only", packageName: "uk.summitready.app" };
    const bindHint = vi.fn();
    const controller = createAppsFlyerPreparation({ now: () => now, readiness: () => readiness,
      readJournal: async () => null, writeJournal: async () => {}, loadSDK: async () => f.sdk, bindHint,
      authorize: async () => { responseCount++; return responseCount === 1 ? f.result : { ...f.result, events: [] }; },
    });
    const context = { owner: f.context.owner, choice: f.context.choice, online: true,
      androidInstalled: true, current: f.context.current };
    await controller.reconcile(context);
    f.emit("onSessionReady");
    for (let i = 0; i < 30; i++) await Promise.resolve();
    await controller.reconcile(context);
    expect(f.calls.filter(c => c.method === "start")).toHaveLength(1);
    expect(f.calls.filter(c => c.method === "logEvent")).toHaveLength(2);
    expect(bindHint).not.toHaveBeenCalled();
    expect(f.calls.find(c => c.method === "setSharingFilterForPartners")?.params).toEqual({ partners: ["all"] });
    controller.revoke();
    await controller.reconcile(context);
    expect(f.calls.filter(c => c.method === "logEvent")).toHaveLength(2);
  });
});
