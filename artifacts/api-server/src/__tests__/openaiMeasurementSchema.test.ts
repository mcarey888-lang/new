import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createRequire } from "node:module";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import pg from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import * as normalSchema from "../../../../lib/db/src/schema/index";
import { measurementSchemaReady } from "../services/openaiMeasurementOperations";
import { cleanupMeasurement, ATTRIBUTION_RETENTION_MS } from "../services/openaiMeasurementRetention";
import { postgresMeasurementStore } from "../services/openaiMeasurementStore";
import { emptyMeasurement } from "../services/openaiMeasurement";
import { appsFlyerStore } from "../services/appsFlyerPreparation";

const f = vi.hoisted(() => ({ execute: vi.fn(), transaction: vi.fn() }));
vi.mock("@workspace/db", () => ({ db: f, privacyLockPool: { connect: vi.fn() } }));
vi.mock("@clerk/express", () => ({ getAuth: vi.fn(), clerkClient: { users: { deleteUser: vi.fn() } } }));
vi.mock("../routes/community", () => ({ deleteCommunityPhoto: vi.fn(), listOwnedCommunityMedia: vi.fn() }));
vi.mock("../services/membershipAccess", () => ({ deleteRevenueCatCustomer: vi.fn() }));
import { eraseOwnedRecords } from "../services/accountDeletion";

// Resolve the already-installed toolkit from the package owning the schema.
// Generation is pure: no drizzle.config.ts / DATABASE_URL / pushSchema call.
const require = createRequire(new URL("../../../../lib/db/package.json", import.meta.url));
const { generateDrizzleJson, generateMigration } = require("drizzle-kit/api");
const additions = ["openaiMeasurement", "openaiMeasurementClicks",
  "insertOpenaiMeasurementSchema", "insertOpenaiMeasurementClickSchema"];
const priorExports = Object.fromEntries(Object.entries(normalSchema).filter(([key]) => !additions.includes(key)));
const before = generateDrizzleJson(priorExports);
const after = generateDrizzleJson(normalSchema);
const delta: string[] = await generateMigration(before, after);

describe("measurement definitions in the normal supported Drizzle schema", () => {
  it("normal barrel generation adds exactly two tables and the reviewed owner index", () => {
    expect(Object.keys(after.tables).filter(key => !before.tables[key]).sort()).toEqual([
      "public.openai_measurement", "public.openai_measurement_clicks",
    ]);
    expect(delta).toHaveLength(3);
    expect(delta.filter(sql => /^CREATE TABLE/.test(sql))).toHaveLength(2);
    expect(delta.filter(sql => /^CREATE INDEX "openai_measurement_clicks_owner"/.test(sql))).toHaveLength(1);
    expect(delta.join("\n")).not.toMatch(/\b(DROP|ALTER|DELETE|UPDATE|TRUNCATE|GRANT|POLICY)\b/i);
  });
  it("all prior table definitions remain identical and repeated generation is a no-op", async () => {
    for (const [key, table] of Object.entries(before.tables)) expect(after.tables[key]).toEqual(table);
    expect(await generateMigration(after, after)).toEqual([]);
  });
  it("validated inserts require explicit owner/state and do not initialize consent", () => {
    expect(normalSchema.insertOpenaiMeasurementSchema.safeParse({ ownerUserId: "user_synthetic" }).success).toBe(false);
    const parsed = normalSchema.insertOpenaiMeasurementSchema.parse({
      ownerUserId: "user_synthetic", state: emptyMeasurement(),
    });
    expect(parsed.state).toEqual(emptyMeasurement());
    expect(parsed).not.toHaveProperty("updatedAt");
    expect(normalSchema.insertOpenaiMeasurementClickSchema.safeParse({ clickKey: "hash" }).success).toBe(false);
  });
});

