import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import pg from "pg";
import { cleanupMeasurement, ATTRIBUTION_RETENTION_MS } from "../services/openaiMeasurementRetention";
import { measurementSchemaReady } from "../services/openaiMeasurementOperations";
import { createOpenAIMeasurement, emptyMeasurement } from "../services/openaiMeasurement";
import { postgresMeasurementStore } from "../services/openaiMeasurementStore";

// Explicit opt-in, fresh private Unix socket, no TCP and no DATABASE_URL.
describe.skipIf(process.env.PRIVACY_DISPOSABLE_DB_TEST !== "1")("retention on disposable PostgreSQL only", () => {
  let dir: string, pool: pg.Pool, started = false;
  const now = 1_800_000_000_000;
  function command(name: string, args: string[]) {
    const result = spawnSync(name, args, { encoding: "utf8", timeout: 30_000 });
    if (result.status !== 0) throw new Error(`Disposable ${name} unavailable; no existing database used`);
  }
  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), "summit-measurement-retention-"));
    command("initdb", ["-D", join(dir, "data"), "-U", "synthetic", "-A", "trust", "--no-locale"]);
    command("pg_ctl", ["-D", join(dir, "data"), "-l", join(dir, "postgres.log"),
      "-o", `-k ${dir} -c listen_addresses='' -c max_connections=12`, "-w", "start"]);
    started = true;
    pool = new pg.Pool({ host: dir, user: "synthetic", database: "postgres", port: 5432,
      max: 3, connectionTimeoutMillis: 1500 });
    const sql = readFileSync(new URL("../../../../lib/db/migrations/20261111_openai_measurement_PREPARED_ONLY.sql", import.meta.url), "utf8");
    await pool.query(sql);
  }, 30000);
  afterAll(async () => {
    await pool?.end();
    if (started) command("pg_ctl", ["-D", join(dir, "data"), "-m", "immediate", "-w", "stop"]);
    if (dir) rmSync(dir, { recursive: true, force: true });
  });
  async function seed(owner: string, old = true) {
    const installedAt = now - (old ? ATTRIBUTION_RETENTION_MS + 1 : 1000);
    const state = { ...emptyMeasurement(), consent: true, choiceAt: installedAt, grantedAt: installedAt,
      generation: "g1", oppref: "synthetic-only+click", installedAt,
      events: [{ key: "first_payment", status: "sent" }] };
    await pool.query("INSERT INTO openai_measurement(owner_user_id,state,updated_at) VALUES($1,$2,$3)",
      [owner, JSON.stringify(state), new Date(installedAt)]);
    await pool.query("INSERT INTO openai_measurement_clicks VALUES($1,$2)", [`claim-${owner}`, owner]);
    return state;
  }
  it("rejects incomplete schema, then recognizes required metadata without customer reads", async () => {
    expect(await measurementSchemaReady(pool)).toBe(false);
    await pool.query("CREATE TABLE privacy_deletion_jobs(owner_user_id text PRIMARY KEY)");
    expect(await measurementSchemaReady(pool)).toBe(true);
  });
  it("expires old attribution, preserves active other accounts and dedup claims, is idempotent", async () => {
    const old = await seed("user_old"); const active = await seed("user_active", false);
    expect(await cleanupMeasurement(pool, now)).toBe(1);
    expect(await cleanupMeasurement(pool, now)).toBe(0);
    const rows = await pool.query("SELECT owner_user_id,state FROM openai_measurement ORDER BY owner_user_id");
    expect(rows.rows.find(r => r.owner_user_id === "user_active").state).toEqual(active);
    const retired = rows.rows.find(r => r.owner_user_id === "user_old").state;
    expect(retired).toMatchObject({ retired: true, consent: false, choiceAt: old.choiceAt,
      generation: "g1", events: [{ key: "first_payment", status: "sent" }] });
    expect(retired.oppref).toBeUndefined(); expect(retired.installedAt).toBeUndefined();
    expect((await pool.query("SELECT count(*)::int AS n FROM openai_measurement_clicks")).rows[0].n).toBe(2);
  });
  it("read-only role is not reported ready for future measurement writes", async () => {
    await pool.query("CREATE ROLE synthetic_readonly");
    await pool.query("GRANT USAGE ON SCHEMA public TO synthetic_readonly");
    await pool.query("GRANT SELECT ON ALL TABLES IN SCHEMA public TO synthetic_readonly");
    const client = await pool.connect();
    try {
      await client.query("SET ROLE synthetic_readonly");
      expect(await measurementSchemaReady(client as unknown as pg.Pool)).toBe(false);
    } finally { await client.query("RESET ROLE"); client.release(); }
  });
  it("expires independent Reddit attribution and retains compact replay protection", async () => {
    const state = await seed("user_reddit_retention", false);
    const reddit = { allowed: true, retired: false, generation: "synthetic-reddit-generation",
      choiceAt: now - 1000, grantedAt: now - 1000, installedAt: now - ATTRIBUTION_RETENTION_MS - 1,
      uid: "1800000000000-1234567", events: [{ id: "synthetic-first-payment", name: "sr_first_paid",
        at: now - 1000, status: "attempted", revenue: "4.99", currency: "GBP", product: "synthetic-product" }] };
    await pool.query("UPDATE openai_measurement SET state=$2 WHERE owner_user_id=$1",
      ["user_reddit_retention", JSON.stringify({ ...state, reddit })]);
    expect(await cleanupMeasurement(pool, now)).toBe(1);
    const result = await pool.query("SELECT state FROM openai_measurement WHERE owner_user_id=$1", ["user_reddit_retention"]);
    expect(result.rows[0].state.reddit).toMatchObject({ allowed: false, retired: true,
      generation: reddit.generation, choiceAt: reddit.choiceAt });
    expect(result.rows[0].state.reddit.uid).toBeUndefined();
    expect(result.rows[0].state.reddit.installedAt).toBeUndefined();
    expect(result.rows[0].state.reddit.events[0].revenue).toBeUndefined();
    expect(result.rows[0].state.reddit.events[0].id).toBe("synthetic-first-payment");
  });
  it("real persisted tombstone rejects old and new grants after process recreation", async () => {
    const service = createOpenAIMeasurement({
      ...postgresMeasurementStore(pool), enabled: () => true, now: () => now,
      userCreatedAt: async () => now, send: async () => { throw new Error("must not deliver"); },
      appId: "synthetic", products: new Set(["synthetic"]),
    });
    expect(await service.intake("user_old", { action: "grant", generation: "g1",
      choiceAt: now - ATTRIBUTION_RETENTION_MS - 1, installedAt: now,
      oppref: "replayed", consentVersion: "openai-android-v1" })).toBe("denied");
    expect(await service.intake("user_old", { action: "grant", generation: "g2",
      choiceAt: now, installedAt: now, oppref: "replayed",
      consentVersion: "openai-android-v1" })).toBe("denied");
  });
  it("does not wait for erasure lock; next pass safely retries", async () => {
    await seed("user_locked");
    const client = await pool.connect();
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,0))", ["erasure:user_locked"]);
    try { expect(await cleanupMeasurement(pool, now)).toBe(0); }
    finally { await client.query("ROLLBACK"); client.release(); }
    expect(await cleanupMeasurement(pool, now)).toBe(1);
  });
  it("bounds a pass to 100 and finishes the remainder on the next pass", async () => {
    await pool.query(`INSERT INTO openai_measurement(owner_user_id,state,updated_at)
      SELECT 'user_batch_'||n,$1::jsonb,$2 FROM generate_series(1,102) AS n`,
      [JSON.stringify(emptyMeasurement()), new Date(now - ATTRIBUTION_RETENTION_MS - 1)]);
    expect(await cleanupMeasurement(pool, now)).toBe(100);
    expect(await cleanupMeasurement(pool, now)).toBe(2);
  });
  it("missing schema fails safely and leaves connection usable", async () => {
    await pool.query("DROP TABLE openai_measurement");
    await expect(cleanupMeasurement(pool, now)).rejects.toThrow("Measurement cleanup unavailable");
    expect((await pool.query("SELECT 1 AS ok")).rows[0].ok).toBe(1);
    expect(await measurementSchemaReady(pool)).toBe(false);
  });
});
