import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { drizzle } from "drizzle-orm/node-postgres";

// No DATABASE_URL, provider credentials, application schema or existing server
// is used. The only database address is a newly created private Unix socket.
const f = vi.hoisted(() => ({
  execute: vi.fn(), transaction: vi.fn(), lockConnect: vi.fn(), crudConnect: vi.fn(),
}));
vi.mock("@workspace/db", () => ({
  db: { execute: f.execute, transaction: f.transaction },
  privacyLockPool: { connect: f.lockConnect }, pool: { connect: f.crudConnect },
}));
vi.mock("@clerk/express", () => ({
  getAuth: vi.fn(), clerkClient: { users: { deleteUser: vi.fn(async () => {}) } },
}));
vi.mock("../routes/community", () => ({
  deleteCommunityPhoto: vi.fn(async () => {}), listOwnedCommunityMedia: vi.fn(async () => []),
}));
vi.mock("../services/membershipAccess", () => ({ deleteRevenueCatCustomer: vi.fn(async () => {}) }));
// Match the existing community/provider boundary: this SQL-only fixture must
// never enumerate real private Legacy storage during account erasure.
vi.mock("../services/mountainLegacyMedia", () => ({ listOwnedLegacyMedia: vi.fn(async () => []) }));
import { eraseOwnedRecords, runAccountDeletion } from "../services/accountDeletion";
import { postgresMeasurementStore } from "../services/openaiMeasurementStore";
import { createOpenAIMeasurement, type Conversion } from "../services/openaiMeasurement";

