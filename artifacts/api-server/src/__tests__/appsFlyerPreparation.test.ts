import { describe, expect, it, vi } from "vitest";
import { createAppsFlyerMeasurement, appsFlyerS2SPayload, AF_CONSENT_VERSION,
  APPSFLYER_RELEASE_VERIFIED, type VerifiedAppsFlyerInstall } from "../services/appsFlyerPreparation";
import { emptyAppsFlyer, type AppsFlyerState } from "../services/appsFlyerState";
import type { Receipt } from "../services/openaiMeasurement";
const DAY = 86400_000, start = 1_800_000_000_000;
function fixture() {
  let now = start;
  const states = new Map<string, AppsFlyerState>(), claims = new Map<string, string>();
  const send = vi.fn(async (_uid: string, _event: any, _signal: AbortSignal) => {});
  const fact: VerifiedAppsFlyerInstall = { owner: "user_A", uid: "1800000000000-1234567",
    app: "uk.summitready.app", mediaSource: "openai_int", installedAt: start - 1000, firstInstall: true, reengagement: false };
  const b = { enabled: () => true, now: () => now, revenueCatApp: "appSYNTHETIC",
    products: new Set(["synthetic_product"]), send,
    verifiedInstall: vi.fn(async () => fact as VerifiedAppsFlyerInstall | null),
    userCreatedAt: vi.fn(async () => start - 500),
    locked: async <T>(owner: string, run: (s: AppsFlyerState, save: () => Promise<void>,
      claim: (key: string) => Promise<boolean>) => Promise<T>) => {
      const s = states.get(owner) ?? emptyAppsFlyer(); states.set(owner, s);
      return run(s, async () => {}, async key => {
        if (claims.has(key) && claims.get(key) !== owner) return false;
        claims.set(key, owner); return true;
      });
    },
  };
  const service = createAppsFlyerMeasurement(b), signal = new AbortController();
  const input = { allowed: true, generation: "synthetic-generation-A", choiceAt: start,
    consentVersion: AF_CONSENT_VERSION, uid: fact.uid };
  const confirm = () => service.confirm("user_A", input, () => true, signal.signal);
  const receipt = (): Receipt => ({ id: "synthetic_receipt", app_id: "appSYNTHETIC", app_user_id: "user_A",
    type: "INITIAL_PURCHASE", environment: "PRODUCTION", store: "PLAY_STORE", product_id: "synthetic_product",
    transaction_id: "synthetic-transaction", purchased_at_ms: now, event_timestamp_ms: now,
    period_type: "NORMAL", price_in_purchased_currency: 4.99, currency: "GBP" });
  return { b, service, states, send, fact, input, confirm, receipt, signal, advance: (days: number) => { now += days * DAY; } };
}
describe("AppsFlyer server preparation, synthetic boundaries — NOT provider delivery", () => {
  it("release stays off and disabled/guest calls have no store/provider side effects", async () => {
    expect(APPSFLYER_RELEASE_VERIFIED).toBe(false);
    const f = fixture(); f.b.enabled = () => false;
    expect(await f.confirm()).toBe("disabled"); expect(f.states.size).toBe(0);
    f.b.enabled = () => true;
    expect(await f.service.confirm("guest", f.input, () => true, f.signal.signal)).toBe("denied");
    expect(f.states.size).toBe(0); expect(f.b.verifiedInstall).not.toHaveBeenCalled();
  });
  it("missing app/products configuration fails before data/provider work", async () => {
    const f = fixture(); f.b.revenueCatApp = "";
    expect(await f.confirm()).toBe("disabled"); expect(f.states.size).toBe(0);
    const g = fixture(); g.b.products.clear();
    expect(await g.confirm()).toBe("disabled"); expect(g.states.size).toBe(0);
  });
  it("one registration attempt and one genuinely paid attempt, never a manual install event", async () => {
    const f = fixture(); expect(await f.confirm()).toBe("accepted");
    expect(await f.confirm()).toBe("accepted");
    expect(await f.service.receipt("user_A", f.receipt(), true)).toBe("accepted");
    expect(f.send).toHaveBeenCalledTimes(1); // receipt only queues
    await f.confirm(); await f.confirm();
    expect(f.send.mock.calls.map(c => c[1].name)).toEqual(["sr_registration", "sr_first_paid"]);
    expect(f.send.mock.calls[1][1].id).toMatch(/^[a-f0-9]{64}$/);
    expect(await f.service.receipt("user_A", { ...f.receipt(), transaction_id: "another" }, true)).toBe("ignored");
  });
  it("day-eight fresh first payment is delivered without re-dating old consent/install/registration", async () => {
    const f = fixture(); await f.confirm(); f.advance(8);
    expect(await f.service.receipt("user_A", f.receipt(), true)).toBe("accepted");
    expect(await f.confirm()).toBe("accepted");
    expect(f.send.mock.calls.map(c => c[1].name)).toEqual(["sr_registration", "sr_first_paid"]);
    expect(f.states.get("user_A")?.choiceAt).toBe(start);
    expect(f.states.get("user_A")?.events[0].at).toBe(start - 500);
  });
  it("offline day-one withdrawal received day-ten wins; stale grant and later regrant cannot revive acquisition", async () => {
    const f = fixture(); await f.confirm(); f.advance(10);
    const revoked = { ...f.input, allowed: false, generation: "synthetic-withdrawal", choiceAt: start + DAY };
    expect(await f.service.confirm("user_A", revoked, () => true, f.signal.signal)).toBe("withdrawn");
    expect(await f.confirm()).toBe("denied");
    expect(await f.service.confirm("user_A", { ...f.input, choiceAt: start + 10 * DAY, generation: "synthetic-new-grant" },
      () => true, f.signal.signal)).toBe("denied");
    expect(f.states.get("user_A")?.uid).toBeUndefined();
  });
  it("tie-time withdrawal wins but a mismatched confirmation cannot refresh consent", async () => {
    const f = fixture(); await f.confirm();
    expect(await f.service.confirm("user_A", { ...f.input, generation: "synthetic-other-gen" },
      () => true, f.signal.signal)).toBe("denied");
    expect(await f.service.confirm("user_A", { ...f.input, allowed: false, generation: "synthetic-withdrawn" },
      () => true, f.signal.signal)).toBe("withdrawn");
    expect(await f.confirm()).toBe("denied");
  });
  it.each([
    { type: "RENEWAL" }, { period_type: "TRIAL" }, { environment: "SANDBOX" },
    { app_id: "other" }, { product_id: "other" }, { price_in_purchased_currency: 0 },
    { price_in_purchased_currency: -1 }, { is_family_share: true }, { offer_code: "promo" },
    { store: "APP_STORE" }, { aliases: ["user_B"] }, { transaction_id: "" },
    { purchased_at_ms: start + 1 }, { event_timestamp_ms: start + 1 },
    { currency: "BAD" }, { type: "TRANSFER" },
  ])("does not count ineligible receipt %j", async patch => {
    const f = fixture(); await f.confirm();
    expect(await f.service.receipt("user_A", { ...f.receipt(), ...patch }, true)).toBe("ignored");
    expect(f.send).toHaveBeenCalledTimes(1);
  });
  it("positive first trial conversion qualifies, but unauthenticated receipts cannot queue it", async () => {
    const f = fixture(); await f.confirm();
    const r = { ...f.receipt(), type: "RENEWAL", is_trial_conversion: true };
    expect(await f.service.receipt("user_A", r, false)).toBe("ignored");
    expect(await f.service.receipt("user_A", r, true)).toBe("accepted");
  });
  it.each(["Organic", "other_int", "unknown"])("rejects %s server attribution", async source => {
    const f = fixture(); f.fact.mediaSource = source;
    expect(await f.confirm()).toBe("unattributed"); expect(f.send).not.toHaveBeenCalled();
    expect(await f.service.receipt("user_A", f.receipt(), true)).toBe("ignored");
  });
  it("missing verification, returning login, re-engagement and cross-owner SDK IDs never become new acquisitions", async () => {
    const f = fixture(); f.b.verifiedInstall.mockResolvedValue(null);
    expect(await f.confirm()).toBe("unattributed");
    const g = fixture(); g.b.userCreatedAt.mockResolvedValue(start - 30 * DAY); await g.confirm();
    expect(g.send).not.toHaveBeenCalled();
    const h = fixture(); h.fact.reengagement = true; expect(await h.confirm()).toBe("unattributed");
    const j = fixture(); j.fact.owner = "user_B"; expect(await j.confirm()).toBe("unattributed");
  });
  it("refund suppresses a pending first payment without pretending to reverse a delivered one", async () => {
    const f = fixture(); await f.confirm(); await f.service.receipt("user_A", f.receipt(), true);
    expect(await f.service.receipt("user_A", { ...f.receipt(), type: "REFUND" }, true)).toBe("suppressed");
    await f.confirm(); expect(f.send).toHaveBeenCalledTimes(1);
  });
  it("ambiguous provider failure has a stable reservation and is NOT retried or allowed to break purchases", async () => {
    const f = fixture(); f.send.mockRejectedValueOnce(new Error("synthetic private provider detail"));
    expect(await f.confirm()).toBe("unavailable");
    expect(await f.confirm()).toBe("accepted"); expect(f.send).toHaveBeenCalledTimes(1);
    expect(f.states.get("user_A")?.events[0].status).toBe("attempted");
  });
  it("consent change during verification prevents any send; future/invalid timestamps are denied", async () => {
    const f = fixture(); f.signal.abort();
    expect(await f.confirm()).toBe("denied"); expect(f.send).not.toHaveBeenCalled();
    const g = fixture(); g.input.choiceAt = start + 1; expect(await g.confirm()).toBe("denied");
    g.input.choiceAt = NaN; expect(await g.confirm()).toBe("denied");
  });
  it("S2S payload is minimal, stable and ALL-sharing-blocked; no contact/location/owner data", async () => {
    const f = fixture(); await f.confirm(); await f.service.receipt("user_A", f.receipt(), true);
    const e = f.states.get("user_A")!.events[1];
    const payload = appsFlyerS2SPayload(f.fact.uid, e, "16");
    expect(payload.sharing_filter).toBe("all"); expect(payload.aie).toBe(false);
    expect(payload.eventValue).toEqual({ af_customer_event_id: e.id,
      af_revenue: "4.99", af_currency: "GBP", af_content_id: "synthetic_product" });
    expect(JSON.stringify(payload)).not.toMatch(/user_A|email|phone|gps|fitness|coaching|advertising_id/);
  });
});