describe.skipIf(process.env.PRIVACY_DISPOSABLE_DB_TEST !== "1")("generated versus reviewed SQL on disposable databases", () => {
  let dir: string, started = false;
  let admin: pg.Pool, reviewed: pg.Pool, generated: pg.Pool;
  const now = Date.now();
  function command(name: string, args: string[]) {
    const result = spawnSync(name, args, { encoding: "utf8", timeout: 30000 });
    if (result.status !== 0) throw new Error(`Disposable ${name} failed; no existing database used`);
  }
  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), "summit-measurement-schema-"));
    command("initdb", ["-D", join(dir, "data"), "-U", "synthetic", "-A", "trust", "--no-locale"]);
    command("pg_ctl", ["-D", join(dir, "data"), "-l", join(dir, "postgres.log"),
      "-o", `-k ${dir} -c listen_addresses='' -c max_connections=15`, "-w", "start"]);
    started = true;
    const options = { host: dir, user: "synthetic", port: 5432, max: 3, connectionTimeoutMillis: 1500 };
    admin = new pg.Pool({ ...options, database: "postgres" });
    await admin.query("CREATE DATABASE synthetic_reviewed");
    await admin.query("CREATE DATABASE synthetic_generated");
    reviewed = new pg.Pool({ ...options, database: "synthetic_reviewed" });
    generated = new pg.Pool({ ...options, database: "synthetic_generated" });
    await reviewed.query(readFileSync(new URL(
      "../../../../lib/db/migrations/20261111_openai_measurement_PREPARED_ONLY.sql", import.meta.url), "utf8"));
    // Sentinel represents unrelated existing data. Apply ONLY toolkit-generated
    // additive delta, never a full-schema push or anything pointed at the app DB.
    await generated.query("CREATE TABLE synthetic_sentinel (value text); INSERT INTO synthetic_sentinel VALUES ('unchanged')");
    for (const sql of delta) await generated.query(sql);
    const db = drizzle(generated);
    f.execute.mockImplementation(value => db.execute(value));
    f.transaction.mockImplementation(fn => db.transaction(fn));
  }, 30000);
  afterAll(async () => {
    await Promise.all([reviewed?.end(), generated?.end(), admin?.end()]);
    if (started) command("pg_ctl", ["-D", join(dir, "data"), "-m", "immediate", "-w", "stop"]);
    if (dir) rmSync(dir, { recursive: true, force: true });
  });
  async function catalog(pool: pg.Pool) {
    const columns = await pool.query(`SELECT table_name,column_name,data_type,is_nullable,column_default
      FROM information_schema.columns WHERE table_schema='public'
      AND table_name IN ('openai_measurement','openai_measurement_clicks')
      ORDER BY table_name,ordinal_position`);
    const indexes = await pool.query(`SELECT tablename,indexname,indexdef FROM pg_indexes
      WHERE schemaname='public' AND tablename IN ('openai_measurement','openai_measurement_clicks')
      ORDER BY indexname`);
    const constraints = await pool.query(`SELECT c.relname,pg_get_constraintdef(k.oid) AS definition
      FROM pg_constraint k JOIN pg_class c ON c.oid=k.conrelid
      WHERE c.relnamespace='public'::regnamespace
      AND c.relname IN ('openai_measurement','openai_measurement_clicks') ORDER BY c.relname,k.conname`);
    return { columns: columns.rows, indexes: indexes.rows, constraints: constraints.rows };
  }
  it("generated tables/defaults/keys/indexes match reviewed SQL exactly", async () => {
    expect(await catalog(generated)).toEqual(await catalog(reviewed));
    expect((await generated.query("SELECT value FROM synthetic_sentinel")).rows).toEqual([{ value: "unchanged" }]);
    expect(await measurementSchemaReady(generated)).toBe(false); // erasure ledger not present yet
    await generated.query(`CREATE TABLE privacy_deletion_jobs (
      owner_user_id text PRIMARY KEY, state jsonb NOT NULL DEFAULT '{}')`);
    expect(await measurementSchemaReady(generated)).toBe(true);
  });
  it("keeps raw state explicit, owner keys unique and claims globally unique", async () => {
    await expect(generated.query("INSERT INTO openai_measurement(owner_user_id) VALUES ('missing-state')"))
      .rejects.toMatchObject({ code: "23502" });
    await postgresMeasurementStore(generated).locked("user_A", async (state, save, claim) => {
      state.choiceAt = now - 1000; state.generation = "original";
      expect(await claim("synthetic-global-claim")).toBe(true); await save();
    });
    await postgresMeasurementStore(generated).locked("user_B", async (_state, _save, claim) => {
      expect(await claim("synthetic-global-claim")).toBe(false);
    });
    await expect(generated.query("INSERT INTO openai_measurement VALUES ('user_A','{}',now())"))
      .rejects.toMatchObject({ code: "23505" });
  });
  it("default PUBLIC access is denied; a distinct API role requires explicit CRUD and ledger SELECT", async () => {
    await generated.query("CREATE ROLE synthetic_worker");
    const client = await generated.connect();
    try {
      await client.query("SET ROLE synthetic_worker");
      expect(await measurementSchemaReady(client as unknown as pg.Pool)).toBe(false);
      await expect(client.query("SELECT state FROM openai_measurement")).rejects.toMatchObject({ code: "42501" });
      await client.query("RESET ROLE");
      await client.query("GRANT USAGE ON SCHEMA public TO synthetic_worker");
      await client.query("GRANT SELECT,INSERT,UPDATE,DELETE ON openai_measurement,openai_measurement_clicks TO synthetic_worker");
      await client.query("GRANT SELECT ON privacy_deletion_jobs TO synthetic_worker");
      await client.query("SET ROLE synthetic_worker");
      expect(await measurementSchemaReady(client as unknown as pg.Pool)).toBe(true);
    } finally { await client.query("RESET ROLE"); client.release(); }
  });
  it("reviewed cleanup preserves tombstones on generated schema and other accounts", async () => {
    await generated.query("UPDATE openai_measurement SET state=$2,updated_at=$3 WHERE owner_user_id=$1",
      ["user_A", JSON.stringify({ ...emptyMeasurement(), consent: false, generation: "original",
        choiceAt: now - ATTRIBUTION_RETENTION_MS - 1, oppref: "synthetic", installedAt: now - ATTRIBUTION_RETENTION_MS - 1 }),
      new Date(now - ATTRIBUTION_RETENTION_MS - 1)]);
    expect(await cleanupMeasurement(generated, now)).toBe(1);
    const rows = await generated.query("SELECT owner_user_id,state FROM openai_measurement ORDER BY owner_user_id");
    expect(rows.rows[0].state).toMatchObject({ retired: true, generation: "original", consent: false });
    expect(rows.rows[0].state).not.toHaveProperty("oppref");
    expect(rows.rows[1].state).toEqual(emptyMeasurement());
  });
  it("actual account erasure removes only owner rows/claims; ledger prevents revival", async () => {
    await generated.query("INSERT INTO openai_measurement_clicks VALUES ('claim-B','user_B')");
    await generated.query("INSERT INTO privacy_deletion_jobs(owner_user_id) VALUES ('user_A')");
    await eraseOwnedRecords("user_A");
    expect((await generated.query("SELECT owner_user_id FROM openai_measurement")).rows).toEqual([{ owner_user_id: "user_B" }]);
    expect((await generated.query("SELECT owner_user_id FROM openai_measurement_clicks")).rows).toEqual([{ owner_user_id: "user_B" }]);
    await expect(postgresMeasurementStore(generated).locked("user_A", async () => {}))
      .rejects.toThrow("Measurement unavailable");
    await eraseOwnedRecords("user_A"); // idempotent, unrelated sentinel preserved
    expect((await generated.query("SELECT value FROM synthetic_sentinel")).rows).toEqual([{ value: "unchanged" }]);
  });
  it("AppsFlyer preparation shares durable erasure locks, bounded retention and owner-only deletion", async () => {
    const store = appsFlyerStore(generated);
    await store.locked("user_AF", async (s, save, claim) => {
      s.allowed = true; s.generation = "synthetic-af-generation"; s.choiceAt = now - 1000;
      s.uid = "1800000000000-1234567"; s.installedAt = now - 91 * 86400_000;
      s.events.push({ id: "synthetic-stable-id", name: "sr_first_paid", at: now - 1000,
        status: "attempted", revenue: "4.99", currency: "GBP", product: "synthetic" });
      await claim("synthetic-af-claim"); await save();
    });
    expect(await cleanupMeasurement(generated, now)).toBe(1);
    await store.locked("user_AF", async s => {
      expect(s.retired).toBe(true); expect(s.uid).toBeUndefined();
      expect(s.events[0]).not.toHaveProperty("revenue");
      expect(s.events[0].status).toBe("attempted"); // no replay after compaction
    });
    await generated.query("INSERT INTO privacy_deletion_jobs(owner_user_id) VALUES ('user_AF')");
    await eraseOwnedRecords("user_AF");
    expect((await generated.query("SELECT owner_user_id FROM openai_measurement")).rows).toEqual([{ owner_user_id: "user_B" }]);
    expect((await generated.query("SELECT owner_user_id FROM openai_measurement_clicks")).rows).toEqual([{ owner_user_id: "user_B" }]);
    await expect(store.locked("user_AF", async () => {})).rejects.toThrow("Measurement unavailable");
  });
});
