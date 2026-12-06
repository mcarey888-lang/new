import { afterEach, describe, expect, it, vi } from "vitest";
import express from "express";
import { supervisedChatGPTConfiguration } from "../services/controlledChatGPTPolicy";
import { createControlledTrial, deviceCommitment, installCommitment } from "../services/controlledMeasurementTrial";
import type { ControlledTrialBox } from "../services/controlledTrialLifecycle";
import { createControlledTrialTransport } from "../services/controlledTrialTransport";
import { createControlledTrialRouter } from "../routes/controlled-measurement";
import { requireAdminKey } from "../middlewares/requireAdminKey";

const epoch = Date.UTC(2026, 11, 6, 12), run = "b".repeat(32), proof = "a".repeat(64);
const review = () => ({ reviewedAt: epoch, expiresAt: epoch + 3600_000,
  allowanceEndsAt: epoch + 86400_000, remainingUnits: 12000,
  integrations: ["openai_int", "reddit_int"], testDefinitionsReviewed: true,
  testDefinitionsExcludedFromCampaignGoals: true, noValuesOrRevenue: true, partnerOnlyScope: true });
const environment = () => ({ CONTROLLED_CHATGPT_TEST_ENABLED: "true",
  CONTROLLED_CHATGPT_TEST_REVIEW: JSON.stringify(review()), APPSFLYER_DEV_KEY: "synthetic-not-real" });
afterEach(() => vi.unstubAllEnvs());

function fixture() {
  let now = epoch, box: ControlledTrialBox = {}, failCommit = false;
  let env: NodeJS.ProcessEnv = environment();
  const send = vi.fn(async () => {});
  const config = () => supervisedChatGPTConfiguration(env, now);
  const service = createControlledTrial({ now: () => now, config, send,
    accountCreatedAt: async () => epoch + 100,
    store: async fn => {
      const copy = structuredClone(box), result = await fn(copy);
      if (failCommit) throw new Error("synthetic-commit-failure");
      box = copy; return result;
    } });
  const context = { deviceProof: proof, build: "105",
    owner: null as string | null, session: null as string | null };
  const approval = { id: run, device: deviceCommitment(proof), build: "105",
    minutes: 30, partners: ["openai"] as ["openai"] };
  async function ready() {
    await service.approve(approval);
    await service.operate(context, "choose", { openai: true, reddit: false });
    await service.operate(context, "start");
    await service.bindSDK(context, "1234567890123-1234567", "15");
    now += 100; context.owner = "user_synthetic"; context.session = "synthetic-session";
    await service.operate(context, "bind");
    now += 60_000;
    await service.confirmInstall({ run, build: "105",
      sdkIdCommitment: installCommitment("1234567890123-1234567"), mediaSource: "openai_int",
      installSeenInAppsFlyer: true, attributionSeenInAppsFlyer: true });
  }
  const receipt = () => ({ app_id: "synthetic-app", app_user_id: "user_synthetic",
    transaction_id: "synthetic-transaction", type: "INITIAL_PURCHASE", environment: "SANDBOX",
    store: "PLAY_STORE", period_type: "NORMAL", purchased_at_ms: now,
    product_id: "synthetic-product", price_in_purchased_currency: 1 });
  return { service, context, approval, ready, send, config, receipt, box: () => box,
    advance: (ms: number) => { now += ms; }, env: (value: NodeJS.ProcessEnv) => { env = value; },
    fail: () => { failCommit = true; } };
}

describe("bounded operator readback, not provider proof", () => {
  it("is off by default even with a valid review document", () => {
    expect(supervisedChatGPTConfiguration({}, epoch).reviewed).toBe(false);
    expect(supervisedChatGPTConfiguration({ ...environment(), CONTROLLED_CHATGPT_TEST_ENABLED: "" }, epoch).reviewed).toBe(false);
  });
  it("keeps both partners in the deny-list inventory but permits only ChatGPT/build105", () => {
    expect(supervisedChatGPTConfiguration(environment(), epoch)).toMatchObject({
      reviewed: true, integrations: ["openai_int", "reddit_int"],
      allowedBuild: "105", allowedPartners: ["openai"],
    });
  });
  it.each([
    { integrations: ["openai_int"] }, { integrations: ["openai_int", "unknown_int"] },
    { integrations: ["openai_int", "openai_int"] }, { remainingUnits: 0 },
    { remainingUnits: 1.5 }, { reviewedAt: epoch + 1 },
    { expiresAt: epoch }, { expiresAt: epoch + 3600_001 },
    { allowanceEndsAt: epoch + 100 }, { testDefinitionsExcludedFromCampaignGoals: false },
    { noValuesOrRevenue: false }, { partnerOnlyScope: false },
    { untrustedExtra: true },
  ])("fails closed for an invalid or incomplete review %j", patch => {
    expect(supervisedChatGPTConfiguration({ ...environment(),
      CONTROLLED_CHATGPT_TEST_REVIEW: JSON.stringify({ ...review(), ...patch }) }, epoch).reviewed).toBe(false);
  });
  it("rejects malformed JSON and expires at the exact boundary", () => {
    expect(supervisedChatGPTConfiguration({ ...environment(), CONTROLLED_CHATGPT_TEST_REVIEW: "{" }, epoch).reviewed).toBe(false);
    expect(supervisedChatGPTConfiguration(environment(), epoch + 3600_000).reviewed).toBe(false);
  });
  it("requires enrollment within 15 minutes and forbids permission outliving the review", async () => {
    const f = fixture(); f.advance(900_001);
    expect((await f.service.approve(f.approval)).status).toBe("fresh_review_required");
    const g = fixture(); g.advance(1);
    expect((await g.service.approve({ ...g.approval, minutes: 60 })).status).toBe("fresh_review_required");
  });
});

