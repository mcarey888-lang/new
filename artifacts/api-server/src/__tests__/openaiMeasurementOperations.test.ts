import { afterEach, describe, expect, it, vi } from "vitest";
import express from "express";
import { createMeasurementAdminRouter } from "../routes/openai-measurement-admin";
import { measurementConfiguration, measurementSchemaReady, validateMeasurementProvider } from "../services/openaiMeasurementOperations";
import { cleanupMeasurement, compactMeasurement, scheduleMeasurementCleanup } from "../services/openaiMeasurementRetention";
import { createOpenAIMeasurement, emptyMeasurement, type Boundary } from "../services/openaiMeasurement";
import { createMeasurementRouter } from "../routes/openai-measurement";

afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });

describe("validation-only provider boundary", () => {
  const env = { OPENAI_ADS_VALIDATE_ONLY_ENABLED: "true", OPENAI_ADS_PIXEL_ID: "synthetic-pixel",
    OPENAI_ADS_CAPI_KEY: "synthetic-server-key" };
  it("hardcodes validation, synthetic identifiers and a fixed nonredirecting endpoint", async () => {
    const request = vi.fn(async () => ({ ok: true })) as any;
    expect(await validateMeasurementProvider(env, request, 100)).toBe("validated_only");
    const [url, options] = request.mock.calls[0];
    const body = JSON.parse(options.body);
    expect(url).toBe("https://bzr.openai.com/v1/events?pid=synthetic-pixel");
    expect(options.redirect).toBe("error");
    expect(body.validate_only).toBe(true);
    expect(body.events[0]).toEqual({
      id: expect.stringMatching(/^validation_only_/), type: "app_installed",
      timestamp_ms: 100, action_source: "mobile_app", opt_out: true,
      data: { type: "customer_action" },
    });
    expect(JSON.stringify(body)).not.toMatch(/oppref|email|owner|user_|fitness|gps/i);
  });
  it.each([{}, { OPENAI_ADS_VALIDATE_ONLY_ENABLED: "true" }])("does no provider work without opt-in/config %j", async input => {
    const request = vi.fn() as any;
    expect(["disabled", "missing_configuration"]).toContain(await validateMeasurementProvider(input, request));
    expect(request).not.toHaveBeenCalled();
  });
  it.each([false, "throw"])("sanitizes provider failure %s", async result => {
    const request = vi.fn(async () => {
      if (result === "throw") throw new Error("private provider details");
      return { ok: false };
    }) as any;
    expect(await validateMeasurementProvider(env, request)).toBe(result === "throw" ? "unavailable" : "rejected");
  });
  it("configuration contains presence flags only, not values", () => {
    const result = measurementConfiguration(env);
    expect(result.transmissionSourceLockOff).toBe(true);
    expect(JSON.stringify(result)).not.toMatch(/synthetic-pixel|synthetic-server-key/);
  });
});

describe("actual admin router HTTP boundary", () => {
  async function request(path: string, method: string, key?: string) {
    const ready = vi.fn(async () => true), validate = vi.fn(async () => "validated_only" as const);
    const app = express();
    app.use("/ops", createMeasurementAdminRouter({ ready, validate }));
    const server = app.listen(0, "127.0.0.1");
    await new Promise<void>(resolve => server.on("listening", resolve));
    try {
      const address = server.address() as { port: number };
      const response = await fetch(`http://127.0.0.1:${address.port}/ops/${path}`, {
        method, headers: key ? { "x-vx-admin-key": key } : {},
      });
      return { response, text: await response.text(), ready, validate };
    } finally { await new Promise<void>(resolve => server.close(() => resolve())); }
  }
  it.each(["diagnostic", "validate-only"])("denies guest/ordinary user before data/provider for %s", async path => {
    vi.stubEnv("ADMIN_API_KEY", "synthetic-admin");
    for (const key of [undefined, "ordinary-user"]) {
      const r = await request(path, path === "diagnostic" ? "GET" : "POST", key);
      expect(r.response.status).toBe(401);
      expect(r.ready).not.toHaveBeenCalled(); expect(r.validate).not.toHaveBeenCalled();
    }
  });
  it("missing administrator configuration fails closed", async () => {
    vi.stubEnv("ADMIN_API_KEY", ""); vi.stubEnv("VIRTUAL_ENGINE_ADMIN_KEY", "");
    const r = await request("diagnostic", "GET", "any");
    expect(r.response.status).toBe(503); expect(r.ready).not.toHaveBeenCalled();
  });
  it("trusted administrator sees sanitized metadata and can request validation only", async () => {
    vi.stubEnv("ADMIN_API_KEY", "synthetic-admin");
    const r = await request("diagnostic", "GET", "synthetic-admin");
    expect(r.response.status).toBe(200); expect(r.response.headers.get("cache-control")).toBe("no-store");
    expect(JSON.parse(r.text).database).toBe("ready");
    expect(JSON.parse(r.text).release.revision).toBeNull();
    expect((await request("validate-only", "POST", "synthetic-admin")).text).toContain("validated_only");
  });
});

