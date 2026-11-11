import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  createOpenAIMeasurement, emptyMeasurement,
  type Boundary, type MeasurementState, type Receipt,
} from "../services/openaiMeasurement";

const DAY = 86400_000;
const dayZero = Date.UTC(2026, 10, 1, 12);
const owner = "user_syntheticConsentA";
const other = "user_syntheticConsentB";
const originalGeneration = "11111111-1111-4111-8111-111111111111";
const withdrawalGeneration = "22222222-2222-4222-8222-222222222222";
const regrantGeneration = "33333333-3333-4333-8333-333333333333";
const grant = {
  action: "grant" as const, generation: originalGeneration, choiceAt: dayZero,
  consentVersion: "openai-android-v1", oppref: "synthetic-original-click",
  installedAt: dayZero - 100_000,
};
const withdrawal = {
  action: "withdraw" as const, generation: withdrawalGeneration, choiceAt: dayZero + DAY,
};
let clock: number;
let states: Map<string, MeasurementState>;
let claims: Map<string, string>;
let b: Boundary;
let service: ReturnType<typeof createOpenAIMeasurement>;
const sent = () => vi.mocked(b.send).mock.calls.map(([e]) => e);
const state = () => states.get(owner)!;
const payment = (patch: Partial<Receipt> = {}): Receipt => ({
  id: "synthetic-fresh-payment", app_id: "synthetic-app", app_user_id: owner,
  type: "INITIAL_PURCHASE", environment: "PRODUCTION", store: "PLAY_STORE",
  product_id: "synthetic-monthly", transaction_id: "synthetic-transaction",
  purchased_at_ms: clock - 1000, event_timestamp_ms: clock,
  period_type: "NORMAL", price_in_purchased_currency: 4.99, currency: "GBP",
  ...patch,
});

beforeEach(() => {
  clock = dayZero + 2000;
  states = new Map(); claims = new Map();
  b = {
    enabled: () => true, now: () => clock, appId: "synthetic-app",
    products: new Set(["synthetic-monthly"]),
    userCreatedAt: vi.fn(async () => dayZero - 50_000),
    send: vi.fn(async () => {}),
    // Clone-on-read/save models durable snapshots, not an accidentally mutable
    // process-local state reference. There are no database/provider calls.
    locked: async (id, run) => {
      const snapshot = structuredClone(states.get(id) ?? emptyMeasurement());
      return run(snapshot, async () => { states.set(id, structuredClone(snapshot)); }, async key => {
        if (claims.has(key) && claims.get(key) !== id) return false;
        claims.set(key, id); return true;
      });
    },
  };
  service = createOpenAIMeasurement(b);
});

