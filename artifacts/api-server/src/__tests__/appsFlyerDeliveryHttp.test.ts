import express from "express";
import type { Server } from "node:http";
import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("@clerk/express", () => ({ getAuth: () => ({ userId: null }),
  clerkClient: { users: { getUser: vi.fn() } } }));
import { createAppsFlyerRouter, appsFlyerDeliveryEnabled } from "../routes/appsflyer-measurement";
import { emptyAppsFlyer, type AppsFlyerState } from "../services/appsFlyerState";

const now = 1_800_000_000_000, day = 86400_000;
const generation = "00000000-0000-4000-8000-000000000001";
const secret = "synthetic-local-webhook-auth-not-real";
const servers: Server[] = [];
const json = async (response: Response): Promise<any> => response.json();
afterEach(async () => { for (const s of servers.splice(0)) await new Promise<void>(r => s.close(() => r())); });
async function fixture() {
  let clock = now, enabled = true;
  const states = new Map<string, AppsFlyerState>(), claims = new Map<string, string>();
  const locked = vi.fn(async (owner: string, run: any) => {
    const state = states.get(owner) ?? emptyAppsFlyer(); states.set(owner, state);
    return run(state, async () => {}, async (key: string) => {
      if (claims.has(key) && claims.get(key) !== owner) return false;
      claims.set(key, owner); return true;
    });
  });
  const created = vi.fn(async () => now - 500);
  const b = { enabled: () => enabled, now: () => clock, locked,
    userCreatedAt: created, revenueCatApp: "appSYNTHETIC",
    products: new Set(["summit_ready_premium_monthly:monthly-base"]) };
  const app = express(); app.use(express.json());
  app.use(createAppsFlyerRouter(b, req => req.get("x-synthetic-owner"), () => secret));
  const server = app.listen(0, "127.0.0.1"); servers.push(server);
  await new Promise<void>(r => server.once("listening", r));
  const url = `http://127.0.0.1:${(server.address() as any).port}/appsflyer-measurement`;
  const input = { allowed: true, generation, choiceAt: now,
    consentVersion: "appsflyer-openai-android-v1", uid: "1800000000000-1234567", installedAt: now - 1000 };
  const call = (body: unknown = input, owner: string | null = "user_A") => fetch(url, {
    method: "POST", headers: { "content-type": "application/json", ...(owner ? { "x-synthetic-owner": owner } : {}) },
    body: JSON.stringify(body),
  });
  const receipt = (patch = {}) => ({ id: "synthetic-receipt", app_id: "appSYNTHETIC",
    app_user_id: "user_A", type: "INITIAL_PURCHASE", environment: "PRODUCTION", store: "PLAY_STORE",
    product_id: "summit_ready_premium_monthly:monthly-base", transaction_id: "synthetic-transaction",
    purchased_at_ms: clock, event_timestamp_ms: clock, period_type: "NORMAL",
    price_in_purchased_currency: 4.99, currency: "GBP", ...patch });
  const webhook = (body: unknown = { event: receipt() }, auth: string | null = secret) => fetch(`${url}/revenuecat`, {
    method: "POST", headers: { "content-type": "application/json", ...(auth ? { authorization: auth } : {}) },
    body: JSON.stringify(body),
  });
  return { b, locked, created, call, input, receipt, webhook, states,
    off: () => { enabled = false; }, advance: (days: number) => { clock += days * day; } };
}
describe("real Express SDK authorization, synthetic auth/receipts; no provider or database", () => {
  it("source lock stays off; disabled/guest/invalid config never reaches state or Clerk", async () => {
    expect(appsFlyerDeliveryEnabled()).toBe(false);
    const f = await fixture();
    expect((await f.call(undefined, null)).status).toBe(401);
    expect((await f.call({ ...f.input, uid: "invalid" })).status).toBe(400);
    expect(f.locked).not.toHaveBeenCalled(); expect(f.created).not.toHaveBeenCalled();
    f.off(); expect((await f.call()).status).toBe(404);
    expect((await f.webhook()).status).toBe(404); expect(f.locked).not.toHaveBeenCalled();
  });
  it("authorizes exactly one registration, explicitly MMP-decided, without attribution API proof", async () => {
    const f = await fixture();
    const r = await f.call(); expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    const body = await json(r);
    expect(body.attribution).toBe("mmp-decides");
    expect(body.events.map((e: any) => e.name)).toEqual(["sr_registration"]);
    expect(body.events[0].occurredAt).toBe(now - 500);
    expect(JSON.stringify(body)).not.toMatch(/media_source|openai_int|appsflyer_id|user_A|email|gps/);
    expect((await json(await f.call())).events).toEqual([]);
  });
  it("authentic receipt queues once, day-eight payment authorizes once without premium API or consent redating", async () => {
    const f = await fixture(); await f.call(); f.advance(8);
    expect((await f.webhook()).status).toBe(200);
    expect((await f.webhook()).status).toBe(200);
    const body = await json(await f.call());
    expect(body.events).toHaveLength(1); expect(body.events[0]).toMatchObject({
      name: "sr_first_paid", revenue: "4.99", currency: "GBP", occurredAt: now + 8 * day,
    });
    expect((await json(await f.call())).events).toEqual([]);
    expect(f.states.get("user_A")!.choiceAt).toBe(now);
  });
  it("webhook guest/bad auth/invalid/failure are distinct; never acknowledge a failed receipt as processed", async () => {
    const f = await fixture();
    expect((await f.webhook(undefined, null)).status).toBe(401);
    expect((await f.webhook(undefined, "wrong")).status).toBe(401);
    expect((await f.webhook({ event: {} })).status).toBe(400);
    expect(f.locked).not.toHaveBeenCalled();
    await f.call();
    f.locked.mockRejectedValueOnce(new Error("synthetic private nested provider/database details"));
    const response = await f.webhook();
    expect(response.status).toBe(503); expect(await response.text()).not.toContain("nested");
  });
  it.each([
    { type: "RENEWAL" }, { period_type: "TRIAL" }, { environment: "SANDBOX" },
    { store: "APP_STORE" }, { price_in_purchased_currency: 0 }, { is_family_share: true },
    { app_id: "wrong" }, { product_id: "wrong" }, { aliases: ["user_B"] }, { offer_code: "promo" },
  ])("acknowledges but does not authorize ineligible receipt %j", async patch => {
    const f = await fixture(); await f.call();
    expect((await f.webhook({ event: f.receipt(patch) })).status).toBe(200);
    expect((await json(await f.call())).events).toEqual([]);
  });
  it("positive trial conversion qualifies; pending refunded payment cannot be handed to SDK", async () => {
    const f = await fixture(); await f.call();
    await f.webhook({ event: f.receipt({ type: "RENEWAL", is_trial_conversion: true }) });
    await f.webhook({ event: f.receipt({ type: "REFUND" }) });
    expect((await json(await f.call())).events).toEqual([]);
  });
  it("newer delayed offline withdrawal denies old grants, account switch cannot reuse the installation", async () => {
    const f = await fixture(); await f.call(); f.advance(10);
    const withdrawn = { ...f.input, allowed: false, choiceAt: now + day,
      generation: "00000000-0000-4000-8000-000000000002" };
    expect((await json(await f.call(withdrawn))).status).toBe("withdrawn");
    expect((await f.call()).status).toBe(403);
    expect((await f.call({ ...f.input, choiceAt: now + 10 * day }, "user_B")).status).toBe(200);
    expect(f.states.get("user_B")!.events).toEqual([]); // old install cannot enroll a new owner
    expect(f.states.get("user_A")!.uid).toBeUndefined();
  });
  it("missing app mapping fails closed and exceptions return no raw detail", async () => {
    const f = await fixture(); f.b.revenueCatApp = "";
    expect((await f.call()).status).toBe(503);
    expect(f.locked).not.toHaveBeenCalled(); expect(f.created).not.toHaveBeenCalled();
  });
  it("a fresh installation cannot be claimed by two authenticated accounts", async () => {
    const f = await fixture(); await f.call();
    expect((await f.call(f.input, "user_B")).status).toBe(403);
    expect(f.states.get("user_B")!.events).toEqual([]);
    expect((await json(await f.call())).events).toEqual([]);
  });
  it("returning accounts never become new registrations and cannot qualify a first-paid acquisition", async () => {
    const f = await fixture(); f.created.mockResolvedValue(now - 30 * day);
    expect((await json(await f.call())).events).toEqual([]);
    expect((await f.webhook()).status).toBe(200);
    expect((await json(await f.call())).events).toEqual([]);
  });
});
