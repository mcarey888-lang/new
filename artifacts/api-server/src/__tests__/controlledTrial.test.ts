// Also execute the pure service's colocated regression cases under this
// workspace's __tests__ discovery convention.
import "../services/controlledMeasurementTrial.test";
import { afterEach, describe, expect, it, vi } from "vitest";
import express from "express";
import type { Server } from "node:http";
import { createControlledTrialRouter } from "../routes/controlled-measurement";
import { fixture } from "../services/controlledMeasurementTrial.test";
import { deviceCommitment } from "../services/controlledMeasurementTrial";
import { createControlledTrialTransport } from "../services/controlledTrialTransport";

let server: Server | undefined;
afterEach(async () => {
  if (server) { server.closeAllConnections(); await new Promise<void>(resolve => server!.close(() => resolve())); }
  server = undefined;
});
async function app(enabled = true) {
  const f = fixture();
  const web = express(); web.use(express.json());
  web.use(createControlledTrialRouter({
    enabled: () => enabled, service: f.service,
    admin: (req, res, next) => {
      if (req.get("x-synthetic-admin") === "yes") next(); else res.sendStatus(401);
    },
    auth: req => ({ owner: req.get("x-synthetic-user") ?? null, session: req.get("x-synthetic-session") ?? null }),
    webhookSecret: () => "synthetic-webhook-boundary-not-real".repeat(2),
  }));
  server = await new Promise<Server>(resolve => { const s = web.listen(0, "127.0.0.1", () => resolve(s)); });
  const port = (server.address() as { port: number }).port;
  const post = async (path: string, body: unknown, headers: Record<string, string> = {}) =>
    fetch(`http://127.0.0.1:${port}${path}`, { method: "POST",
      headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
  return { f, post };
}
const input = { deviceProof: "a".repeat(64), build: "105" };
describe("actual local HTTP trial boundaries, synthetic state only", () => {
  it("is unavailable without explicit service activation and never touches the store", async () => {
    const { f, post } = await app(false);
    expect((await post("/controlled-measurement/trial", { ...input, action: "status" })).status).toBe(404);
    expect(f.box()).toEqual({});
  });
  it("requires the existing administrator boundary and rejects client-controlled scope extensions", async () => {
    const { f, post } = await app();
    const approval = { id: "b".repeat(32), device: deviceCommitment(input.deviceProof),
      build: "105", minutes: 30, partners: ["openai"] };
    expect((await post("/admin/controlled-measurement/trial", approval)).status).toBe(401);
    expect((await post("/admin/controlled-measurement/trial", { ...approval, minutes: 61 },
      { "x-synthetic-admin": "yes" })).status).toBe(400);
    expect((await post("/admin/controlled-measurement/trial", approval,
      { "x-synthetic-admin": "yes" })).status).toBe(200);
    expect(f.box().trial?.partners).toEqual(["openai"]);
    expect((await post("/controlled-measurement/trial",
      { ...input, action: "start", owner: "user_spoof" })).status).toBe(400);
  });
  it("runs enrollment, separate choice, SDK binding, verified account creation and one HTTP-acknowledged handoff", async () => {
    const { f, post } = await app(); await f.approve();
    const call = async (action: string, extra = {}, auth = false) => (await post("/controlled-measurement/trial",
      { ...input, action, ...extra }, auth ? { "x-synthetic-user": "user_new", "x-synthetic-session": "sess_new" } : {}))
      .json() as Promise<{ status: string }>;
    expect((await call("status")).status).toBe("enrolled");
    expect((await call("choose", { openai: true, reddit: false })).status).toBe("choices_saved");
    expect((await call("start")).status).toBe("start_authorized");
    expect((await call("bind_sdk", { uid: "1234567890123-1234567", os: "15" })).status)
      .toBe("sdk_id_bound_not_attribution_proof");
    f.advance(100);
    expect((await call("bind", {}, true)).status).toBe("new_registration");
    expect((await call("flush", {}, true)).status).toBe("install_processing_hold");
    const confirm = async (body: unknown, admin = true) => post("/admin/controlled-measurement/install",
      body, admin ? { "x-synthetic-admin": "yes" } : {});
    expect((await confirm(f.confirmation(), false)).status).toBe(401);
    expect((await (await confirm(f.confirmation())).json() as { status: string }).status).toBe("install_processing_hold");
    f.advance(60_000);
    expect((await call("flush", {}, true)).status).toBe("awaiting_operator_install_confirmation");
    expect(f.send).not.toHaveBeenCalled();
    expect((await confirm({ ...f.confirmation(), attributionSeenInAppsFlyer: false })).status).toBe(400);
    expect((await (await confirm(f.confirmation())).json() as { status: string }).status)
      .toBe("operator_install_confirmed_not_partner_receipt");
    expect(f.send).not.toHaveBeenCalled();
    expect((await call("flush", {}, true)).status).toBe("mmp_http_ack_not_partner_receipt");
    await call("flush", {}, true);
    expect(f.send).toHaveBeenCalledTimes(1);
  });
  it("restricts install inspection to the administrator and rejects phone-side confirmation bypasses", async () => {
    const { f, post } = await app(); await f.start(); await f.bind(false);
    expect((await post("/controlled-measurement/trial",
      { ...input, action: "confirm_install", ...f.confirmation() })).status).toBe(400);
    const url = `http://127.0.0.1:${(server!.address() as { port: number }).port}/admin/controlled-measurement/install`;
    expect((await fetch(url)).status).toBe(401);
    const response = await fetch(url, { headers: { "x-synthetic-admin": "yes" } });
    const value = await response.json() as { sdkIdCommitment: string; status: string };
    expect(value.status).toBe("install_processing_hold");
    expect(value.sdkIdCommitment).toBe(f.confirmation().sdkIdCommitment);
    expect(JSON.stringify(value)).not.toContain("1234567890123-1234567");
  });
  it("rejects unauthenticated receipts and never auto-sends an authenticated sandbox receipt", async () => {
    const { f, post } = await app(); await f.start(); await f.bind();
    const body = { event: { ...f.receipt(), app_id: "appddabe2ce2e",
      product_id: "summit_ready_expeditions_monthly:monthly-base",
      id: "synthetic-event", event_timestamp_ms: f.now() } };
    expect((await post("/controlled-measurement/receipt", body)).status).toBe(401);
    const response = await post("/controlled-measurement/receipt", body,
      { authorization: "synthetic-webhook-boundary-not-real".repeat(2) });
    expect(response.status).toBe(200);
    expect((await response.json() as { status: string }).status).toBe("sandbox_queued_no_revenue");
    expect(f.send).not.toHaveBeenCalled();
  });
  it("reports storage failure as unavailable without producing an authorization", async () => {
    const { f, post } = await app(); f.failCommit();
    const result = await post("/controlled-measurement/trial", { ...input, action: "start" });
    expect(result.status).toBe(503);
    expect(await result.json()).toEqual({ status: "trial_unavailable" });
    expect(f.send).not.toHaveBeenCalled();
  });
});
describe("selected AppsFlyer S2S wire format (mocked HTTP, no real provider)", () => {
  it.each(["openai", "reddit"] as const)("uses a %s-only deny list and test categories without revenue", async partner => {
    const f = fixture(); await f.start(true, true); await f.bind();
    const post = vi.fn(async (_url: string, _init: RequestInit) => ({ status: 200 }));
    const send = createControlledTrialTransport({ now: f.now,
      config: () => ({ reviewed: true, integrations: ["openai_int", "reddit_int", "other_int"],
        inventoryExpiresAt: f.now() + 1000, allowanceExpiresAt: f.now() + 1000 }),
      key: () => "SYNTHETIC", post,
    });
    const trial = f.box().trial!;
    await send(trial, trial.events[0], partner, new AbortController().signal);
    expect(post.mock.calls[0][0]).toBe("https://api3.appsflyer.com/inappevent/uk.summitready.app");
    const body = JSON.parse(post.mock.calls[0][1].body as string);
    expect(body.eventName).toBe(`sr_test_${partner}_registration`);
    expect(body.sharing_filter).toContain(partner === "openai" ? "reddit_int" : "openai_int");
    expect(body.sharing_filter).toContain("other_int");
    expect(body.eventValue.sr_test).toBe(true);
    expect(body.eventValue).not.toHaveProperty("af_revenue");
    for (const field of ["advertising_id", "customer_user_id", "ip", "email", "oppref"])
      expect(body).not.toHaveProperty(field);
  });
  it("does not access credentials or network before source/inventory review", async () => {
    const f = fixture(); await f.start(); await f.bind();
    const key = vi.fn(() => "SYNTHETIC"), post = vi.fn(async () => ({ status: 200 }));
    const send = createControlledTrialTransport({ now: f.now,
      config: () => ({ reviewed: false, integrations: [], inventoryExpiresAt: 0, allowanceExpiresAt: 0 }),
      key, post });
    const trial = f.box().trial!;
    await expect(send(trial, trial.events[0], "openai", new AbortController().signal)).rejects.toThrow();
    expect(key).not.toHaveBeenCalled(); expect(post).not.toHaveBeenCalled();
  });
});
