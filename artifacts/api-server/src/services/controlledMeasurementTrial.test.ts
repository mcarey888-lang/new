import { describe, it, expect, vi } from "vitest";
import { createControlledTrial, deviceCommitment, installCommitment, INSTALL_SETTLING_MS, CONTROLLED_PROVIDER_ROUTE_REVIEWED,
  type Trial, type TrialStore } from "./controlledMeasurementTrial";

const proof = "a".repeat(64), build = "105";
function fixture(reviewed = true) {
  let now = Date.UTC(2026, 11, 4, 12);
  let box: { trial?: Trial } = {};
  let tail = Promise.resolve();
  let commitFails = false, created = now + 20;
  const store: TrialStore = run => {
    const result = tail.then(async () => {
      const candidate = structuredClone(box);
      const value = await run(candidate);
      if (commitFails) throw new Error("Synthetic commit failure");
      box = candidate;
      return value;
    });
    tail = result.then(() => {}, () => {});
    return result;
  };
  const send = vi.fn(async (_trial: Trial, _event: Trial["events"][number],
    _partner: "openai" | "reddit", _signal: AbortSignal) => {});
  const service = createControlledTrial({ now: () => now, store, send,
    accountCreatedAt: async () => created,
    config: () => ({ reviewed, integrations: ["openai_int", "reddit_int", "unrelated_int"],
      inventoryExpiresAt: now + 3600_000, allowanceExpiresAt: now + 3600_000, devKey: "synthetic-not-a-key" }),
  });
  const context = { deviceProof: proof, build, owner: null as string | null, session: null as string | null };
  const approve = (partners: Array<"openai" | "reddit"> = ["openai", "reddit"]) => service.approve({
    id: "b".repeat(32), device: deviceCommitment(proof), build, minutes: 30, partners,
  });
  async function start(openai = true, reddit = false) {
    await approve();
    await service.operate(context, "choose", { openai, reddit });
    return service.operate(context, "start");
  }
  const confirmation = () => ({ run: "b".repeat(32), build,
    sdkIdCommitment: installCommitment("1234567890123-1234567"),
    mediaSource: (box.trial?.choices?.openai ? "openai_int" : "reddit_int") as "openai_int" | "reddit_int",
    installSeenInAppsFlyer: true, attributionSeenInAppsFlyer: true });
  async function bind(confirm = true) {
    now += 100;
    context.owner = "user_new"; context.session = "sess_new";
    await service.bindSDK(context, "1234567890123-1234567", "15");
    const result = await service.operate(context, "bind");
    if (confirm) {
      now += INSTALL_SETTLING_MS;
      await service.confirmInstall(confirmation());
    }
    return result;
  }
  const receipt = () => ({ app_id: "appTest", app_user_id: "user_new", transaction_id: "sandbox-only",
    type: "INITIAL_PURCHASE", environment: "SANDBOX", store: "PLAY_STORE", period_type: "NORMAL",
    purchased_at_ms: now, product_id: "test_product", price_in_purchased_currency: 1 });
  return { service, context, approve, start, bind, confirmation, send, receipt, box: () => box,
    now: () => now, advance: (ms: number) => { now += ms; },
    created: (at: number) => { created = at; }, failCommit: () => { commitFails = true; } };
}
describe("owner trial server authorization and accounting", () => {
  it("keeps actual provider transmission source locked", () => expect(CONTROLLED_PROVIDER_ROUTE_REVIEWED).toBe(false));
  it("starts empty and cannot be self-enrolled by a phone", async () => {
    const f = fixture();
    expect((await f.service.operate(f.context, "start")).status).toBe("not_authorized");
    expect(f.send).not.toHaveBeenCalled();
  });
  it("requires approval plus a new choice, and only consumes startup once", async () => {
    const f = fixture(); await f.approve();
    expect((await f.service.operate(f.context, "start")).status).toBe("declined");
    await f.service.operate(f.context, "choose", { openai: true, reddit: false });
    expect((await f.service.operate(f.context, "start")).status).toBe("start_authorized");
    expect((await f.service.operate(f.context, "start")).status).toBe("already_consumed");
  });
  it("cannot start when the supported route has not been reviewed", async () => {
    const f = fixture(false);
    expect((await f.start()).status).toBe("provider_route_not_reviewed");
    expect(f.box().trial?.started).toBeUndefined();
  });
  it.each(["openai", "reddit"] as const)("keeps %s independent, including the native deny list", async partner => {
    const f = fixture();
    const result = await f.start(partner === "openai", partner === "reddit");
    expect(result.partners).toEqual([partner]);
    expect(result.blockedPartners).toContain(partner === "openai" ? "reddit_int" : "openai_int");
    expect(result.blockedPartners).toContain("unrelated_int");
    await f.bind(); await f.service.operate(f.context, "flush");
    expect(f.send).toHaveBeenCalledTimes(1);
    expect(f.send.mock.calls[0][2]).toBe(partner);
  });
  it("does not widen the operator's partner scope", async () => {
    const f = fixture(); await f.approve(["reddit"]);
    expect((await f.service.operate(f.context, "choose", { openai: true, reddit: true })).status)
      .toBe("not_authorized");
  });
  it.each([{ deviceProof: "c".repeat(64) }, { build: "104" }])("rejects wrong device or build %j", async patch => {
    const f = fixture(); await f.start();
    expect((await f.service.operate({ ...f.context, ...patch }, "start")).status).toBe("not_authorized");
  });
  it("cannot bind an existing login as new registration", async () => {
    const f = fixture(); f.created(f.now() - 1);
    await f.start();
    expect((await f.bind()).status).toBe("returning_login_not_registration");
    await f.service.operate(f.context, "flush");
    expect(f.send).not.toHaveBeenCalled();
  });
  it("records registration once using server account creation, not screen or client time", async () => {
    const f = fixture(); await f.start(); await f.bind();
    await f.service.operate(f.context, "bind");
    await f.service.operate(f.context, "flush"); await f.service.operate(f.context, "flush");
    expect(f.send).toHaveBeenCalledTimes(1);
    expect(f.box().trial?.events[0].acknowledged).toEqual(["openai"]);
    expect(JSON.stringify(f.box())).not.toContain("user_new");
    expect(JSON.stringify(f.box())).not.toContain("sess_new");
  });
  it("rejects account and session switches even with the original device proof", async () => {
    const f = fixture(); await f.start(); await f.bind();
    for (const patch of [{ owner: "user_other" }, { session: "sess_other" }, { owner: null, session: null }])
      expect((await f.service.operate({ ...f.context, ...patch }, "flush")).status).toBe("not_authorized");
    expect(f.send).not.toHaveBeenCalled();
  });
  it("allows device-only revocation after logout, never a device-only flush", async () => {
    const f = fixture(); await f.start(); await f.bind();
    expect((await f.service.operate({ ...f.context, owner: null, session: null }, "revoke")).status).toBe("revoked");
    expect((await f.service.operate(f.context, "flush")).status).toBe("not_authorized");
  });
  it("revokes any changed permission after native start; regrant cannot restart it", async () => {
    const f = fixture(); await f.start();
    expect((await f.service.operate(f.context, "choose", { openai: false, reddit: true })).status)
      .toBe("revoked_reenroll_required");
    expect((await f.service.operate(f.context, "start")).status).toBe("not_authorized");
  });
  it("expires and rejects wall-clock values before enrollment", async () => {
    const f = fixture(); await f.start();
    f.advance(-1);
    expect((await f.service.operate(f.context, "start")).status).toBe("not_authorized");
    f.advance(1800_001);
    expect((await f.service.operate(f.context, "start")).status).toBe("not_authorized");
  });
  it("reserves only after a successful commit and never dispatches after commit failure", async () => {
    const f = fixture(); await f.start(); await f.bind(); f.failCommit();
    await expect(f.service.operate(f.context, "flush")).rejects.toThrow("commit");
    expect(f.send).not.toHaveBeenCalled();
  });
  it("does not mark failed or ambiguous handoff acknowledged and never automatically resends", async () => {
    const f = fixture(); await f.start(); await f.bind();
    f.send.mockRejectedValueOnce(new Error("Synthetic network uncertainty"));
    expect((await f.service.operate(f.context, "flush")).status).toBe("handoff_failed_or_unknown_no_retry");
    expect(f.box().trial?.events[0].acknowledged).toEqual([]);
    await f.service.operate(f.context, "flush");
    expect(f.send).toHaveBeenCalledTimes(1);
  });
  it("deduplicates concurrent and reordered notifications without webhook delivery", async () => {
    const f = fixture(); await f.start(true, true); await f.bind();
    await Promise.all([1, 2, 3].map(() => f.service.sandboxReceipt(f.receipt(), "appTest", new Set(["test_product"]))));
    expect(f.send).not.toHaveBeenCalled();
    expect(f.box().trial?.events.filter(e => e.name === "sandbox_purchase")).toHaveLength(1);
    await Promise.all([f.service.operate(f.context, "flush"), f.service.operate(f.context, "flush")]);
    expect(f.send).toHaveBeenCalledTimes(4); // 2 facts x 2 separately granted partners.
  });
  it.each([
    { environment: "PRODUCTION" }, { environment: "" }, { type: "RENEWAL" }, { type: "CANCELLATION" },
    { type: "REFUND" }, { type: "TRANSFER" }, { type: "RESTORE" }, { period_type: "TRIAL" },
    { price_in_purchased_currency: 0 }, { price_in_purchased_currency: Number.NaN },
    { is_family_share: true }, { offer_code: "reviewer" }, { app_user_id: "user_other" },
    { store: "APP_STORE" }, { product_id: "unknown" }, { purchased_at_ms: 1 },
  ])("never turns excluded receipt %j into even a sandbox purchase", async patch => {
    const f = fixture(); await f.start(); await f.bind();
    expect(await f.service.sandboxReceipt({ ...f.receipt(), ...patch }, "appTest", new Set(["test_product"])))
      .toBe("ignored");
  });
  it("permits a delayed sandbox trial conversion only while the exact trial remains active", async () => {
    const f = fixture(); await f.start(); await f.bind(); f.advance(60_000);
    expect(await f.service.sandboxReceipt({ ...f.receipt(), type: "RENEWAL", is_trial_conversion: true },
      "appTest", new Set(["test_product"]))).toBe("sandbox_queued_no_revenue");
    expect(f.box().trial?.events.at(-1)?.name).toBe("sandbox_purchase");
  });
  it("does not replay a pre-consent registration on later opt-in", async () => {
    const f = fixture(); await f.approve(); f.advance(100);
    await f.service.operate(f.context, "choose", { openai: true, reddit: false });
    await f.service.operate(f.context, "start");
    expect((await f.bind()).status).toBe("returning_login_not_registration");
  });
});
describe("install processing hold and explicit trusted operator attestation", () => {
  it("retains early registration without attempting delivery or consuming its once-only marker", async () => {
    const f = fixture(); await f.start(); await f.bind(false);
    const originalAt = f.box().trial!.events[0].at;
    expect((await f.service.operate(f.context, "flush")).status).toBe("install_processing_hold");
    expect((await f.service.confirmInstall(f.confirmation())).status).toBe("install_processing_hold");
    f.advance(INSTALL_SETTLING_MS);
    expect((await f.service.operate(f.context, "flush")).status).toBe("awaiting_operator_install_confirmation");
    f.advance(120_000); // Time passing is not evidence.
    await f.service.operate(f.context, "flush");
    expect(f.send).not.toHaveBeenCalled();
    expect(f.box().trial!.events[0].attempted).toEqual([]);
    expect(f.box().trial!.events[0].at).toBe(originalAt);
    expect((await f.service.confirmInstall(f.confirmation())).status)
      .toBe("operator_install_confirmed_not_partner_receipt");
    expect(f.send).not.toHaveBeenCalled(); // Operator POST is not a sender.
    await f.service.operate(f.context, "flush");
    await f.service.operate(f.context, "flush");
    expect(f.send).toHaveBeenCalledTimes(1);
    expect(f.send.mock.calls[0][1].at).toBe(originalAt);
  });
  it.each([
    { run: "c".repeat(32) }, { build: "104" }, { sdkIdCommitment: "c".repeat(64) },
    { mediaSource: "reddit_int" as const }, { installSeenInAppsFlyer: false },
    { attributionSeenInAppsFlyer: false },
  ])("rejects mismatched/unobserved confirmation %j", async patch => {
    const f = fixture(); await f.start(); await f.bind(false); f.advance(INSTALL_SETTLING_MS);
    expect((await f.service.confirmInstall({ ...f.confirmation(), ...patch })).status)
      .toBe("install_confirmation_rejected");
    await f.service.operate(f.context, "flush"); expect(f.send).not.toHaveBeenCalled();
  });
  it("does not restore eligibility after withdrawal or expiry even with earlier install confirmation", async () => {
    for (const expired of [false, true]) {
      const f = fixture(); await f.start(); await f.bind();
      if (expired) f.advance(1800_000);
      else await f.service.operate(f.context, "revoke");
      expect((await f.service.confirmInstall(f.confirmation())).status).toBe("install_confirmation_rejected");
      await f.service.operate(f.context, "flush"); expect(f.send).not.toHaveBeenCalled();
    }
  });
  it("makes repeat confirmation idempotent without extending consent or restarting the settling clock", async () => {
    const f = fixture(); await f.start(); await f.bind();
    const before = structuredClone(f.box().trial!);
    f.advance(1000);
    await f.service.bindSDK(f.context, "1234567890123-1234567", "15");
    await f.service.confirmInstall(f.confirmation());
    expect(f.box().trial!.sdkBoundAt).toBe(before.sdkBoundAt);
    expect(f.box().trial!.installConfirmation).toEqual(before.installConfirmation);
    expect(f.box().trial!.expiresAt).toBe(before.expiresAt);
  });
  it("fails closed for old persisted startup without the new timing anchors", async () => {
    const f = fixture(); await f.start(); await f.bind();
    delete f.box().trial!.sdkBoundAt;
    expect((await f.service.operate(f.context, "flush")).status).toBe("install_clock_unavailable_reenroll_required");
    expect((await f.service.confirmInstall(f.confirmation())).status).toBe("install_confirmation_rejected");
    expect(f.send).not.toHaveBeenCalled();
  });
  it("does not release on an uncommitted operator confirmation", async () => {
    const f = fixture(); await f.start(); await f.bind(false); f.advance(INSTALL_SETTLING_MS);
    f.failCommit();
    await expect(f.service.confirmInstall(f.confirmation())).rejects.toThrow("commit");
    expect(f.box().trial!.installConfirmation).toBeUndefined();
    expect(f.send).not.toHaveBeenCalled();
  });
  it("blocks a confirmation that would now be in the future after a server-clock rollback", async () => {
    const f = fixture(); await f.start(); await f.bind();
    f.advance(-1);
    await f.service.operate(f.context, "flush");
    expect(f.send).not.toHaveBeenCalled();
  });
  it("does not release sandbox receipts while install confirmation remains pending", async () => {
    const f = fixture(); await f.start(); await f.bind(false);
    await f.service.sandboxReceipt(f.receipt(), "appTest", new Set(["test_product"]));
    f.advance(INSTALL_SETTLING_MS);
    await f.service.operate(f.context, "flush");
    expect(f.box().trial!.events).toHaveLength(2); expect(f.send).not.toHaveBeenCalled();
    await f.service.confirmInstall(f.confirmation());
    await f.service.operate(f.context, "flush");
    expect(f.send).toHaveBeenCalledTimes(2);
    expect(f.send.mock.calls[1][1].name).toBe("sandbox_purchase");
  });
  it("returns only a commitment and bounded status to the trusted operator, not identity or keys", async () => {
    const f = fixture(); await f.start(); await f.bind(false);
    const result = await f.service.inspectInstall();
    expect(result.sdkIdCommitment).toBe(f.confirmation().sdkIdCommitment);
    const json = JSON.stringify(result);
    for (const forbidden of ["1234567890123-1234567", "user_new", "sess_new", "synthetic-not-a-key", proof])
      expect(json).not.toContain(forbidden);
  });
});
export { fixture };
