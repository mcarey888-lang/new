import { beforeEach, describe, expect, it, vi } from "vitest";
import { createOpenAIMeasurement, emptyMeasurement, type Boundary, type MeasurementState, type Receipt } from "../services/openaiMeasurement";

const now = Date.UTC(2026, 10, 11, 12);
const owner = "user_syntheticA";
const generation = "12345678-1234-4234-8234-123456789012";
const grant = { action: "grant" as const, generation, choiceAt: now, consentVersion: "openai-android-v1",
  oppref: "synthetic_click", installedAt: now - 100_000 };
let states: Map<string, MeasurementState>;
let claims: Map<string, string>;
let b: Boundary;
let run: ReturnType<typeof createOpenAIMeasurement>;
const receipt = (changes: Partial<Receipt> = {}): Receipt => ({
  id: "synthetic-event", app_id: "synthetic-play-app", app_user_id: owner, type: "INITIAL_PURCHASE",
  environment: "PRODUCTION", store: "PLAY_STORE", product_id: "synthetic-monthly",
  transaction_id: "synthetic-transaction", purchased_at_ms: now + 2000, event_timestamp_ms: now + 2000,
  period_type: "NORMAL", price_in_purchased_currency: 4.99, currency: "GBP", ...changes,
});
beforeEach(() => {
  states = new Map(); claims = new Map();
  b = {
    enabled: vi.fn(() => true), now: () => now + 2000,
    appId: "synthetic-play-app", products: new Set(["synthetic-monthly"]),
    userCreatedAt: vi.fn(async () => now - 50_000), send: vi.fn(async () => {}),
    locked: vi.fn(async (id, fn) => {
      if (!states.has(id)) states.set(id, emptyMeasurement());
      return fn(states.get(id)!, async () => {}, async (key: string) => {
        if (claims.has(key) && claims.get(key) !== id) return false;
        claims.set(key, id); return true;
      });
    }),
  };
  run = createOpenAIMeasurement(b);
});
describe("actual conversion service, synthetic provider/persistence boundaries", () => {
  it("disabled means zero persistence, Clerk reads or CAPI calls", async () => {
    b.enabled = () => false;
    expect(await run.intake(owner, grant)).toBe("disabled");
    expect(await run.receipt(owner, receipt())).toBe("disabled");
    expect(b.locked).not.toHaveBeenCalled(); expect(b.send).not.toHaveBeenCalled();
    expect(b.userCreatedAt).not.toHaveBeenCalled();
  });
  it("reports only original-reference install and server-confirmed recent registration with stable IDs", async () => {
    await run.intake(owner, grant);
    await run.intake(owner, grant);
    const events = vi.mocked(b.send).mock.calls.map(([e]) => e);
    expect(events.map(e => e.type)).toEqual(["app_installed", "registration_completed"]);
    expect(events.every(e => e.oppref === grant.oppref && e.action_source === "mobile_app")).toBe(true);
    expect(JSON.stringify(events)).not.toMatch(/email|GPS|fitness|coaching|user_synthetic/);
  });
  it("never invents attribution or fallback identifiers", async () => {
    expect(await run.intake(owner, { ...grant, oppref: undefined })).toBe("unattributed");
    expect(b.send).not.toHaveBeenCalled(); expect(b.userCreatedAt).not.toHaveBeenCalled();
    await run.receipt(owner, receipt()); expect(b.send).not.toHaveBeenCalled();
  });
  it.each(["", "has spaces", "x".repeat(1025), "\u0000"])("rejects invalid reference %j", async ref => {
    await run.intake(owner, { ...grant, oppref: ref });
    expect(b.send).not.toHaveBeenCalled();
  });
  it("does not call an existing-account login a new registration", async () => {
    b.userCreatedAt = async () => now - 30 * 86400_000;
    await run.intake(owner, grant);
    expect(vi.mocked(b.send).mock.calls.map(([e]) => e.type)).toEqual(["app_installed"]);
  });
  it("one install/referrer cannot migrate to another account", async () => {
    await run.intake(owner, grant);
    expect(await run.intake("user_syntheticB", grant)).toBe("denied");
    expect(states.get("user_syntheticB")!.oppref).toBeUndefined();
    expect(vi.mocked(b.send).mock.calls).toHaveLength(2);
  });
  it("missing consent/version and stale generations fail closed", async () => {
    expect(await run.intake(owner, { ...grant, consentVersion: undefined })).toBe("denied");
    expect(await run.intake(owner, { ...grant, action: "lifecycle" })).toBe("denied");
    await run.intake(owner, grant);
    await run.intake(owner, { ...grant, action: "withdraw", choiceAt: now + 1 });
    expect(await run.intake(owner, grant)).toBe("denied");
    expect(await run.intake(owner, { ...grant, choiceAt: now + 1 })).toBe("denied");
    expect(states.get(owner)!.consent).toBe(false);
  });
  it("withdrawal scrubs queued payloads and click, re-opt-in never backfills cancelled milestones", async () => {
    b.send = vi.fn(async () => { throw new Error("synthetic lost acknowledgement"); });
    await run.intake(owner, grant);
    await run.intake(owner, { ...grant, action: "withdraw", choiceAt: now + 1 });
    expect(states.get(owner)!.oppref).toBeUndefined();
    expect(states.get(owner)!.events.every(e => !e.payload && e.status === "cancelled")).toBe(true);
    b.send = vi.fn(async () => {});
    await run.intake(owner, { ...grant, generation: "22345678-1234-4234-8234-123456789012", choiceAt: now + 2 });
    expect(b.send).not.toHaveBeenCalled();
  });
  it("retries ambiguous CAPI delivery using the same ID after persistence survives service recreation", async () => {
    b.send = vi.fn(async () => { throw new Error("synthetic acknowledgement loss"); });
    await run.intake(owner, grant);
    const id = vi.mocked(b.send).mock.calls[0][0].id;
    b.send = vi.fn(async () => {});
    await createOpenAIMeasurement(b).intake(owner, grant);
    expect(vi.mocked(b.send).mock.calls[0][0].id).toBe(id);
    await run.intake(owner, grant);
    expect(b.send).toHaveBeenCalledTimes(2); // install retry + registration, no duplicate
  });
  it("an authenticated positive initial payment queues once; only current consent intake flushes it", async () => {
    await run.intake(owner, grant);
    vi.mocked(b.send).mockClear();
    await run.receipt(owner, receipt()); await run.receipt(owner, receipt());
    expect(b.send).not.toHaveBeenCalled();
    await run.intake(owner, grant);
    expect(b.send).toHaveBeenCalledTimes(1);
    expect(vi.mocked(b.send).mock.calls[0][0]).toMatchObject({
      type: "subscription_created", data: { type: "plan_enrollment", amount: 499, currency: "GBP" },
    });
  });
  it("accepts an explicitly identified first paid trial conversion, not ordinary renewal", async () => {
    await run.intake(owner, grant); vi.mocked(b.send).mockClear();
    await run.receipt(owner, receipt({ type: "RENEWAL", is_trial_conversion: true }));
    await run.intake(owner, grant);
    expect(b.send).toHaveBeenCalledTimes(1);
  });
  it.each([
    { period_type: "TRIAL" }, { period_type: "INTRO" }, { type: "RENEWAL" },
    { type: "TEMPORARY_ENTITLEMENT_GRANT" }, { type: "NON_RENEWING_PURCHASE" },
    { price_in_purchased_currency: 0 }, { price_in_purchased_currency: -1 },
    { environment: "SANDBOX" }, { store: "PROMOTIONAL" }, { store: "TEST_STORE" },
    { store: "APP_STORE" }, { is_family_share: true }, { offer_code: "synthetic-promo" },
    { app_id: "wrong-app" }, { app_user_id: "user_syntheticB" }, { product_id: "unknown" },
    { aliases: ["user_syntheticB"] }, { original_app_user_id: "user_syntheticB" },
    { currency: "" }, { currency: "ZZZ" }, { price_in_purchased_currency: 4.995 },
    { purchased_at_ms: now - 8 * 86400_000 },
    { purchased_at_ms: now - 10_000 },
  ] satisfies Partial<Receipt>[])("does not count an ineligible receipt %j", async changes => {
    await run.intake(owner, grant); vi.mocked(b.send).mockClear();
    await run.receipt(owner, receipt(changes)); await run.intake(owner, grant);
    expect(b.send).not.toHaveBeenCalled();
  });
  it.each(["CANCELLATION", "REFUND", "EXPIRATION"])("%s suppresses a pending positive and delayed initial webhook", async type => {
    await run.intake(owner, grant); vi.mocked(b.send).mockClear();
    await run.receipt(owner, receipt({ type }));
    await run.receipt(owner, receipt());
    await run.intake(owner, grant);
    expect(b.send).not.toHaveBeenCalled();
  });
  it("refund after enqueue removes pending payload without inventing negative revenue", async () => {
    await run.intake(owner, grant); vi.mocked(b.send).mockClear();
    await run.receipt(owner, receipt()); await run.receipt(owner, receipt({ type: "CANCELLATION" }));
    await run.intake(owner, grant);
    expect(b.send).not.toHaveBeenCalled();
  });
  it("returning accounts are not called first-time paying acquisitions without new-registration evidence", async () => {
    b.userCreatedAt = async () => now - 30 * 86400_000;
    await run.intake(owner, grant); vi.mocked(b.send).mockClear();
    await run.receipt(owner, receipt()); await run.intake(owner, grant);
    expect(b.send).not.toHaveBeenCalled();
  });
  it("uses the currency exponent for zero-decimal currencies", async () => {
    await run.intake(owner, grant); vi.mocked(b.send).mockClear();
    await run.receipt(owner, receipt({ price_in_purchased_currency: 500, currency: "JPY" }));
    await run.intake(owner, grant);
    expect(vi.mocked(b.send).mock.calls[0][0].data.amount).toBe(500);
  });
  it("CAPI failures do not throw, and payment eligibility never changes product entitlement", async () => {
    b.send = vi.fn(async () => { throw new Error("synthetic private provider detail"); });
    await expect(run.intake(owner, grant)).resolves.toBe("accepted");
    await expect(run.receipt(owner, receipt())).resolves.toBe("accepted");
    expect(Object.keys(states.get(owner)!)).not.toContain("entitlement");
  });
});
