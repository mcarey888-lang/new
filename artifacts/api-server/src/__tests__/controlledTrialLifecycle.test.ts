import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import { CONTROLLED_TRIAL_ROW, cleanupControlledTrial, eraseControlledTrialOwner,
  trialOwnerCommitment, trialRunCommitment, MAX_RETIRED_TRIALS,
  type ControlledTrialBox } from "../services/controlledTrialLifecycle";
import { createControlledTrial, deviceCommitment, installCommitment, type Trial } from "../services/controlledMeasurementTrial";
import { controlledTrialStore } from "../services/controlledTrialStore";
import { cleanupMeasurement } from "../services/openaiMeasurementRetention";
import { emptyMeasurement } from "../services/openaiMeasurement";

const dbMock = vi.hoisted(() => ({ transaction: vi.fn() }));
vi.mock("@workspace/db", () => ({ db: dbMock, privacyLockPool: {} }));
vi.mock("@clerk/express", () => ({ getAuth: vi.fn(), clerkClient: {} }));
vi.mock("../routes/community", () => ({ deleteCommunityPhoto: vi.fn(), listOwnedCommunityMedia: vi.fn() }));
vi.mock("../services/membershipAccess", () => ({ deleteRevenueCatCustomer: vi.fn() }));
import { eraseOwnedRecords } from "../services/accountDeletion";

const now = Date.UTC(2026, 11, 4, 12), owner = "user_syntheticA";
function trial(): Trial {
  return { id: "a".repeat(32), device: deviceCommitment("d".repeat(64)), build: "105",
    issuedAt: now - 120_000, expiresAt: now + 60_000, partners: ["openai"],
    revoked: false, owner: trialOwnerCommitment(owner), session: trialOwnerCommitment("session_synthetic"),
    choices: { openai: true, reddit: false, at: now - 110_000 },
    started: true, startedAt: now - 100_000, registered: now - 90_000,
    uid: "1234567890123-1234567", os: "15", sdkBoundAt: now - 100_000,
    installConfirmation: { sdkIdCommitment: installCommitment("1234567890123-1234567"),
      mediaSource: "openai_int", confirmedAt: now - 1000, basis: "operator_observed_appsflyer" },
    events: [{ id: "registration-once", name: "registration", at: now - 90_000,
      partners: ["openai"], attempted: [], acknowledged: [] }] };
}
describe("controlled trial lifecycle without database or providers", () => {
  it("preserves an active trial byte-for-byte, even with a backwards clock", () => {
    const box = { trial: trial() }, before = JSON.stringify(box);
    expect(cleanupControlledTrial(box, now)).toBe(false);
    expect(cleanupControlledTrial(box, now - 999_000)).toBe(false);
    expect(JSON.stringify(box)).toBe(before);
  });
  it.each(["expired", "revoked", "invalid"] as const)("removes %s payload but retains only a run tombstone", reason => {
    const box: ControlledTrialBox = { trial: trial() };
    if (reason === "expired") box.trial!.expiresAt = now;
    if (reason === "revoked") box.trial!.revoked = true;
    if (reason === "invalid") box.trial!.expiresAt = Number.NaN;
    expect(cleanupControlledTrial(box, now)).toBe(true);
    expect(box).toEqual({ retiredRuns: [trialRunCommitment("a".repeat(32))] });
    expect(cleanupControlledTrial(box, now)).toBe(false);
  });
  it("erases only the matching bound account, without storing its identity in a tombstone", () => {
    const box: ControlledTrialBox = { trial: trial() };
    expect(eraseControlledTrialOwner(box, "user_syntheticB")).toBe(false);
    expect(eraseControlledTrialOwner(box, owner)).toBe(true);
    expect(JSON.stringify(box)).not.toContain(trialOwnerCommitment(owner));
    expect(JSON.stringify(box)).not.toContain("registration-once");
  });
  it("does not associate a pre-registration device with an arbitrary account erasure", () => {
    const box = { trial: trial() }; delete box.trial.owner;
    expect(eraseControlledTrialOwner(box, owner)).toBe(false);
    expect(box.trial).toBeDefined();
  });
  it("does not evict replay tombstones to permit more enrollment", async () => {
    const box: ControlledTrialBox = { retiredRuns: Array(MAX_RETIRED_TRIALS).fill("f".repeat(64)) };
    const service = createControlledTrial({ store: async run => run(box), now: () => now,
      config: () => ({ reviewed: false, integrations: [], inventoryExpiresAt: 0, allowanceExpiresAt: 0 }),
      accountCreatedAt: async () => now, send: vi.fn() });
    expect((await service.approve({ id: "b".repeat(32), device: "e".repeat(64),
      build: "105", minutes: 30, partners: ["openai"] })).status).toBe("trial_ledger_full");
    expect(box.retiredRuns).toHaveLength(MAX_RETIRED_TRIALS);
  });
});

