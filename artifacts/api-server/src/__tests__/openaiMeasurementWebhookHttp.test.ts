import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import express from "express";
import { createMeasurementRouter } from "../routes/openai-measurement";
import { emptyMeasurement, type Boundary } from "../services/openaiMeasurement";

const webhookAuthorization = "synthetic-only-webhook-authorization-long-enough";
const setup = JSON.parse(readFileSync(new URL("../../../../docs/reviews/OPENAI-ADS-PUBLIC-SETUP.json", import.meta.url), "utf8"));
const products = setup.products as string[];
function fixture() {
  const now = 1_800_000_000_000;
  const state = Object.assign(emptyMeasurement(), {
    consent: true, generation: "synthetic-generation", choiceAt: now - 1000,
    grantedAt: now - 1000, installedAt: now - 2000, oppref: "synthetic-only-reference",
    events: [{ key: "install", status: "sent" as const },
      { key: "registration", status: "sent" as const }],
  });
  const claims = new Set<string>();
  const b: Boundary = {
    enabled: () => true, now: () => now,
    locked: vi.fn(async (_owner, run) => run(state, async () => {}, async (key: string) => {
      claims.add(key); return true;
    })),
    userCreatedAt: vi.fn(async () => now - 1500), send: vi.fn(async () => {}),
    appId: setup.revenueCatAndroidAppId,
    products: new Set(products),
  };
  const event = {
    id: "synthetic-receipt", app_id: b.appId, app_user_id: "user_synthetic",
    type: "INITIAL_PURCHASE", environment: "PRODUCTION", store: "PLAY_STORE",
    product_id: "summit_ready_premium_monthly:monthly-base", transaction_id: "synthetic-tx",
    purchased_at_ms: now, event_timestamp_ms: now, period_type: "NORMAL",
    price_in_purchased_currency: 4.99, currency: "GBP",
  };
  return { b, state, claims, event };
}

/** Actual Express HTTP responses, real exported route/service, injected synthetic
 * persistence only. No Clerk/RevenueCat/OpenAI or existing database calls.
 */
async function withServer(run: (post: (body: unknown, authorization?: string) => Promise<Response>,
  f: ReturnType<typeof fixture>) => Promise<void>) {
  const f = fixture(), app = express();
  app.use(express.json());
  app.use(createMeasurementRouter(f.b, () => null, () => webhookAuthorization));
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>(resolve => server.once("listening", resolve));
  try {
    const address = server.address() as { port: number };
    const post = (body: unknown, authorization: string | undefined = webhookAuthorization) =>
      fetch(`http://127.0.0.1:${address.port}/openai-measurement/revenuecat`, {
        method: "POST", headers: { "Content-Type": "application/json",
          ...(authorization ? { Authorization: authorization } : {}) },
        body: JSON.stringify(body),
      });
    await run(post, f);
  } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
}

describe("RevenueCat exact HTTP 200 acknowledgement contract", () => {
  it.each(products)("successful eligible %s receipt returns 200, queues only, never sends a conversion", async product_id => {
    await withServer(async (post, f) => {
      expect((await post({ event: { ...f.event, product_id } })).status).toBe(200);
      expect(f.state.events.find(e => e.key === "first_payment")?.status).toBe("pending");
      expect(f.b.send).not.toHaveBeenCalled();
    });
  });
  it.each([{ environment: "SANDBOX" }, { app_id: "wrong-app" }, { type: "RENEWAL" }])(
    "permanently ignored receipt is acknowledged 200: %j", async changes => {
      await withServer(async (post, f) => {
        expect((await post({ event: { ...f.event, ...changes } })).status).toBe(200);
        expect(f.state.events).toHaveLength(2);
        expect(f.b.send).not.toHaveBeenCalled();
      });
    });
  it("duplicate receipt returns 200 without another payment milestone/claim", async () => {
    await withServer(async (post, f) => {
      expect((await post({ event: f.event })).status).toBe(200);
      expect((await post({ event: f.event })).status).toBe(200);
      expect(f.state.events.filter(e => e.key === "first_payment")).toHaveLength(1);
      expect(f.claims.size).toBe(1); expect(f.b.send).not.toHaveBeenCalled();
    });
  });
  it.each(["", "invalid-authorization"])("denied authorization returns 401 without downstream work: %j", async authorization => {
    await withServer(async (post, f) => {
      expect((await post({ event: f.event }, authorization)).status).toBe(401);
      expect(f.b.locked).not.toHaveBeenCalled(); expect(f.b.send).not.toHaveBeenCalled();
    });
  });
  it("invalid receipt returns 400 without downstream work", async () => {
    await withServer(async (post, f) => {
      expect((await post({ event: { ...f.event, purchased_at_ms: "not-a-time" } })).status).toBe(400);
      expect(f.b.locked).not.toHaveBeenCalled();
    });
  });
  it("processing failure remains 503, safe to retry, never masquerades as success", async () => {
    await withServer(async (post, f) => {
      vi.mocked(f.b.locked).mockRejectedValueOnce(new Error("synthetic private nested provider/database details"));
      const failed = await post({ event: f.event });
      expect(failed.status).toBe(503);
      expect(await failed.text()).not.toMatch(/private|nested|provider|database/);
      expect((await post({ event: f.event })).status).toBe(200);
      expect(f.state.events.filter(e => e.key === "first_payment")).toHaveLength(1);
    });
  });
  it("source-disabled route is 404 with no data work", async () => {
    await withServer(async (post, f) => {
      f.b.enabled = () => false;
      expect((await post({ event: f.event })).status).toBe(404);
      expect(f.b.locked).not.toHaveBeenCalled();
    });
  });
  it("disabled between route gate and receipt gate is 503, not a false acknowledgement", async () => {
    await withServer(async (post, f) => {
      f.b.enabled = vi.fn().mockReturnValueOnce(true).mockReturnValue(false);
      expect((await post({ event: f.event })).status).toBe(503);
      expect(f.b.locked).not.toHaveBeenCalled();
    });
  });
  it("suppressed refund receipt returns 200 and cancels an unsent payment", async () => {
    await withServer(async (post, f) => {
      expect((await post({ event: f.event })).status).toBe(200);
      expect((await post({ event: { ...f.event, type: "CANCELLATION",
        cancel_reason: "CUSTOMER_SUPPORT", price_in_purchased_currency: null, currency: null } })).status).toBe(200);
      expect(f.state.events.find(e => e.key === "first_payment")?.status).toBe("cancelled");
      expect(f.b.send).not.toHaveBeenCalled();
    });
  });
});
