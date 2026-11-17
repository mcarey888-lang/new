import express from "express";
import type { Server } from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import { createAppsFlyerRouter } from "../routes/appsflyer-measurement";
import { appsFlyerStore } from "../services/appsFlyerPreparation";
import { AF_INPUT, AF_NOW, AF_OWNER, transactionFixture } from "./fixtures/appsFlyerTransactionFixture";
const servers: Server[] = [];
afterEach(async () => { for (const s of servers.splice(0)) {
  s.closeAllConnections(); await new Promise<void>((r, j) => s.close(e => e ? j(e) : r()));
} });
async function setup(partner: "openai" | "reddit") {
  const f = transactionFixture(); let clock = AF_NOW;
  const b = { ...f.boundary, ...appsFlyerStore(f.pool.asPool(), partner === "reddit" ? "reddit" : undefined),
    delivery: "s2s" as const, purpose: partner === "reddit" ? "reddit" as const : undefined,
    now: () => clock };
  const app = express(); app.use(express.json());
  const secret = "SYNTHETIC-LOCAL-RECEIPT-AUTH-NOT-A-CREDENTIAL";
  app.use(createAppsFlyerRouter(b, req => req.get("x-synthetic-owner"), () => secret));
  const server = app.listen(0, "127.0.0.1"); servers.push(server);
  await new Promise<void>(r => server.once("listening", r));
  const url = `http://127.0.0.1:${(server.address() as any).port}/${partner === "reddit" ? "reddit" : "appsflyer"}-measurement`;
  const input = { ...AF_INPUT, choiceAt: AF_NOW - 1000, installedAt: AF_NOW - 1500, osVersion: "15",
    consentVersion: partner === "reddit" ? "appsflyer-reddit-android-v1" : AF_INPUT.consentVersion };
  const call = (body = input, owner: string | null = AF_OWNER) => fetch(url, {
    method: "POST", headers: { "content-type": "application/json", ...(owner ? { "x-synthetic-owner": owner } : {}) },
    body: JSON.stringify(body),
  });
  const receipt = () => ({ id: "synthetic-http", app_id: "appSYNTHETIC", app_user_id: AF_OWNER,
    type: "INITIAL_PURCHASE", environment: "PRODUCTION", store: "PLAY_STORE",
    product_id: "summit_ready_premium_monthly:monthly-base", transaction_id: "synthetic-http-payment",
    purchased_at_ms: clock, event_timestamp_ms: clock, period_type: "NORMAL",
    price_in_purchased_currency: 4.99, currency: "GBP" });
  const webhook = (event: unknown = receipt(), auth = secret) => fetch(`${url}/revenuecat`, {
    method: "POST", headers: { "content-type": "application/json", authorization: auth },
    body: JSON.stringify({ event }),
  });
  return { ...f, call, input, webhook, receipt, advance: (ms: number) => { clock += ms; } };
}
describe.each(["openai", "reddit"] as const)("%s real Express S2S; synthetic auth/store/provider", partner => {
  it("receipt dispatches day-eight first payment without any client, then acknowledges duplicate with 200", async () => {
    const f = await setup(partner);
    expect((await f.call()).status).toBe(200);
    f.advance(61_000); await f.call(); f.advance(8 * 86400_000);
    expect((await f.webhook()).status).toBe(200);
    expect((await f.webhook()).status).toBe(200);
    expect(f.send.mock.calls.map(c => c[1].name)).toEqual(["sr_registration", "sr_first_paid"]);
  });
  it("guest, wrong purpose, invalid receipt and denied webhook never create events", async () => {
    const f = await setup(partner);
    expect((await f.call(undefined, null)).status).toBe(401);
    expect((await f.call({ ...f.input, consentVersion: "unrelated-purpose" })).status).toBe(400);
    expect((await f.webhook({}, "wrong")).status).toBe(401);
    expect((await f.webhook({})).status).toBe(400);
    expect(f.send).not.toHaveBeenCalled(); expect(f.pool.rows.has(AF_OWNER)).toBe(false);
  });
  it("uploaded withdrawal prevents later receipt; infrastructure failure remains 503, not false success", async () => {
    const f = await setup(partner); await f.call(); f.advance(61_000); await f.call();
    await f.call({ ...f.input, allowed: false, choiceAt: AF_NOW + 1,
      generation: "00000000-0000-4000-8000-000000000002" });
    expect((await f.webhook()).status).toBe(200);
    expect(f.send).toHaveBeenCalledTimes(1);
    f.pool.failCommit = "rollback";
    expect((await f.webhook()).status).toBe(503);
    expect(f.send).toHaveBeenCalledTimes(1);
  });
});