describe("consent ordering is independent from conversion event age", () => {
  it("day-eight first payment sends once using unchanged day-zero consent, without redating any event", async () => {
    await service.intake(owner, grant);
    const originalEvents = structuredClone(sent());
    const originalGrantedAt = state().grantedAt;
    clock += 8 * DAY;
    const paid = payment();
    await service.receipt(owner, paid);
    await service.receipt(owner, paid);
    expect(sent()).toHaveLength(2); // webhooks still cannot flush
    expect(await service.intake(owner, grant)).toBe("accepted");
    expect(await createOpenAIMeasurement(b).intake(owner, grant)).toBe("accepted");
    await service.receipt(owner, paid);
    await service.intake(owner, grant);
    expect(sent().map(e => e.type)).toEqual([
      "app_installed", "registration_completed", "subscription_created",
    ]);
    expect(sent().slice(0, 2)).toEqual(originalEvents);
    expect(sent()[2]).toMatchObject({
      timestamp_ms: paid.purchased_at_ms, oppref: grant.oppref,
      data: { amount: 499, currency: "GBP" },
    });
    expect(state()).toMatchObject({
      consent: true, choiceAt: grant.choiceAt, generation: originalGeneration,
      grantedAt: originalGrantedAt, installedAt: grant.installedAt,
    });
  });

  it("offline withdrawal chosen on day one is accepted on day ten and cancels a queued purchase", async () => {
    await service.intake(owner, grant);
    clock += 8 * DAY;
    await service.receipt(owner, payment());
    clock += 2 * DAY;
    expect(await service.intake(owner, withdrawal)).toBe("withdrawn");
    expect(state()).toMatchObject({
      consent: false, generation: withdrawalGeneration, choiceAt: withdrawal.choiceAt,
    });
    expect(state().oppref).toBeUndefined();
    expect(state().events.every(e => !e.payload)).toBe(true);
    expect(state().events.find(e => e.key === "first_payment")?.status).toBe("cancelled");
    expect(await service.intake(owner, withdrawal)).toBe("withdrawn"); // idempotent
    expect(await service.intake(owner, grant)).toBe("denied");
    expect(sent()).toHaveLength(2);
  });

  it("an old but chronologically newer regrant can arrive late; older withdrawals and grants cannot replace it", async () => {
    await service.intake(owner, grant);
    clock += 10 * DAY;
    await service.intake(owner, withdrawal);
    const regrant = { ...grant, generation: regrantGeneration, choiceAt: dayZero + 2 * DAY };
    // Revocation scrubbed the reference and the original install is now too old
    // to reacquire/backfill it. Recording the actual newer choice is still valid.
    expect(await service.intake(owner, regrant)).toBe("unattributed");
    expect(await service.intake(owner, withdrawal)).toBe("denied");
    expect(await service.intake(owner, grant)).toBe("denied");
    expect(state()).toMatchObject({ consent: true, generation: regrantGeneration, choiceAt: regrant.choiceAt });
    expect(sent()).toHaveLength(2);
  });

  it("a newer withdrawal wins over both equal-time and older grants, including delayed regrant replay", async () => {
    await service.intake(owner, grant);
    clock += 10 * DAY;
    const regrant = { ...grant, generation: regrantGeneration, choiceAt: dayZero + 2 * DAY };
    await service.intake(owner, regrant);
    const latestWithdrawal = { ...withdrawal, choiceAt: dayZero + 3 * DAY };
    await service.intake(owner, latestWithdrawal);
    expect(await service.intake(owner, regrant)).toBe("denied");
    expect(await service.intake(owner, { ...regrant, choiceAt: latestWithdrawal.choiceAt })).toBe("denied");
    expect(state().consent).toBe(false);
    expect(sent()).toHaveLength(2);
  });

  it("a lifecycle confirmation must match both stored choice time and exact generation", async () => {
    await service.intake(owner, grant);
    clock += 8 * DAY;
    await service.receipt(owner, payment());
    const unchanged = { ...grant, action: "lifecycle" as const };
    expect(await service.intake(owner, { ...unchanged, generation: regrantGeneration })).toBe("denied");
    expect(await service.intake(owner, { ...unchanged, choiceAt: grant.choiceAt + 1 })).toBe("denied");
    expect(sent()).toHaveLength(2);
    expect(await service.intake(owner, unchanged)).toBe("accepted");
    expect(sent()).toHaveLength(3);
  });

  it("an equal-time grant with another generation cannot flush or change consent", async () => {
    await service.intake(owner, grant);
    clock += 8 * DAY;
    await service.receipt(owner, payment());
    expect(await service.intake(owner, { ...grant, generation: regrantGeneration })).toBe("denied");
    expect(state().generation).toBe(originalGeneration);
    expect(sent()).toHaveLength(2);
  });

  it("a grant cannot refresh a stored generation's original choice time to flush a payment", async () => {
    await service.intake(owner, grant);
    clock += 8 * DAY;
    await service.receipt(owner, payment());
    expect(await service.intake(owner, { ...grant, choiceAt: clock })).toBe("denied");
    expect(state().choiceAt).toBe(grant.choiceAt);
    expect(sent()).toHaveLength(2);
    expect(await service.intake(owner, grant)).toBe("accepted");
    expect(sent()).toHaveLength(3);
  });

  it("current confirmation cannot backdate an expired queued conversion to make it sendable", async () => {
    await service.intake(owner, grant);
    clock += 8 * DAY;
    const paid = payment();
    await service.receipt(owner, paid);
    clock += 7 * DAY;
    await service.intake(owner, grant);
    expect(sent()).toHaveLength(2); // purchased_at is now seven days + one second old
    expect(state().events.find(e => e.key === "first_payment")).toEqual({
      key: "first_payment", status: "cancelled",
    });
    expect(state().choiceAt).toBe(grant.choiceAt);
  });

  it("accepts an event exactly seven days old without changing its timestamp", async () => {
    await service.intake(owner, grant);
    clock += 8 * DAY;
    const purchased = clock - 1000;
    await service.receipt(owner, payment({ purchased_at_ms: purchased }));
    clock = purchased + 7 * DAY;
    await service.intake(owner, grant);
    expect(sent()[2]?.timestamp_ms).toBe(purchased);
  });

  it("another account's confirmation cannot send this owner's pending conversion", async () => {
    await service.intake(owner, grant);
    clock += 8 * DAY;
    await service.receipt(owner, payment());
    expect(await service.intake(other, { ...grant, action: "lifecycle" })).toBe("denied");
    expect(await service.intake(other, { ...grant, choiceAt: clock, installedAt: grant.installedAt })).toBe("unattributed");
    expect(sent()).toHaveLength(2);
    expect(state().events.find(e => e.key === "first_payment")?.status).toBe("pending");
    await service.intake(owner, grant);
    expect(sent()).toHaveLength(3);
  });

  it.each([0, -1, NaN, Infinity, 1.5, Number.MAX_SAFE_INTEGER, dayZero + 2001])(
    "rejects invalid or future consent time %s without changing the existing choice", async choiceAt => {
      await service.intake(owner, grant);
      const before = structuredClone(state());
      expect(await service.intake(owner, { ...withdrawal, choiceAt })).toBe("denied");
      expect(state()).toEqual(before);
      expect(sent()).toHaveLength(2);
    },
  );

  it.each([0, -1, NaN, Infinity, 1.5, Number.MAX_SAFE_INTEGER, dayZero + 2001])(
    "rejects invalid or future installation time %s without storing consent/attribution", async installedAt => {
      expect(await service.intake(owner, { ...grant, installedAt })).toBe("denied");
      expect(states.has(owner)).toBe(false);
      expect(sent()).toHaveLength(0);
    },
  );

  it.each([
    { purchased_at_ms: 0 }, { purchased_at_ms: -1 }, { purchased_at_ms: NaN },
    { purchased_at_ms: dayZero + 2001 }, { event_timestamp_ms: dayZero + 2001 },
    { event_timestamp_ms: Infinity }, { event_timestamp_ms: 1.5 },
    { event_timestamp_ms: dayZero - 8 * DAY },
  ])("rejects invalid, future or expired payment event facts %j", async patch => {
    await service.intake(owner, grant);
    expect(await service.receipt(owner, payment(patch))).toBe("ignored");
    await service.intake(owner, grant);
    expect(sent()).toHaveLength(2);
    expect(state().events.some(e => e.key === "first_payment")).toBe(false);
  });
});
