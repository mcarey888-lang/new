/**
 * Real existing App Storage + fresh private PostgreSQL + actual HTTP handlers.
 * Clerk principals ONLY are synthetic/injected into this loopback-only harness.
 * This is NOT signed-in application acceptance, sensor evidence or a provider
 * conversion test. No real user ID is accepted, enumerated or erased.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createServer, type Server } from "node:http";
import { randomUUID } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import express from "express";
import sharp from "sharp";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";

const qa = vi.hoisted(() => ({
  owners: new Set<string>(),
  identityDeletes: vi.fn(async (_owner: string) => {}),
  receiptDeletes: vi.fn(async (_owner: string) => {}),
  database: null as any, pool: null as any, locks: null as any,
  summitPoint: false,
}));
vi.mock("@clerk/express", () => ({
  getAuth: (req: any) => {
    const owner = req.headers["x-synthetic-owner"];
    return { userId: typeof owner === "string" && qa.owners.has(owner) ? owner : null };
  },
  clerkClient: { users: { deleteUser: qa.identityDeletes } },
}));
vi.mock("../services/membershipAccess", () => ({ deleteRevenueCatCustomer: qa.receiptDeletes }));
vi.mock("@workspace/db", async original => ({
  ...await original<typeof import("@workspace/db")>(),
  // Every query uses a newly created local cluster, never DATABASE_URL or the
  // application's shared controlled-trial row/customer tables.
  db: new Proxy({}, { get: (_target, method) => (...args: any[]) => {
    if (!qa.database) throw new Error("Private QA database not started");
    return qa.database[method](...args);
  } }),
  privacyLockPool: { connect: (...args: any[]) => qa.locks.connect(...args) },
  // No customer/canonical engine enumeration. The lone peak is a QA fixture.
  executeEngineReadOnlyQuery: vi.fn(async () => [{
    id: "11111111-1111-4111-8111-111111111111", name: "Synthetic readiness peak",
    elevationM: 1000, country: null, region: null,
    latitude: qa.summitPoint ? 57 : null, longitude: qa.summitPoint ? -5 : null, classificationCodes: [],
  }]),
}));
import { db } from "@workspace/db";
import router from "../routes/mountain-legacy";
import {
  LEGACY_OWNER_BYTES, LEGACY_OWNER_PHOTOS, legacyMediaRoot, legacyMediaLocation,
  listOwnedLegacyMedia, reserveLegacyPhoto, legacyPhotoFile,
} from "../services/mountainLegacyMedia";
import { objectStorageClient } from "../lib/objectStorage";
import { runAccountDeletion } from "../services/accountDeletion";

const owner = `legacy-readiness-${randomUUID()}`;
const other = `legacy-readiness-${randomUUID()}`;
const quotaOwner = `legacy-readiness-${randomUUID()}`;
const rankingOwner = `legacy-readiness-${randomUUID()}`;
for (const id of [owner, other, quotaOwner, rankingOwner]) qa.owners.add(id);
const photoId = randomUUID();
let server: Server | undefined, origin = "", image: Buffer;
let clusterDir = "", clusterStarted = false;
const baselineSql = readFileSync(new URL("../../../../docs/mountain-legacy/schema-additions.sql", import.meta.url), "utf8");
const deltaSql = readFileSync(new URL("../../../../docs/mountain-legacy/completion-schema-additions.sql", import.meta.url), "utf8");
function command(name: string, args: string[]) {
  try { execFileSync(name, args, { timeout: 30_000, stdio: "pipe" }); }
  catch { throw new Error(`Private QA database ${name} failed; no existing database was used`); }
}
const picturePath = (who: string, id: string) => `${legacyMediaRoot(who)}${id}.webp`;
const objectAt = (path: string, who: string) => {
  const { bucket, object } = legacyMediaLocation(path, who);
  return objectStorageClient.bucket(bucket).file(object);
};
// SDK errors can carry authenticated request internals. Never give those to a
// test reporter, including through Error.cause; emit only a bounded status.
async function secureOperation<T>(operation: () => Promise<T>): Promise<T> {
  try { return await operation(); }
  catch (error) {
    const code = (error as { code?: unknown })?.code;
    throw new Error(`Private integration operation failed (${typeof code === "number" ? code : "unavailable"}); sensitive details suppressed`);
  }
}
async function request(path: string, who = owner, method = "GET", body?: unknown) {
  return fetch(`${origin}/mountain-legacy${path}`, {
    method,
    headers: { "Content-Type": "application/json", ...(who ? { "x-synthetic-owner": who } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}
async function upload(who: string, id: string) {
  expect((await request("/photos/upload", who, "POST",
    { photoId: id, sizeBytes: image.length, contentType: "image/jpeg" })).status).toBe(200);
  const response = await fetch(`${origin}/mountain-legacy/photos/${id}/content`, {
    method: "PUT",
    headers: { "Content-Type": "application/octet-stream", "x-synthetic-owner": who },
    body: new Uint8Array(image),
  });
  expect(response.status).toBe(200);
}
const outing = (notes: string, revision = 1, photos = [`legacy-photo:${photoId}`]) => ({
  id: "readiness-outing", revision,
  peaks: [{ id: "11111111-1111-4111-8111-111111111111", name: "Synthetic readiness peak",
    elevationM: null, country: null, region: null, latitude: null, longitude: null, classificationCodes: [] }],
  date: { precision: "unknown" }, gain: { source: "unknown" },
  distanceKm: null, route: "", notes, photos,
  createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z",
  deleted: false, mergedInto: null, linkedGpsId: null, mergedOriginals: [],
});

beforeAll(async () => {
  if (process.env.LEGACY_QA_DEVELOPMENT_ONLY !== "1" ||
      process.env.NODE_ENV === "production" || process.env.REPLIT_DEPLOYMENT === "1")
    throw new Error("Explicit development-only integration authorization required");
  clusterDir = mkdtempSync(new URL("../../../../generated-artifacts/mountain-legacy/readiness-pg-", import.meta.url).pathname);
  command("initdb", ["-D", join(clusterDir, "data"), "-U", "synthetic", "-A", "trust", "--no-locale"]);
  command("pg_ctl", ["-D", join(clusterDir, "data"), "-l", join(clusterDir, "postgres.log"),
    "-o", `-k ${clusterDir} -c listen_addresses='' -c max_connections=20`, "-w", "start"]);
  clusterStarted = true;
  const require = createRequire(new URL("../../../../lib/db/package.json", import.meta.url));
  const { Pool } = require("pg");
  const options = { host: clusterDir, database: "postgres", user: "synthetic" };
  qa.pool = new Pool({ ...options, max: 8 }); qa.locks = new Pool({ ...options, max: 2 });
  qa.database = drizzle(qa.pool);
  // Minimal pre-existing parents only; the four actual Legacy table definitions
  // and indexes come verbatim from the reviewed SQL, not a hand-written clone.
  await qa.pool.query(`
    CREATE TABLE canonical_activities(id uuid PRIMARY KEY,owner_user_id text,source_id text,source_type text,
      source_snapshot jsonb,primary_context text,activity_kind text,occurred_at timestamptz,
      recorded_ascent_m double precision,distance_km double precision,evidence_state text,lifecycle text);
    CREATE TABLE recorded_hike_backups(owner_user_id text,hike_id text,revision text,snapshot jsonb,
      deleted_at timestamptz,PRIMARY KEY(owner_user_id,hike_id));
    CREATE TABLE tracked_hill_sessions(id serial PRIMARY KEY,user_id text,activity_id text,canonical_activity_id uuid,
      hill_id text,completion_type text,completed_at timestamptz,created_at timestamptz,
      recorded_elevation_gain_m double precision,estimated_total_gain_m double precision,recorded_distance_km double precision);
    CREATE TABLE community_posts(owner_user_id text,photo_path text);
     CREATE TABLE activity_follows(follower text,followed text);
    CREATE TABLE activity_preferences(owner text,cover_path text);
    CREATE TABLE privacy_deletion_jobs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),owner_user_id text UNIQUE,
      state jsonb,updated_at timestamptz DEFAULT now());
  `);
  await qa.pool.query(baselineSql);
  await qa.pool.query(`INSERT INTO mountain_legacy_preferences(owner_user_id,opt_in,display_name)
    VALUES('legacy-readiness-preserved',true,'Synthetic preserved choice')`);
  await qa.pool.query(deltaSql);
  await qa.pool.query(deltaSql); // Completion delta is explicitly repeatable.
  image = await sharp({ create: { width: 48, height: 32, channels: 3, background: "#88aabb" } })
    .withExif({ IFD0: { Artist: "Synthetic readiness fixture" } }).jpeg().toBuffer();
  const app = express(); app.use(express.json()); app.use(router);
  server = createServer(app);
  await new Promise<void>(resolve => server!.listen(0, "127.0.0.1", resolve));
  origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(async () => {
  const cleanupErrors: string[] = [];
  if (origin) for (const who of qa.owners) {
    try {
      for (const path of await listOwnedLegacyMedia(who))
        await objectAt(path, who).delete({ ignoreNotFound: true });
      for (const table of ["mountain_legacy_outings", "mountain_legacy_photos",
        "mountain_legacy_verifications", "mountain_legacy_preferences", "privacy_deletion_jobs"]) {
        await db.execute(sql`DELETE FROM ${sql.identifier(table)} WHERE owner_user_id=${who}`);
      }
    } catch { cleanupErrors.push("Synthetic owner cleanup incomplete; retained metadata needs retry"); }
  }
  if (server) await new Promise<void>(resolve => server!.close(() => resolve()));
  await qa.pool?.end(); await qa.locks?.end();
  if (clusterStarted) {
    command("pg_ctl", ["-D", join(clusterDir, "data"), "-m", "fast", "-w", "stop"]);
    clusterStarted = false;
  }
  if (clusterDir) rmSync(clusterDir, { recursive: true, force: true });
  if (cleanupErrors.length) throw new Error(cleanupErrors.join("; "));
});

describe.sequential("real private App Storage: synthetic owner-isolated development HTTP", () => {
  it("applies the reviewed additive SQL twice without changing saved choices or inventing eligibility", async () => {
    for (const script of [baselineSql, deltaSql]) {
      const statements = script.replace(/--[^\n]*/g, "").split(";").map(s => s.trim()).filter(Boolean);
      expect(statements.every(s => /^(BEGIN|COMMIT|CREATE (TABLE|INDEX)|ALTER TABLE .* ADD COLUMN)/s.test(s))).toBe(true);
    }
    const preserved = await qa.pool.query(`SELECT opt_in,local_opt_in,coarse_region,eligible_after,display_name
      FROM mountain_legacy_preferences WHERE owner_user_id='legacy-readiness-preserved'`);
    expect(preserved.rows).toEqual([{ opt_in: true, local_opt_in: false, coarse_region: null,
      eligible_after: null, display_name: "Synthetic preserved choice" }]);
    const count = await qa.pool.query("SELECT count(*)::int AS count FROM mountain_legacy_verifications");
    expect(count.rows[0].count).toBe(0);
  });
  it("rejects missing/unregistered subjects and invalid reservations before transport", async () => {
    expect((await request("/photos", "")).status).toBe(401);
    expect((await request("/photos", "not-an-enrolled-fixture")).status).toBe(401);
    expect((await request("/photos/upload", owner, "POST",
      { photoId, sizeBytes: 5_242_881, contentType: "image/jpeg" })).status).toBe(400);
  });
  it("writes actual bounded staging bytes and survives a lost client response", async () => {
    await upload(owner, photoId);
    expect((await secureOperation(() => objectAt(`${picturePath(owner, photoId)}.upload`, owner).exists()))[0]).toBe(true);
    // New request/connection repeats reservation after a pretend process exit.
    expect((await request("/photos/upload", owner, "POST",
      { photoId, sizeBytes: image.length, contentType: "image/jpeg" })).status).toBe(200);
    expect((await request(`/photos/${photoId}/complete`, other, "POST")).status).toBe(404);
    expect((await request(`/photos/${photoId}/complete`, owner, "POST")).status).toBe(200);
    expect((await request(`/photos/${photoId}/complete`, owner, "POST")).status).toBe(200);
    expect((await secureOperation(() => objectAt(`${picturePath(owner, photoId)}.upload`, owner).exists()))[0]).toBe(false);
  });
  it("reads actual sanitized WebP privately, never through another owner or anonymous GCS", async () => {
    const response = await request(`/photos/${photoId}`);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    const metadata = await sharp(Buffer.from(await response.arrayBuffer())).metadata();
    expect(metadata.format).toBe("webp"); expect(metadata.exif).toBeUndefined();
    expect((await request(`/photos/${photoId}`, other)).status).toBe(404);
    const file = await secureOperation(() => legacyPhotoFile(owner, photoId));
    const anonymous = await secureOperation(() => fetch(`https://storage.googleapis.com/${encodeURIComponent(file.bucket.name)}/${file.name.split("/").map(encodeURIComponent).join("/")}`));
    expect([403, 404]).toContain(anonymous.status);
    await anonymous.body?.cancel();
  });
  it("rejects cross-owner attachment and preserves two-client concurrent edits", async () => {
    expect((await request("", other, "PUT", { outings: [outing("cross-owner")] })).status).toBe(409);
    expect((await request("", owner, "PUT", { outings: [outing("client A")] })).status).toBe(200);
    expect((await request("", owner, "PUT",
      { outings: [outing("client B pending", 1)] })).status).toBe(409);
    const snapshot = await (await request("")).json() as any;
    expect(snapshot.outings.find((o: any) => o.id === "readiness-outing").notes).toBe("client A");
    expect((await request(`/photos/${photoId}`, owner, "DELETE")).status).toBe(409);
    expect((await request("", owner, "PUT",
      { outings: [outing("rebased B", 2)] })).status).toBe(200);
  });
  it("enforces count and byte quotas with real owner-locked SQL; other owners remain independent", async () => {
    await db.execute(sql`INSERT INTO mountain_legacy_photos(owner_user_id,photo_id,object_path,size_bytes,content_type)
      SELECT ${quotaOwner},'count-'||i::text,'synthetic-unused-reservation',1,'image/jpeg'
      FROM generate_series(1,${LEGACY_OWNER_PHOTOS}) i`);
    await expect(reserveLegacyPhoto(quotaOwner,
      { photoId: randomUUID(), sizeBytes: image.length, contentType: "image/jpeg" })).rejects.toMatchObject({ status: 413 });
    await db.execute(sql`DELETE FROM mountain_legacy_photos WHERE owner_user_id=${quotaOwner}`);
    await db.execute(sql`INSERT INTO mountain_legacy_photos(owner_user_id,photo_id,object_path,size_bytes,content_type)
      VALUES(${quotaOwner},'bytes','synthetic-unused-reservation',${LEGACY_OWNER_BYTES},'image/jpeg')`);
    await expect(reserveLegacyPhoto(quotaOwner,
      { photoId: randomUUID(), sizeBytes: image.length, contentType: "image/jpeg" })).rejects.toMatchObject({ status: 413 });
    const id = randomUUID();
    await upload(other, id);
    expect((await request(`/photos/${id}/complete`, other, "POST")).status).toBe(200);
  });
  it("deletes unreferenced storage bytes idempotently without touching the other owner's photo", async () => {
    expect((await request("", owner, "PUT",
      { outings: [outing("removed photo", 3, [])] })).status).toBe(200);
    expect((await request(`/photos/${photoId}`, owner, "DELETE")).status).toBe(200);
    expect((await request(`/photos/${photoId}`, owner, "DELETE")).status).toBe(200);
    expect((await secureOperation(() => objectAt(picturePath(owner, photoId), owner).exists()))[0]).toBe(false);
    expect((await secureOperation(() => listOwnedLegacyMedia(other))).length).toBe(1);
  });
  it("ranks only prospective software-qualified synthetic GPS once in real SQL, with revocable coarse sharing", async () => {
    // Entirely synthetic prior consent and recorder data in the disposable
    // cluster. Never changes a real account's consent/date or backfills a claim.
    const start = Date.now() - 1_200_000;
    const fixes = Array.from({ length: 61 }, (_, i) => ({
      lat: 57 + Math.max(0, i - 10) * .0001, lon: -5, alt: 1000,
      ts: start + i * 15000, acc: 5, altAcc: 5, acceptedForTrace: true, source: "foreground",
    }));
    const snapshot = { rawGPSFixes: fixes,
      recordingEvents: [{ type: "start", ts: start }, { type: "finish", ts: fixes.at(-1)!.ts }],
      elevationGain: 99999, distance: 99999 };
    await qa.pool.query(`INSERT INTO mountain_legacy_preferences(owner_user_id,opt_in,display_name,eligible_after)
      VALUES($1,true,'Synthetic ranking fixture',$2)`, [rankingOwner, new Date(start - 60000)]);
    const add = async (id: string, value: unknown) => qa.pool.query(
      `INSERT INTO recorded_hike_backups(owner_user_id,hike_id,revision,snapshot)
       VALUES($1,$2,'fixture-v1',$3::jsonb)`, [rankingOwner, id, JSON.stringify(value)]);
    const verify = async (id: string, who = rankingOwner) =>
      (await request(`/verify/${id}`, who, "POST")).json() as Promise<any>;
    qa.summitPoint = true;
    try {
      await add("a-gps", snapshot);
      expect(await verify("a-gps", other)).toMatchObject({ status: "ineligible" });
      const proof = await verify("a-gps");
      expect(proof).toMatchObject({ status: "eligible", ascentM: 0, sensorAttested: false });
      expect(proof.summitIds).toHaveLength(1);
      expect(proof.distanceKm).toBeGreaterThan(.25);
      expect(proof.distanceKm).toBeLessThan(1);
      await verify("a-gps"); // stable-source retry is an UPSERT, not extra credit
      const board = await (await request("/leaderboard?period=all&metric=summits", rankingOwner)).json() as any;
      expect(board.status).toBe("ready");
      expect(board.rows).toHaveLength(1);
      expect(board.rows[0].value).toBe(1);
      expect(board.myRank).toBe(1);
      await add("b-duplicate", snapshot);
      expect(await verify("b-duplicate")).toMatchObject({ status: "eligible" });
      const duplicate = await (await request("/leaderboard?period=all&metric=summits", rankingOwner)).json() as any;
      // Existing conservative anti-replay policy quarantines every copy of an
      // identical fingerprint; it does not arbitrarily award the first one.
      expect(duplicate).toMatchObject({ status: "ready", rows: [] });
      for (const [id, extra] of [["manual", { manualEntryId: "synthetic" }],
        ["virtual", { primaryContext: "virtual", activityKind: "virtual" }]] as const) {
        await add(id, { ...snapshot, ...extra });
        expect(await verify(id)).toMatchObject({ status: "ineligible" });
      }
      const older = { ...snapshot, rawGPSFixes: fixes.map(p => ({ ...p, ts: p.ts - 7_200_000 })),
        recordingEvents: snapshot.recordingEvents.map(e => ({ ...e, ts: e.ts - 7_200_000 })) };
      await add("before-consent", older);
      expect((await verify("before-consent")).reasons).toContain("before_competition_consent_no_backfill");
      const local = await (await request("/leaderboard?scope=local", rankingOwner)).json() as any;
      expect(local).toMatchObject({ status: "unavailable", rows: [], coarseRegion: null });
      expect((await request("/leaderboard", rankingOwner, "PUT", {
        optIn: true, displayName: "Synthetic ranking fixture", localOptIn: true, coarseRegion: "GB-SCT",
      })).status).toBe(200);
      const changed = await (await request("/leaderboard?period=all&scope=local", rankingOwner)).json() as any;
      expect(changed).toMatchObject({ rows: [], coarseRegion: "GB-SCT", localOptIn: true });
      expect(new Date(changed.eligibleAfter).getTime()).toBeGreaterThan(start);
      expect((await request("/leaderboard", rankingOwner, "PUT", {
        optIn: false, displayName: "Synthetic ranking fixture",
      })).status).toBe(200);
      expect(await verify("a-gps")).toMatchObject({ status: "ineligible" });
      const withdrawn = await (await request("/leaderboard?period=all", rankingOwner)).json() as any;
      expect(withdrawn.rows).toEqual([]);
    } finally { qa.summitPoint = false; }
  });
  it("account erasure inventories actual orphan/staging objects and preserves another owner's inventory", async () => {
    const orphan = `${legacyMediaRoot(owner)}orphan-fixture.webp`;
    await secureOperation(() => objectAt(orphan, owner).save(Buffer.from("synthetic orphan"), { resumable: false }));
    await upload(owner, randomUUID());
    const before = await secureOperation(() => listOwnedLegacyMedia(other));
    const result = await secureOperation(() => runAccountDeletion(owner));
    expect(result.accountDeleted).toBe(true);
    // Live account/media erasure is not a claim that every external provider's
    // retained records are erased. Those reviews deliberately remain pending.
    expect(result.deleted).toBe(false);
    expect(result.pendingProviders).toContain("firebase");
    expect(await secureOperation(() => listOwnedLegacyMedia(owner))).toEqual([]);
    for (const table of ["mountain_legacy_outings", "mountain_legacy_photos"]) {
      const count = await db.execute(sql`SELECT count(*)::int AS count FROM ${sql.identifier(table)} WHERE owner_user_id=${owner}`);
      expect(count.rows[0]?.count).toBe(0);
    }
    expect(await secureOperation(() => listOwnedLegacyMedia(other))).toEqual(before);
    expect(qa.identityDeletes).toHaveBeenCalledExactlyOnceWith(owner);
    expect(qa.receiptDeletes).toHaveBeenCalledExactlyOnceWith(owner);
    expect((await secureOperation(() => runAccountDeletion(owner))).accountDeleted).toBe(true);
    expect(qa.identityDeletes).toHaveBeenCalledTimes(1);
  });
});
