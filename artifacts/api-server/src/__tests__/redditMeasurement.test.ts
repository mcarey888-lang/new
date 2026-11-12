import { afterEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { Server } from "node:http";
import { appsFlyerStore } from "../services/appsFlyerPreparation";
import { createRedditMeasurement, REDDIT_CONSENT_VERSION, REDDIT_MEASUREMENT_RELEASE_VERIFIED } from "../services/redditMeasurement";
import { createRedditMeasurementRouter } from "../routes/reddit-measurement";
import { compactMeasurement } from "../services/openaiMeasurementRetention";
import { sendRedditConversion } from "../services/redditConversions";
import { AF_INPUT, AF_NOW, AF_OWNER, transactionFixture } from "./fixtures/appsFlyerTransactionFixture";
import type { Receipt } from "../services/openaiMeasurement";

function fixture() {
  const f = transactionFixture();
  const input = { ...AF_INPUT, consentVersion: REDDIT_CONSENT_VERSION };
  const boundary = { ...f.boundary, ...appsFlyerStore(f.pool.asPool(), "reddit"),
    userCreatedAt: vi.fn(f.boundary.userCreatedAt),
    verifiedInstall: vi.fn(async (owner: string, uid: string) => ({
      owner, uid, app: "uk.summitready.app", mediaSource: "reddit_int",
      installedAt: AF_NOW - 1000, firstInstall: true, reengagement: false,
      originalAdReference: "synthetic-original-reddit-reference", verifiedAt: AF_NOW,
    })) };
  const service = createRedditMeasurement(boundary);
  const confirm = () => service.confirm(AF_OWNER, input, () => true, f.abort.signal);
  const state = () => (f.pool.rows.get(AF_OWNER) as any)?.reddit;
  const receipt: Receipt = { id: "synthetic-receipt", app_id: "appSYNTHETIC", app_user_id: AF_OWNER,
    type: "INITIAL_PURCHASE", environment: "PRODUCTION", store: "PLAY_STORE",
    product_id: "summit_ready_premium_monthly:monthly-base", transaction_id: "synthetic-first-payment",
    purchased_at_ms: AF_NOW, event_timestamp_ms: AF_NOW, period_type: "NORMAL",
    price_in_purchased_currency: 4.99, currency: "GBP" };
  return { ...f, input, boundary, service, confirm, state, receipt };
}
describe("Reddit verified business facts with actual committed store over synthetic pg wire", () => {
  it("has a hard false source lock and never forwards via the legacy sender", async () => {
    expect(REDDIT_MEASUREMENT_RELEASE_VERIFIED).toBe(false);
    const fetch = vi.spyOn(globalThis, "fetch");
    await expect(sendRedditConversion({ eventName: "purchase", eventAt: AF_NOW,
      conversionId: "synthetic", installId: "synthetic" })).rejects.toThrow("disabled");
    expect(fetch).not.toHaveBeenCalled(); fetch.mockRestore();
  });
  it("disabled and invalid owner cause zero storage, identity or provider reads", async () => {
    const f = fixture(); f.disable();
    expect(await f.confirm()).toBe("disabled"); expect(f.pool.trace).toEqual([]);
    expect(f.boundary.verifiedInstall).not.toHaveBeenCalled(); expect(f.send).not.toHaveBeenCalled();
    const g = fixture();
    expect(await g.service.confirm("guest", g.input, () => true, g.abort.signal)).toBe("denied");
    expect(g.pool.trace).toEqual([]);
  });
  it("unknown provenance cannot become attributed registration or payment", async () => {
    const f = fixture(); f.boundary.verifiedInstall.mockResolvedValue(null as any);
    expect(await f.confirm()).toBe("unattributed");
    expect(await f.service.receipt(AF_OWNER, f.receipt, true)).toBe("ignored");
    expect(f.send).not.toHaveBeenCalled();
  });
  it("does not reuse OpenAI consent, hints or source identity", async () => {
    const f = fixture();
    expect(await f.service.confirm(AF_OWNER, AF_INPUT, () => true, f.abort.signal)).toBe("denied");
    f.boundary.verifiedInstall.mockImplementation(async (owner, uid) => ({
      owner, uid, app: "uk.summitready.app", mediaSource: "openai_int",
      installedAt: AF_NOW - 1000, firstInstall: true, reengagement: false,
      originalAdReference: "synthetic-original-reddit-reference", verifiedAt: AF_NOW,
    }));
    expect(await f.confirm()).toBe("unattributed"); expect(f.send).not.toHaveBeenCalled();
  });
  it("a source label without original verified click provenance remains unattributed", async () => {
    const f = fixture();
    const original = f.boundary.verifiedInstall.getMockImplementation()!;
    f.boundary.verifiedInstall.mockImplementation(async (owner, uid) => ({
      ...await original(owner, uid), originalAdReference: "",
    }));
    expect(await f.confirm()).toBe("unattributed"); expect(f.send).not.toHaveBeenCalled();
  });
  it("takes registration from verified server identity and never treats a returning login as new", async () => {
    const f = fixture();
    expect(await f.confirm()).toBe("accepted");
    expect(f.send.mock.calls[0][1].name).toBe("sr_registration");
    expect(f.pool.trace.indexOf("COMMIT")).toBeLessThan(f.pool.trace.findIndex(x => x.startsWith("SEND:")));
    expect(f.pool.locks.size).toBe(0);
    const g = fixture(); g.boundary.userCreatedAt.mockResolvedValue(AF_NOW - 30 * 86400_000);
    expect(await g.confirm()).toBe("accepted"); expect(g.send).not.toHaveBeenCalled();
  });
  it("queues exactly one genuine first payment and repeated receipts/confirmations never resend it", async () => {
    const f = fixture(); await f.confirm();
    for (let i = 0; i < 3; i++) await f.service.receipt(AF_OWNER, f.receipt, true);
    await f.confirm(); await f.confirm();
    expect(f.send.mock.calls.filter(c => c[1].name === "sr_first_paid")).toHaveLength(1);
    expect(f.send.mock.calls.filter(c => c[1].name === "sr_registration")).toHaveLength(1);
    expect(f.send.mock.calls.find(c => c[1].name === "sr_first_paid")?.[1].revenue).toBe("4.99");
  });
  it.each([
    { type: "RENEWAL" }, { period_type: "TRIAL" }, { price_in_purchased_currency: 0 },
    { price_in_purchased_currency: -1 }, { environment: "SANDBOX" }, { app_id: "appOTHER" },
    { store: "APP_STORE" }, { product_id: "unapproved" }, { is_family_share: true },
    { offer_code: "PROMO" }, { purchased_at_ms: AF_NOW + 1 },
  ])("ignores ineligible paid claim %j", async delta => {
    const f = fixture(); await f.confirm();
    await f.service.receipt(AF_OWNER, { ...f.receipt, ...delta }, true);
    await f.confirm();
    expect(f.send.mock.calls.filter(c => c[1].name === "sr_first_paid")).toHaveLength(0);
  });
  it("allows a validated first charged trial conversion, not later normal renewal", async () => {
    const f = fixture(); await f.confirm();
    await f.service.receipt(AF_OWNER, { ...f.receipt, type: "RENEWAL", is_trial_conversion: true }, true);
    await f.confirm();
    expect(f.send.mock.calls.filter(c => c[1].name === "sr_first_paid")).toHaveLength(1);
  });
  it("withdrawal/old grants, refunds, retention and account deletion suppress future delivery", async () => {
    const f = fixture(); await f.confirm(); await f.service.receipt(AF_OWNER, f.receipt, true);
    await f.service.confirm(AF_OWNER, { ...f.input, allowed: false,
      generation: "00000000-0000-4000-8000-000000000002" }, () => true, f.abort.signal);
    expect(await f.confirm()).toBe("denied");
    expect(f.send).toHaveBeenCalledTimes(1);
    const g = fixture(); await g.confirm(); await g.service.receipt(AF_OWNER, g.receipt, true);
    await g.service.receipt(AF_OWNER, { ...g.receipt, type: "REFUND" }, true);
    await g.confirm(); expect(g.send).toHaveBeenCalledTimes(1);
    compactMeasurement(g.pool.rows.get(AF_OWNER)!);
    expect(g.state().retired).toBe(true); expect(g.state().uid).toBeUndefined();
    g.deleteOwner(); await expect(g.confirm()).rejects.toThrow();
    expect(g.pool.rows.get("user_OTHER")).toEqual(g.other);
  });
  it("reservation commit failure sends nothing; concurrent requests and uncertain sends do not duplicate", async () => {
    const f = fixture(); f.pool.failCommit = "rollback";
    await expect(f.confirm()).rejects.toThrow(); expect(f.send).not.toHaveBeenCalled();
    await Promise.allSettled(Array.from({ length: 16 }, () => f.confirm()));
    expect(f.send).toHaveBeenCalledTimes(1);
    const g = fixture(); g.send.mockRejectedValue(new Error("synthetic uncertain acceptance"));
    expect(await g.confirm()).toBe("unavailable");
    await g.confirm(); expect(g.send).toHaveBeenCalledTimes(1);
  });
});
const servers: Server[] = [];
afterEach(async () => { for (const s of servers.splice(0)) {
  s.closeAllConnections(); await new Promise<void>(r => s.close(() => r()));
} });
async function http(f: ReturnType<typeof fixture>, owner: string | null = AF_OWNER) {
  const app = express(); app.use(express.json());
  const auth = vi.fn(() => owner);
  app.use(createRedditMeasurementRouter(f.boundary, auth, () => "synthetic-webhook-authorization-only-1234"));
  const server = app.listen(0, "127.0.0.1"); servers.push(server);
  await new Promise<void>(r => server.once("listening", r));
  const address = server.address() as { port: number };
  return { auth, post: (path: string, body: unknown, authorized = false) =>
    fetch(`http://127.0.0.1:${address.port}${path}`, { method: "POST",
      headers: { "Content-Type": "application/json", ...(authorized ?
        { Authorization: "synthetic-webhook-authorization-only-1234" } : {}) },
      body: JSON.stringify(body) }) };
}
describe("actual Reddit Express consent/receipt boundary, local HTTP only", () => {
  it("rejects guests and forged purchase/consent fields before data work", async () => {
    const f = fixture(), guest = await http(f, null);
    expect((await guest.post("/reddit-measurement", f.input)).status).toBe(401);
    expect(f.pool.trace).toEqual([]);
    const owner = await http(f);
    expect((await owner.post("/reddit-measurement", { ...f.input, purchase: true, value: 4.99 })).status).toBe(400);
    expect(f.pool.trace).toEqual([]);
    expect((await owner.post("/reddit-measurement/revenuecat", { event: f.receipt })).status).toBe(401);
    expect(f.pool.trace).toEqual([]);
  });
  it("handles authenticated, ignored, duplicate, invalid and failing receipts with honest HTTP status", async () => {
    const f = fixture(), h = await http(f); await h.post("/reddit-measurement", f.input);
    for (const r of [f.receipt, f.receipt, { ...f.receipt, environment: "SANDBOX" }])
      expect((await h.post("/reddit-measurement/revenuecat", { event: r }, true)).status).toBe(200);
    expect((await h.post("/reddit-measurement/revenuecat", { event: {} }, true)).status).toBe(400);
    f.pool.failCommit = "rollback";
    expect((await h.post("/reddit-measurement/revenuecat", { event: f.receipt }, true)).status).toBe(503);
  });
  it("disabled checks precede identity, storage, secret and provider work", async () => {
    const f = fixture(); f.disable(); const h = await http(f);
    expect((await h.post("/reddit-measurement", f.input)).status).toBe(404);
    expect(h.auth).not.toHaveBeenCalled(); expect(f.pool.trace).toEqual([]);
    expect((await h.post("/reddit-measurement/revenuecat", {}, true)).status).toBe(404);
  });
});