describe("retention / replay / payment safety", () => {
  function fixture() {
    let now = 1_800_000_000_000;
    const state = emptyMeasurement(), claims = new Set<string>();
    const b: Boundary = { enabled: () => true, now: () => now,
      locked: async (_owner, fn) => fn(state, async () => {}, async key => { claims.add(key); return true; }),
      appId: "synthetic-app", products: new Set(["synthetic-product"]),
      userCreatedAt: async () => 1_800_000_000_000, send: vi.fn(async () => {}) };
    const service = createOpenAIMeasurement(b), owner = "user_synthetic";
    const grant = { action: "grant" as const, generation: "g1", choiceAt: now,
      consentVersion: "openai-android-v1", oppref: "original+click", installedAt: now };
    const receipt = { id: "r1", app_id: b.appId, app_user_id: owner, type: "INITIAL_PURCHASE",
      environment: "PRODUCTION", store: "PLAY_STORE", product_id: "synthetic-product",
      transaction_id: "tx1", purchased_at_ms: now, event_timestamp_ms: now,
      period_type: "NORMAL", price_in_purchased_currency: 4.99, currency: "GBP" };
    return { state, service, b, owner, grant, receipt, claims, advance: (days: number) => { now += days * 86400_000; } };
  }
  it("compacts raw attribution/payloads but retains exact withdrawal ordering and milestone keys", () => {
    const f = fixture();
    Object.assign(f.state, { consent: true, generation: "unchanged", choiceAt: 123,
      oppref: "private-reference", installedAt: 100, blockedTransactions: ["hash"] });
    compactMeasurement(f.state);
    expect(f.state).toMatchObject({ consent: false, retired: true, choiceAt: 123,
      generation: "unchanged", paymentSuppressed: true, blockedTransactions: [] });
    expect(f.state).not.toHaveProperty("oppref"); expect(f.state).not.toHaveProperty("installedAt");
  });
  it("retired acquisition cannot replay or regrant, or report a second subscriber", async () => {
    const f = fixture();
    await f.service.intake(f.owner, f.grant);
    await f.service.receipt(f.owner, f.receipt);
    await f.service.intake(f.owner, f.grant);
    expect(f.b.send).toHaveBeenCalledTimes(3);
    f.advance(91);
    expect(await f.service.intake(f.owner, f.grant)).toBe("denied");
    expect(f.state.retired).toBe(true);
    expect(await f.service.intake(f.owner, { ...f.grant, generation: "g2", choiceAt: f.b.now(),
      installedAt: f.b.now() })).toBe("denied");
    expect(await f.service.receipt(f.owner, { ...f.receipt, purchased_at_ms: f.b.now(),
      event_timestamp_ms: f.b.now(), transaction_id: "tx2" })).toBe("ignored");
    expect(f.b.send).toHaveBeenCalledTimes(3);
  });
  it("bounds suppression and transaction claims despite repeated receipts", async () => {
    const f = fixture(); await f.service.intake(f.owner, f.grant);
    await f.service.receipt(f.owner, f.receipt);
    await f.service.receipt(f.owner, { ...f.receipt, transaction_id: "tx2" });
    expect(f.claims.size).toBe(2); // one installation + one payment
    for (let n = 0; n < 20; n++) await f.service.receipt(f.owner,
      { ...f.receipt, type: "CANCELLATION", transaction_id: `tx${n}` });
    expect(f.state.blockedTransactions).toEqual([]);
    expect(f.state.events.find(e => e.key === "first_payment")?.status).toBe("cancelled");
  });
  it("refund after delivery leaves a gross milestone, never emits a fabricated correction", async () => {
    const f = fixture(); await f.service.intake(f.owner, f.grant);
    await f.service.receipt(f.owner, f.receipt); await f.service.intake(f.owner, f.grant);
    await f.service.receipt(f.owner, { ...f.receipt, type: "CANCELLATION",
      price_in_purchased_currency: -4.99 });
    expect(f.state.events.find(e => e.key === "first_payment")?.status).toBe("sent");
    expect(f.b.send).toHaveBeenCalledTimes(3);
  });
  it("disabled scheduler creates no work; enabled scheduler never overlaps or leaks errors", async () => {
    vi.useFakeTimers();
    const run = vi.fn(async () => 2), report = vi.fn();
    scheduleMeasurementCleanup(() => false, run, report, 10);
    expect(run).not.toHaveBeenCalled();
    let reject!: (reason: Error) => void;
    run.mockImplementationOnce(() => new Promise((_resolve, r) => { reject = r; }));
    const stop = scheduleMeasurementCleanup(() => true, run, report, 10);
    await vi.advanceTimersByTimeAsync(100);
    expect(run).toHaveBeenCalledTimes(1);
    reject(new Error("private database details"));
    await vi.advanceTimersByTimeAsync(1);
    expect(report).toHaveBeenCalledWith("unavailable");
    await vi.advanceTimersByTimeAsync(10); stop();
    expect(report).toHaveBeenCalledWith("ok", 2);
  });
  it("schema probe uses metadata only, never DDL or customer rows", async () => {
    const query = vi.fn(async () => ({ rows: [{ ready: true }] }));
    expect(await measurementSchemaReady({ query } as any)).toBe(true);
    expect(query.mock.calls[0]?.length).toBe(1);
  });
  it.each([false, true])("cleanup failure is sanitized; rollback failure discards connection %s", async rollbackFails => {
    const release = vi.fn();
    const query = vi.fn(async (sql: string) => {
      if (sql === "BEGIN") return { rows: [] };
      if (sql === "ROLLBACK" && !rollbackFails) return { rows: [] };
      throw new Error("private database identifiers and nested details");
    });
    const pool = { connect: async () => ({ query, release }) };
    await expect(cleanupMeasurement(pool as any)).rejects.toThrow(/^Measurement cleanup unavailable$/);
    expect(release).toHaveBeenCalledWith(rollbackFails);
  });
  it("documented null currency/price on refund can still suppress safely", async () => {
    const f = fixture(); await f.service.intake(f.owner, f.grant);
    await f.service.receipt(f.owner, f.receipt);
    const router = createMeasurementRouter(f.b, () => f.owner,
      () => "synthetic-webhook-authorization-long-enough");
    const layer = (router as any).stack.find((l: any) => l.route?.path.endsWith("/revenuecat"));
    const res: any = { sendStatus: vi.fn(), status: vi.fn() };
    await layer.route.stack[0].handle({
      get: () => "synthetic-webhook-authorization-long-enough",
      body: { event: { ...f.receipt, type: "CANCELLATION", cancel_reason: "CUSTOMER_SUPPORT",
        currency: null, price_in_purchased_currency: null } },
    }, res);
    expect(res.sendStatus).toHaveBeenCalledWith(202);
    expect(f.state.paymentSuppressed).toBe(true);
  });
});