const enabled = process.env.PRIVACY_DISPOSABLE_DB_TEST === "1";
describe.skipIf(!enabled)("real SQL on a newly created disposable PostgreSQL cluster", () => {
  let dir: string, crud: any, locks: any, started = false;
  function command(name: string, args: string[]) {
    const result = spawnSync(name, args, { encoding: "utf8", timeout: 30_000 });
    if (result.status !== 0) throw new Error(`Disposable database ${name} failed; no existing database was used`);
  }
  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), "summit-erasure-disposable-"));
    command("initdb", ["-D", join(dir, "data"), "-U", "synthetic", "-A", "trust", "--no-locale"]);
    command("pg_ctl", ["-D", join(dir, "data"), "-l", join(dir, "postgres.log"),
      "-o", `-k ${dir} -c listen_addresses='' -c max_connections=20`, "-w", "start"]);
    started = true;
    const require = createRequire(new URL("../../../../lib/db/package.json", import.meta.url));
    const { Pool } = require("pg");
    const options = { host: dir, user: "synthetic", database: "postgres", port: 5432 };
    crud = new Pool({ ...options, max: 2, connectionTimeoutMillis: 1500 });
    locks = new Pool({ ...options, max: 3, connectionTimeoutMillis: 1500 });
    const db = drizzle(crud);
    f.execute.mockImplementation(value => db.execute(value));
    f.transaction.mockImplementation(fn => db.transaction(fn));
    f.lockConnect.mockImplementation(() => locks.connect());
    f.crudConnect.mockImplementation(() => crud.connect());
    await crud.query(`
      CREATE TABLE privacy_deletion_jobs (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_user_id text UNIQUE NOT NULL,
        state jsonb NOT NULL, updated_at timestamptz DEFAULT now());
      CREATE TABLE canonical_activities (id text PRIMARY KEY, owner_user_id text NOT NULL);
      CREATE TABLE tracked_hill_sessions (user_id text NOT NULL,
        canonical_activity_id text REFERENCES canonical_activities(id) ON DELETE SET NULL,
        raw_gps_track jsonb);
      CREATE TABLE planned_routes (user_id text);
      CREATE TABLE community_posts (owner_user_id text, photo_path text);
      CREATE TABLE activity_preferences (owner text, cover_path text);
    `);
    await crud.query(readFileSync(new URL("../../../../lib/db/migrations/20261111_openai_measurement_PREPARED_ONLY.sql", import.meta.url), "utf8"));
  }, 40_000);
  afterAll(async () => {
    await Promise.all([crud?.end(), locks?.end()]);
    if (started) command("pg_ctl", ["-D", join(dir, "data"), "-m", "immediate", "-w", "stop"]);
    if (dir) rmSync(dir, { recursive: true, force: true });
  });
  it("finishes eight concurrent erasures with a two-connection CRUD pool", async () => {
    const results = await Promise.all(Array.from({ length: 8 }, (_, i) => runAccountDeletion(`concurrent-${i}`)));
    expect(results).toHaveLength(8);
    expect(results.every(result => result.accountDeleted && !result.deleted)).toBe(true);
    expect(new Set(results.map(result => result.requestId)).size).toBe(8);
    expect((await crud.query("SELECT count(*)::int AS n FROM privacy_deletion_jobs")).rows[0].n).toBe(8);
    expect(f.crudConnect).not.toHaveBeenCalled();
  }, 10_000);
  it("erases direct/linked GPS before FK ownership disappears and preserves a different account", async () => {
    await crud.query(`INSERT INTO canonical_activities VALUES ('a','owner-a'),('b','owner-b');
      INSERT INTO tracked_hill_sessions VALUES ('owner-a',NULL,'[]'),('legacy','a','[]'),('owner-b','b','[]');
      INSERT INTO planned_routes VALUES ('owner-a'),('owner-b')`);
    await eraseOwnedRecords("owner-a");
    expect((await crud.query("SELECT user_id FROM tracked_hill_sessions")).rows).toEqual([{ user_id: "owner-b" }]);
    expect((await crud.query("SELECT owner_user_id FROM canonical_activities")).rows).toEqual([{ owner_user_id: "owner-b" }]);
    expect((await crud.query("SELECT user_id FROM planned_routes")).rows).toEqual([{ user_id: "owner-b" }]);
    await eraseOwnedRecords("owner-a");
    expect((await crud.query("SELECT count(*)::int AS n FROM tracked_hill_sessions")).rows[0].n).toBe(1);
  });
  it("erases legacy direct-owner GPS when optional link columns do not exist", async () => {
    await crud.query("ALTER TABLE tracked_hill_sessions DROP COLUMN canonical_activity_id");
    await crud.query("INSERT INTO tracked_hill_sessions VALUES ('legacy-owner','[]')");
    await eraseOwnedRecords("legacy-owner");
    expect((await crud.query("SELECT user_id FROM tracked_hill_sessions")).rows).toEqual([{ user_id: "owner-b" }]);
  });
  it("persists optional delivery IDs across worker recreation and lost acknowledgements", async () => {
    const now = Date.now();
    const send = vi.fn(async (_event: Conversion) => { throw new Error("synthetic acknowledgement lost"); });
    const boundary = { ...postgresMeasurementStore(crud), enabled: () => true, now: () => now,
      appId: "synthetic", products: new Set(["synthetic"]), send,
      userCreatedAt: async () => now - 1000 };
    const input = { action: "grant" as const, generation: "12345678-1234-4234-8234-123456789012",
      choiceAt: now, consentVersion: "openai-android-v1", oppref: "synthetic-pg-click", installedAt: now - 2000 };
    await createOpenAIMeasurement(boundary).intake("user_pgA", input);
    const id = send.mock.calls[0]?.[0];
    const successes: any[] = [];
    await createOpenAIMeasurement({ ...boundary, send: async e => { successes.push(e); } }).intake("user_pgA", input);
    expect(successes).toHaveLength(2);
    expect(successes[0]).toEqual(id);
    const saved = await crud.query("SELECT state FROM openai_measurement WHERE owner_user_id='user_pgA'");
    expect(saved.rows[0].state.events.every((e: any) => e.status === "sent" && !e.payload)).toBe(true);
  });
  it("claim ownership is atomic, account cleanup removes only that owner's measurement", async () => {
    const store = postgresMeasurementStore(crud);
    await store.locked("user_pgA", async (_, save, claim) => { expect(await claim("synthetic-claim")).toBe(true); await save(); });
    await store.locked("user_pgB", async (_, save, claim) => {
      expect(await claim("synthetic-claim")).toBe(false);
      expect(await claim("synthetic-other")).toBe(true); await save();
    });
    await eraseOwnedRecords("user_pgA");
    expect((await crud.query("SELECT owner_user_id FROM openai_measurement")).rows).toEqual([{ owner_user_id: "user_pgB" }]);
    expect((await crud.query("SELECT owner_user_id FROM openai_measurement_clicks")).rows).toEqual([{ owner_user_id: "user_pgB" }]);
  });
  it("an erasure lock or retained deletion job prevents new measurement records", async () => {
    const lock = await locks.connect();
    try {
      await lock.query("SELECT pg_advisory_lock(hashtextextended($1,0))", ["erasure:user_deleting"]);
      await expect(postgresMeasurementStore(crud).locked("user_deleting", async () => {})).rejects.toThrow("Measurement unavailable");
    } finally {
      await lock.query("SELECT pg_advisory_unlock(hashtextextended($1,0))", ["erasure:user_deleting"]); lock.release();
    }
    await crud.query("INSERT INTO privacy_deletion_jobs(owner_user_id,state) VALUES ('user_deleted','{}')");
    await expect(postgresMeasurementStore(crud).locked("user_deleted", async () => {})).rejects.toThrow("Measurement unavailable");
    expect((await crud.query("SELECT count(*)::int n FROM openai_measurement WHERE owner_user_id IN ('user_deleted','user_deleting')")).rows[0].n).toBe(0);
  });
});
