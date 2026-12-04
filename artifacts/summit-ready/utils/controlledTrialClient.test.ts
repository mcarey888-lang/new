import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { createControlledTrialClient } from "../lib/controlledTrialClient";
import type { PreparedAppsFlyerSDK } from "../lib/appsFlyerPreparation";
import type { ControlledTrialInput } from "@workspace/api-client-react";

function fixture() {
  let now = 1_800_000_000_000, mono = 1000, enabled = true, privacyRevision = 0;
  let choice = { openai: true, reddit: false };
  let allow = true;
  const order: string[] = [];
  const native = Object.fromEntries(["init", "start", "stop", "setDisableAdvertisingIdentifiers",
    "setCollectAndroidID", "setDisableNetworkData", "setConsentData", "setSharingFilterForPartners",
    "unregisterSessionReadyListener"].map(name => [name, vi.fn(async () => { order.push(name); })])) as
    unknown as PreparedAppsFlyerSDK;
  native.registerSessionReadyListener = vi.fn(async fn => { fn({} as never); });
  native.getAppsFlyerUID = vi.fn(async () => "1234567890123-1234567");
  const post = vi.fn(async (body: ControlledTrialInput) => {
    if (body.action === "status") return { status: "enrolled", expiresAt: now + 1800_000, serverNow: now };
    if (body.action === "choose") {
      choice = { openai: body.openai!, reddit: body.reddit! };
      return { status: "choices_saved" };
    }
    if (body.action === "start") return allow ? { status: "start_authorized",
      devKey: "synthetic-only", partners: Object.entries(choice).filter(([, v]) => v).map(([p]) => p as "openai" | "reddit"),
      blockedPartners: ["unrelated_int", ...(!choice.openai ? ["openai_int"] : []),
        ...(!choice.reddit ? ["reddit_int"] : [])] } : { status: "provider_route_not_reviewed" };
    if (body.action === "bind_sdk") return { status: "sdk_id_bound_not_attribution_proof" };
    if (body.action === "bind") return { status: "new_registration" };
    if (body.action === "flush") return { status: "mmp_http_ack_not_partner_receipt" };
    return { status: "revoked" };
  });
  const consumeNative = vi.fn(async () => { order.push("persist_native_consumed"); });
  const load = vi.fn(async () => native);
  const proof = vi.fn(async () => "a".repeat(64));
  const client = createControlledTrialClient({
    enabled: () => enabled, now: () => now, monotonic: () => mono, build: "105", os: "15",
    privacyRevision: () => privacyRevision,
    proof, commitment: async () => "b".repeat(64), consumeNative, load,
    post,
  });
  const enroll = async (openai = true, reddit = false) => {
    await client.prepare(); await client.check(); await client.choose({ openai, reddit });
  };
  return { client, native, post, consumeNative, load, proof, order, enroll,
    disable: () => { enabled = false; }, noRoute: () => { allow = false; },
    privacyChanged: () => { privacyRevision++; },
    clock: (wall: number, elapsed: number) => { now += wall; mono += elapsed; } };
}
afterEach(() => vi.useRealTimers());
describe("functional controlled Android client", () => {
  it("never promotes test-only choices into the permanent registration/public permission writer", () => {
    const source = readFileSync(new URL("../components/ControlledTrialControls.tsx", import.meta.url), "utf8");
    expect(source).not.toContain("chooseRegistrationMeasurement");
    expect(source).not.toContain("savePrivacyChoice");
    expect(source).toContain("do not grant ongoing advertising permission");
  });
  it("does no enrollment I/O without the internal build selector", async () => {
    const f = fixture(); f.disable(); await f.client.prepare();
    expect(f.proof).not.toHaveBeenCalled(); expect(f.post).not.toHaveBeenCalled();
  });
  it("shows only a commitment; preparing is not self-approval or an SDK start", async () => {
    const f = fixture(); await f.client.prepare();
    expect(f.client.snapshot().commitment).toBe("b".repeat(64));
    expect(JSON.stringify(f.client.snapshot())).not.toContain("a".repeat(64));
    expect(f.client.snapshot().enrolled).toBe(false);
    expect(f.post).not.toHaveBeenCalled(); expect(f.load).not.toHaveBeenCalled();
  });
  it("cannot start with no enrollment or with a decline", async () => {
    const f = fixture(); await f.client.start(); await f.enroll(false, false); await f.client.start();
    expect(f.load).not.toHaveBeenCalled();
    expect(f.post.mock.calls.some(([b]) => b.action === "start")).toBe(false);
  });
  it("unreviewed provider route does not consume a native journal or load a module", async () => {
    const f = fixture(); await f.enroll(); f.noRoute(); await f.client.start();
    expect(f.client.snapshot().status).toBe("provider_route_not_reviewed");
    expect(f.consumeNative).not.toHaveBeenCalled(); expect(f.load).not.toHaveBeenCalled();
  });
  it.each([[true, false], [false, true], [true, true]])("starts only selected partners %j %j", async (openai, reddit) => {
    const f = fixture(); await f.enroll(openai, reddit); await f.client.start();
    expect(f.native.setSharingFilterForPartners).toHaveBeenCalledWith({
      partners: ["unrelated_int", ...(!openai ? ["openai_int"] : []), ...(!reddit ? ["reddit_int"] : [])],
    });
    expect(f.native.setDisableAdvertisingIdentifiers).toHaveBeenCalledWith({ disable: true });
    expect(f.native.setCollectAndroidID).toHaveBeenCalledWith({ isCollect: false });
    expect(f.native.setConsentData).toHaveBeenCalledWith(expect.objectContaining({
      hasConsentForAdsPersonalization: false, hasConsentForAdStorage: false,
    }));
    expect(f.order[0]).toBe("persist_native_consumed");
    expect(f.order.indexOf("setSharingFilterForPartners")).toBeLessThan(f.order.indexOf("init"));
    expect(f.client.snapshot()).toMatchObject({ sdkAttempts: 1, sdkResolved: 1,
      status: "sdk_resolved_not_provider_receipt" });
  });
  it("does not flush before a successful account consent binding", async () => {
    const f = fixture(); await f.enroll(); await f.client.start();
    f.client.ownerChanged("user_new", "sess_new"); f.client.pulse();
    expect(f.post.mock.calls.some(([b]) => b.action === "bind")).toBe(false);
  });
  it("binds the exact session and distinguishes HTTP acknowledgement from partner receipt", async () => {
    const f = fixture(); await f.enroll(); await f.client.start();
    f.client.ownerChanged("user_new", "sess_new"); f.client.accountChoices({ openai: true, reddit: false });
    f.client.pulse(); await vi.waitFor(() => expect(f.client.snapshot().handoff).toBe("mmp_http_ack_not_partner_receipt"));
    expect(f.client.snapshot().status).not.toContain("provider_receipt_confirmed");
  });
  it("background suspends delivery; foreground uses S2S but NEVER resumes the native queue", async () => {
    const f = fixture(); await f.enroll(); await f.client.start();
    f.client.ownerChanged("user_new", "sess_new"); f.client.accountChoices({ openai: true, reddit: false });
    f.client.foreground(false); f.client.pulse();
    expect(f.post.mock.calls.some(([b]) => b.action === "flush")).toBe(false);
    f.client.foreground(true); f.client.pulse();
    await vi.waitFor(() => expect(f.post.mock.calls.some(([b]) => b.action === "flush")).toBe(true));
    expect(f.native.start).toHaveBeenCalledTimes(1);
    expect(f.native.stop).toHaveBeenCalledWith({ shouldStop: true });
  });
  it.each([null, "user_other"])("logout or switching to %j is terminal", async next => {
    const f = fixture(); await f.enroll(); await f.client.start();
    f.client.ownerChanged("user_new", "sess_new");
    f.client.ownerChanged(next, next ? "sess_other" : null);
    f.client.ownerChanged("user_new", "sess_new");
    await f.client.start(); f.client.pulse();
    expect(f.client.snapshot().enrolled).toBe(false);
    expect(f.native.start).toHaveBeenCalledTimes(1);
  });
  it("withdrawal blocks immediately even if its denial upload fails", async () => {
    const f = fixture(); await f.enroll(); await f.client.start();
    f.post.mockRejectedValueOnce(new Error("offline"));
    await f.client.revoke(); f.client.pulse();
    expect(f.client.snapshot().enrolled).toBe(false);
    expect(f.native.stop).toHaveBeenCalledWith({ shouldStop: true });
  });
  it("privacy withdrawal invalidates an already bound account and no later grant revives it", async () => {
    const f = fixture(); await f.enroll(); await f.client.start();
    f.client.ownerChanged("user_new", "sess_new");
    f.client.accountChoices({ openai: true, reddit: false });
    f.client.accountChoices({ openai: false, reddit: false });
    f.client.accountChoices({ openai: true, reddit: false });
    f.client.pulse();
    expect(f.client.snapshot().enrolled).toBe(false);
  });
  it.each([[1800_001, 1800_001], [-1, 1], [0, 1800_001]])("expires/clock fails closed %j %j", async (wall, mono) => {
    const f = fixture(); await f.enroll(); f.clock(wall, mono); f.client.pulse();
    expect(f.client.snapshot().enrolled).toBe(false);
    expect(f.load).not.toHaveBeenCalled();
  });
  it("storage failure before native setup is terminal, not permanently pending", async () => {
    const f = fixture(); await f.enroll();
    f.consumeNative.mockRejectedValueOnce(new Error("storage"));
    await f.client.start();
    expect(f.load).not.toHaveBeenCalled();
    expect(f.client.snapshot()).toMatchObject({ sdkAttempts: 0, sdkResolved: 0,
      status: "sdk_failed_or_unknown_reinstall_required", enrolled: false });
  });
  it("native setup errors are not resolved successes", async () => {
    const f = fixture(); await f.enroll();
    vi.mocked(f.native.init).mockRejectedValueOnce(new Error("synthetic"));
    await f.client.start();
    expect(f.client.snapshot()).toMatchObject({ sdkAttempts: 1, sdkResolved: 0, enrolled: false });
  });
  it("native setup timeout cannot remain pending forever or later resume", async () => {
    vi.useFakeTimers();
    const f = fixture(); await f.enroll();
    vi.mocked(f.native.init).mockReturnValueOnce(new Promise(() => {}));
    const started = f.client.start(); await vi.advanceTimersByTimeAsync(15_001); await started;
    expect(f.client.snapshot().status).toBe("sdk_failed_or_unknown_reinstall_required");
    expect(f.native.start).not.toHaveBeenCalled();
  });
  it("a stuck service request times out with no native action", async () => {
    vi.useFakeTimers();
    const f = fixture(); await f.client.prepare();
    f.post.mockReturnValueOnce(new Promise(() => {}));
    const check = f.client.check(); await vi.advanceTimersByTimeAsync(10_001); await check;
    expect(f.client.snapshot().status).toBe("approval_check_failed");
    expect(f.load).not.toHaveBeenCalled();
  });
  it("a new process starts empty, never loading old proof, events or a native queue", async () => {
    const old = fixture(); await old.enroll(); await old.client.start();
    const fresh = fixture(); await fresh.client.start(); fresh.client.pulse();
    expect(fresh.client.snapshot().enrolled).toBe(false);
    expect(fresh.post).not.toHaveBeenCalled(); expect(fresh.load).not.toHaveBeenCalled();
  });
  it("a later privacy decision invalidates temporary consent rather than granting ongoing public permission", async () => {
    const f = fixture(); await f.enroll(); await f.client.start();
    f.privacyChanged(); f.client.pulse();
    expect(f.client.snapshot().enrolled).toBe(false);
    expect(f.native.stop).toHaveBeenCalledWith({ shouldStop: true });
  });
  it("uses server remaining time, not a slow phone wall clock, for expiry", async () => {
    const f = fixture(); await f.client.prepare();
    f.post.mockResolvedValueOnce({ status: "enrolled", serverNow: 1_800_000_300_000,
      expiresAt: 1_800_000_360_000 });
    await f.client.check(); await f.client.choose({ openai: true, reddit: false });
    f.clock(0, 60_001); f.client.pulse();
    expect(f.client.snapshot().enrolled).toBe(false);
  });
});