describe("supervised ChatGPT scope and committed closeout", () => {
  it("rejects Reddit, mixed enrollment and non105 builds without writing a trial", async () => {
    const f = fixture();
    for (const partners of [["reddit"], ["openai", "reddit"]] as Array<Array<"openai" | "reddit">>)
      expect((await f.service.approve({ ...f.approval, partners })).status).toBe("trial_scope_rejected");
    expect((await f.service.approve({ ...f.approval, build: "104" })).status).toBe("trial_scope_rejected");
    expect(f.box()).toEqual({});
  });
  it("does not let enrollment or declined choices start the SDK", async () => {
    const f = fixture(); await f.service.approve(f.approval);
    expect((await f.service.operate(f.context, "start")).status).toBe("declined");
    expect((await f.service.operate(f.context, "choose", { openai: false, reddit: true })).status).toBe("not_authorized");
    await f.service.operate(f.context, "choose", { openai: false, reddit: false });
    expect((await f.service.operate(f.context, "start")).status).toBe("declined");
    expect(f.send).not.toHaveBeenCalled();
  });
  it("gives native startup an explicit Reddit exclusion and never sends before operator install confirmation", async () => {
    const f = fixture(); await f.service.approve(f.approval);
    await f.service.operate(f.context, "choose", { openai: true, reddit: false });
    expect(await f.service.operate(f.context, "start")).toMatchObject({
      status: "start_authorized", blockedPartners: ["reddit_int"],
    });
    await f.service.bindSDK(f.context, "1234567890123-1234567", "15");
    f.advance(100); f.context.owner = "user_synthetic"; f.context.session = "synthetic-session";
    await f.service.operate(f.context, "bind"); f.advance(60_000);
    expect((await f.service.operate(f.context, "flush")).status).toBe("awaiting_operator_install_confirmation");
    expect(f.send).not.toHaveBeenCalled();
  });
  it.each(["other_device", "public_build", "other_account", "signed_out", "expired", "withdrawn", "review_expired", "route_disabled"])(
    "does not deliver for %s", async state => {
      const f = fixture(); await f.ready();
      if (state === "other_device") f.context.deviceProof = "e".repeat(64);
      if (state === "public_build") f.context.build = "106";
      if (state === "other_account") f.context.owner = "user_other";
      if (state === "signed_out") { f.context.owner = null; f.context.session = null; }
      if (state === "expired") f.advance(1800_000);
      if (state === "withdrawn") await f.service.operate(f.context, "revoke");
      if (state === "review_expired") f.env({ ...environment(), CONTROLLED_CHATGPT_TEST_REVIEW: "{}" });
      if (state === "route_disabled") f.env({});
      await f.service.operate(f.context, "flush");
      expect(f.send).not.toHaveBeenCalled();
    });
  it("allows closeout despite stale inventory, retains replay protection and is idempotent", async () => {
    const f = fixture(); await f.ready(); f.env({});
    expect(await f.service.closeout(run)).toEqual({ status: "closed_verified" });
    expect(f.box().trial).toBeUndefined();
    expect(await f.service.closeout(run)).toEqual({ status: "closed_verified" });
    f.env(environment());
    expect((await f.service.approve(f.approval)).status).toBe("trial_run_already_consumed");
    await f.service.operate(f.context, "flush"); expect(f.send).not.toHaveBeenCalled();
  });
  it("does not change a different active or expired test", async () => {
    const f = fixture(); await f.ready(); f.advance(3600_000);
    const before = structuredClone(f.box());
    expect(await f.service.closeout("c".repeat(32))).toEqual({ status: "different_trial_not_changed" });
    expect(f.box()).toEqual(before);
  });
  it("does not return closed success on a failed commit", async () => {
    const f = fixture(); await f.ready(); const before = structuredClone(f.box()); f.fail();
    await expect(f.service.closeout(run)).rejects.toThrow("synthetic-commit-failure");
    expect(f.box()).toEqual(before);
  });
  it("records one registration and one authenticated sandbox fact, without replay or genuine revenue fields", async () => {
    const f = fixture(); await f.ready();
    expect((await f.service.operate(f.context, "bind")).status).toBe("new_registration");
    expect(await f.service.sandboxReceipt(f.receipt(), "synthetic-app", new Set(["synthetic-product"])))
      .toBe("sandbox_queued_no_revenue");
    expect(await f.service.sandboxReceipt(f.receipt(), "synthetic-app", new Set(["synthetic-product"]))).toBe("ignored");
    await f.service.operate(f.context, "flush"); await f.service.operate(f.context, "flush");
    expect(f.send).toHaveBeenCalledTimes(2);
    expect(f.box().trial?.events.map(e => e.name)).toEqual(["registration", "sandbox_purchase"]);
    expect(JSON.stringify(f.box())).not.toMatch(/price_in_purchased_currency|revenue|transaction_id/);
  });
  it.each([
    { environment: "PRODUCTION" }, { type: "RENEWAL" }, { period_type: "TRIAL" },
    { type: "TRANSFER" }, { offer_code: "complimentary" }, { is_family_share: true },
    { app_user_id: "user_other" }, { price_in_purchased_currency: 0 },
  ])("ignores noneligible receipt %j", async patch => {
    const f = fixture(); await f.ready();
    expect(await f.service.sandboxReceipt({ ...f.receipt(), ...patch }, "synthetic-app",
      new Set(["synthetic-product"]))).toBe("ignored");
  });
  it("does not automatically retry an ambiguous handoff or mark it acknowledged", async () => {
    const f = fixture(); await f.ready(); f.send.mockRejectedValueOnce(new Error("synthetic"));
    expect((await f.service.operate(f.context, "flush")).status).toBe("handoff_failed_or_unknown_no_retry");
    await f.service.operate(f.context, "flush");
    expect(f.send).toHaveBeenCalledTimes(1);
    expect(f.box().trial?.events[0].acknowledged).toEqual([]);
  });
  it("sends test names and no revenue using only an injected transport, blocking Reddit", async () => {
    const f = fixture(); await f.ready(); const t = f.box().trial!;
    const post = vi.fn(async () => ({ status: 200 }));
    const send = createControlledTrialTransport({ now: () => epoch + 60_100,
      config: f.config, key: () => "synthetic", post });
    for (const name of ["registration", "sandbox_purchase"] as const)
      await send(t, { ...t.events[0], name }, "openai", new AbortController().signal);
    for (const call of post.mock.calls as unknown as Array<[string, RequestInit]>) {
      const body = JSON.parse(String(call[1].body));
      expect(body.sharing_filter).toEqual(["reddit_int"]); expect(body.aie).toBe(false);
      expect(body.eventName).toMatch(/^sr_test_openai_(registration|sandbox_purchase)$/);
      expect(body).not.toHaveProperty("af_revenue");
      expect(body.eventValue).toEqual(expect.objectContaining({ sr_test: true, sr_test_run: run }));
      expect(JSON.stringify(body)).not.toMatch(/subscription_created|registration_completed|rdt_first_time_purchase/);
    }
    await expect(send(t, t.events[0], "reddit", new AbortController().signal)).rejects.toThrow("scope");
    expect(post).toHaveBeenCalledTimes(2);
  });
  it("keeps closeout behind the existing admin guard, strict validation and service switch (local HTTP only)", async () => {
    const f = fixture(); await f.ready();
    vi.stubEnv("ADMIN_API_KEY", "synthetic-operator"); let enabled = false;
    const app = express(); app.use(express.json());
    app.use(createControlledTrialRouter({ service: f.service, enabled: () => enabled,
      admin: requireAdminKey, auth: () => ({ owner: null, session: null }), webhookSecret: () => undefined }));
    const server = app.listen(0, "127.0.0.1");
    await new Promise<void>(resolve => server.on("listening", resolve));
    try {
      const port = (server.address() as { port: number }).port;
      const post = (body: unknown, admin = false) => fetch(`http://127.0.0.1:${port}/admin/controlled-measurement/closeout`,
        { method: "POST", headers: { "content-type": "application/json",
          ...(admin ? { "x-vx-admin-key": "synthetic-operator" } : {}) }, body: JSON.stringify(body) });
      expect((await post({ run }, true)).status).toBe(404); enabled = true;
      expect((await post({ run })).status).toBe(401);
      expect((await post({ run, extra: true }, true)).status).toBe(400);
      const response = await post({ run }, true);
      expect(response.status).toBe(200); expect(response.headers.get("cache-control")).toBe("no-store");
      expect(await response.json()).toEqual({ status: "closed_verified" });
    } finally { server.closeAllConnections(); await new Promise<void>(resolve => server.close(() => resolve())); }
  });
});