// Explicit opt-in, new private Unix socket, no TCP, no existing DATABASE_URL.
describe.skipIf(process.env.PRIVACY_DISPOSABLE_DB_TEST !== "1")("controlled erasure on disposable PostgreSQL", () => {
  let dir: string, pool: pg.Pool, started = false, clock = now;
  const send = vi.fn(async () => {});
  const context = { deviceProof: "d".repeat(64), build: "105", owner, session: "session_synthetic" };
  function command(name: string, args: string[]) {
    const p = spawnSync(name, args, { encoding: "utf8", timeout: 30_000 });
    if (p.status !== 0) throw new Error(`Disposable ${name} failed; no existing database used`);
  }
  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), "summit-controlled-cleanup-"));
    command("initdb", ["-D", join(dir, "data"), "-U", "synthetic", "-A", "trust", "--no-locale"]);
    command("pg_ctl", ["-D", join(dir, "data"), "-l", join(dir, "postgres.log"),
      "-o", `-k ${dir} -c listen_addresses='' -c max_connections=12`, "-w", "start"]);
    started = true;
    pool = new pg.Pool({ host: dir, user: "synthetic", database: "postgres", port: 5432,
      max: 4, connectionTimeoutMillis: 1500 });
    await pool.query(readFileSync(new URL("../../../../lib/db/migrations/20261111_openai_measurement_PREPARED_ONLY.sql", import.meta.url), "utf8"));
    await pool.query("CREATE TABLE privacy_deletion_jobs(owner_user_id text PRIMARY KEY)");
    const db = drizzle(pool);
    dbMock.transaction.mockImplementation(fn => db.transaction(fn));
  }, 30_000);
  afterAll(async () => {
    await pool?.end();
    if (started) command("pg_ctl", ["-D", join(dir, "data"), "-m", "immediate", "-w", "stop"]);
    if (dir) rmSync(dir, { recursive: true, force: true });
  });
  beforeEach(async () => {
    await pool.query("TRUNCATE openai_measurement,openai_measurement_clicks,privacy_deletion_jobs");
    send.mockReset(); clock = now;
  });
  const service = () => createControlledTrial({ now: () => clock, store: controlledTrialStore(pool),
    accountCreatedAt: async () => now - 90_000, send,
    config: () => ({ reviewed: true, integrations: ["openai_int", "reddit_int"],
      inventoryExpiresAt: now + 3600_000, allowanceExpiresAt: now + 3600_000, devKey: "synthetic-only" }) });
  async function seed(t = trial()) {
    const state = { ...emptyMeasurement(), controlledAndroidTrial: { trial: t } };
    await pool.query("INSERT INTO openai_measurement VALUES($1,$2,$3)",
      [CONTROLLED_TRIAL_ROW, JSON.stringify(state), new Date(now - 100 * 86400_000)]);
    return state;
  }
  async function box(): Promise<ControlledTrialBox> {
    const r = await pool.query("SELECT state FROM openai_measurement WHERE owner_user_id=$1", [CONTROLLED_TRIAL_ROW]);
    return r.rows[0].state.controlledAndroidTrial;
  }
  it("sweeps an expired record, retains run protection and leaves normal dedup claims untouched", async () => {
    const t = trial(); t.expiresAt = now; await seed(t);
    await pool.query("INSERT INTO openai_measurement_clicks VALUES('synthetic-claim','user_other')");
    expect(await cleanupMeasurement(pool, now)).toBe(1);
    expect(await box()).toEqual({ retiredRuns: [trialRunCommitment(t.id)] });
    expect(await cleanupMeasurement(pool, now)).toBe(0);
    expect((await pool.query("SELECT count(*) AS n FROM openai_measurement_clicks")).rows[0].n).toBe("1");
    expect((await service().approve({ id: t.id, device: t.device, build: "105",
      minutes: 30, partners: ["openai"] })).status).toBe("trial_run_already_consumed");
    expect((await service().approve({ id: "b".repeat(32), device: t.device, build: "105",
      minutes: 30, partners: ["openai"] })).status).toBe("approved");
    expect((await box()).trial!.events).toEqual([]);
    expect((await box()).retiredRuns).toContain(trialRunCommitment(t.id));
  });
  it("does not apply ordinary 90-day compaction to the active shared trial", async () => {
    const before = await seed();
    expect(await cleanupMeasurement(pool, now)).toBe(0);
    expect(await box()).toEqual(before.controlledAndroidTrial);
    await service().operate(context, "flush");
    await service().operate(context, "flush");
    expect(send).toHaveBeenCalledTimes(1);
    expect((await box()).trial!.events[0].attempted).toEqual(["openai"]);
  });
  it("commits exact-run closeout without sweeping ordinary records or permitting replay", async () => {
    const t = trial(); await seed(t);
    await pool.query("INSERT INTO openai_measurement(owner_user_id,state) VALUES($1,$2)",
      ["user_synthetic_unrelated", JSON.stringify({ sentinel: "unchanged", installedAt: 1 })]);
    const before = (await pool.query("SELECT state,updated_at FROM openai_measurement WHERE owner_user_id=$1",
      ["user_synthetic_unrelated"])).rows[0];
    expect(await service().closeout("c".repeat(32))).toEqual({ status: "different_trial_not_changed" });
    expect((await box()).trial!.id).toBe(t.id);
    expect(await service().closeout(t.id)).toEqual({ status: "closed_verified" });
    expect((await box()).trial).toBeUndefined();
    expect((await box()).retiredRuns).toContain(trialRunCommitment(t.id));
    expect(await service().closeout(t.id)).toEqual({ status: "closed_verified" });
    expect((await pool.query("SELECT state,updated_at FROM openai_measurement WHERE owner_user_id=$1",
      ["user_synthetic_unrelated"])).rows[0]).toEqual(before);
    expect((await service().approve({ id: t.id, device: t.device, build: "105",
      minutes: 30, partners: ["openai"] })).status).toBe("trial_run_already_consumed");
    await service().operate(context, "flush");
    expect(send).not.toHaveBeenCalled();
  });
  it("skips a locked expired record and removes it on the next sweep", async () => {
    const t = trial(); t.expiresAt = now; await seed(t);
    const lock = await pool.connect();
    try {
      await lock.query("BEGIN");
      await lock.query("SELECT state FROM openai_measurement WHERE owner_user_id=$1 FOR UPDATE", [CONTROLLED_TRIAL_ROW]);
      expect(await cleanupMeasurement(pool, now)).toBe(0);
      await lock.query("COMMIT");
      expect(await cleanupMeasurement(pool, now)).toBe(1);
    } finally { await lock.query("ROLLBACK"); lock.release(); }
  });
  it("actual account-record erasure removes a matching active trial and prevents stale delivery/re-enrollment", async () => {
    await seed();
    await pool.query("INSERT INTO privacy_deletion_jobs VALUES($1)", [owner]);
    await eraseOwnedRecords(owner);
    expect((await box()).trial).toBeUndefined();
    expect((await service().operate(context, "flush")).status).toBe("not_authorized");
    expect(send).not.toHaveBeenCalled();
    expect((await service().approve({ id: trial().id, device: trial().device,
      build: "105", minutes: 30, partners: ["openai"] })).status).toBe("trial_run_already_consumed");
  });
  it("erasing another account cannot revoke or alter the active test", async () => {
    const before = await seed();
    await eraseOwnedRecords("user_syntheticB");
    expect(await box()).toEqual(before.controlledAndroidTrial);
  });
  it("blocks a bound owner as soon as the durable deletion job exists, before record cleanup", async () => {
    await seed();
    await pool.query("INSERT INTO privacy_deletion_jobs VALUES($1)", [owner]);
    await expect(service().operate(context, "flush")).rejects.toThrow("unavailable");
    expect(send).not.toHaveBeenCalled();
    expect((await box()).trial!.events[0].attempted).toEqual([]);
  });
  it("blocks first bind of an already deleted account and rolls back its pending registration", async () => {
    const t = trial(); delete t.owner; delete t.session; delete t.registered; t.events = [];
    await seed(t);
    await pool.query("INSERT INTO privacy_deletion_jobs VALUES($1)", [owner]);
    await expect(service().operate(context, "bind")).rejects.toThrow("unavailable");
    expect((await box()).trial!.owner).toBeUndefined();
    expect((await box()).trial!.events).toEqual([]);
  });
  it("checks the deletion ledger again after a registration lookup, before COMMIT", async () => {
    const t = trial(); delete t.owner; delete t.session; delete t.registered; t.events = [];
    await seed(t);
    const s = createControlledTrial({ now: () => now, store: controlledTrialStore(pool),
      config: () => ({ reviewed: false, integrations: [], inventoryExpiresAt: 0, allowanceExpiresAt: 0 }),
      send, accountCreatedAt: async () => {
        await pool.query("INSERT INTO privacy_deletion_jobs VALUES($1)", [owner]);
        return now - 90_000;
      } });
    await expect(s.operate(context, "bind")).rejects.toThrow("unavailable");
    expect((await box()).trial!.owner).toBeUndefined();
    expect(send).not.toHaveBeenCalled();
  });
  it("serializes concurrent flushes and retains attempted markers after uncertain delivery", async () => {
    await seed(); send.mockRejectedValueOnce(new Error("synthetic unknown handoff"));
    await service().operate(context, "flush");
    // Contention deliberately fails closed (503 at HTTP), not a retry loop.
    // Wait for every transaction before the next test truncates its database.
    await Promise.allSettled([service().operate(context, "flush"), service().operate(context, "flush")]);
    await cleanupMeasurement(pool, now);
    await service().operate(context, "flush");
    expect(send).toHaveBeenCalledTimes(1);
    expect((await box()).trial!.events[0].acknowledged).toEqual([]);
  });
  it("fails closed under simultaneous first flushes without duplicate delivery", async () => {
    await seed();
    await Promise.allSettled([service().operate(context, "flush"), service().operate(context, "flush")]);
    await service().operate(context, "flush");
    expect(send.mock.calls.length).toBeLessThanOrEqual(1);
    expect((await box()).trial!.events[0].attempted).toEqual(["openai"]);
  });
  it("never delivers a stale fact after expiry cleanup, including duplicate receipt arrival", async () => {
    await seed(); clock = now + 60_000;
    expect(await cleanupMeasurement(pool, clock)).toBe(1);
    expect((await service().operate(context, "flush")).status).toBe("not_authorized");
    expect(await service().sandboxReceipt({ app_id: "synthetic", app_user_id: owner,
      transaction_id: "synthetic-receipt", type: "INITIAL_PURCHASE", environment: "SANDBOX",
      store: "PLAY_STORE", period_type: "NORMAL", purchased_at_ms: now,
      product_id: "synthetic-product", price_in_purchased_currency: 1 },
    "synthetic", new Set(["synthetic-product"]))).toBe("ignored");
    expect(send).not.toHaveBeenCalled();
  });
  it("rolls back account erasure if the controlled-row update fails", async () => {
    await seed();
    await pool.query(`CREATE FUNCTION reject_control_update() RETURNS trigger LANGUAGE plpgsql AS
      $$ BEGIN RAISE EXCEPTION 'synthetic update failure'; END $$;
      CREATE TRIGGER reject_control_update BEFORE UPDATE ON openai_measurement
      FOR EACH ROW EXECUTE FUNCTION reject_control_update()`);
    try {
      await expect(eraseOwnedRecords(owner)).rejects.toThrow();
      expect((await box()).trial).toEqual(trial());
    } finally {
      await pool.query("DROP TRIGGER reject_control_update ON openai_measurement; DROP FUNCTION reject_control_update()");
    }
  });
  it("rolls back a failed expiry sweep without losing payload or its once-only markers", async () => {
    const t = trial(); t.expiresAt = now; t.events[0].attempted = ["openai"];
    await seed(t);
    await pool.query(`CREATE FUNCTION reject_sweep() RETURNS trigger LANGUAGE plpgsql AS
      $$ BEGIN RAISE EXCEPTION 'synthetic sweep failure'; END $$;
      CREATE TRIGGER reject_sweep BEFORE UPDATE ON openai_measurement
      FOR EACH ROW EXECUTE FUNCTION reject_sweep()`);
    try {
      await expect(cleanupMeasurement(pool, now)).rejects.toThrow("Measurement cleanup unavailable");
      expect((await box()).trial).toEqual(t);
    } finally {
      await pool.query("DROP TRIGGER reject_sweep ON openai_measurement; DROP FUNCTION reject_sweep()");
    }
    expect(await cleanupMeasurement(pool, now)).toBe(1);
    expect((await box()).retiredRuns).toContain(trialRunCommitment(t.id));
  });
});
