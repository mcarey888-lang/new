/** Real Express orchestration and development PostgreSQL, synthetic owners and
 * catalogue only. No external auth/provider calls or customer rows. */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createServer, type Server } from "node:http";
import express from "express";
import { sql } from "drizzle-orm";
vi.mock("@clerk/express", () => ({
  getAuth: (req: { headers: Record<string, string> }) => ({ userId: req.headers["x-synthetic-owner"] || null }),
  requireAuth: () => (_req: unknown, _res: unknown, next: () => void) => next(),
}));
vi.mock("@workspace/db", async importOriginal => {
  const original = await importOriginal<typeof import("@workspace/db")>();
  return { ...original, executeEngineReadOnlyQuery: vi.fn(async () => [{
    id: "11111111-1111-4111-8111-111111111111", name: "Synthetic canonical peak",
    elevationM: 1000, country: "Scotland", region: "Synthetic range", latitude: 57, longitude: -5, classificationCodes: ["M"],
  }]) };
});
import { db } from "@workspace/db";
import router from "../routes/mountain-legacy";

const testOwner = `legacy-test-${Date.now()}-${Math.random().toString(36).slice(2)}`;
let server: Server;
let base = "";
const outing = (id: string, extra = {}) => ({
  id, revision: 1, peaks: [{
    id: "11111111-1111-4111-8111-111111111111", name: "Untrusted submitted title", elevationM: 9999,
    country: null, region: null, latitude: null, longitude: null, classificationCodes: [],
  }],
  date: { precision: "unknown" }, gain: { source: "manual", metres: 800 }, distanceKm: null,
  notes: "Synthetic private memory", photos: [], route: "",
  createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z",
  deleted: false, mergedInto: null, linkedGpsId: null, mergedOriginals: [], ...extra,
});
async function request(path = "", owner = testOwner, body?: unknown) {
  return fetch(`${base}/mountain-legacy${path}`, {
    method: body ? "PUT" : "GET",
    headers: { ...(owner ? { "x-synthetic-owner": owner } : {}), "Content-Type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
}
async function responseData(response: Response): Promise<any> { return response.json(); }
beforeAll(async () => {
  const app = express(); app.use(express.json({ limit: "2mb" })); app.use(router);
  server = createServer(app);
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  base = `http://127.0.0.1:${typeof address === "object" && address ? address.port : 0}`;
});
afterAll(async () => {
  await db.execute(sql`DELETE FROM mountain_legacy_outings WHERE owner_user_id IN (${testOwner},${`${testOwner}-other`})`);
  await db.execute(sql`DELETE FROM mountain_legacy_preferences WHERE owner_user_id IN (${testOwner},${`${testOwner}-other`})`);
  await db.execute(sql`DELETE FROM recorded_hike_backups WHERE owner_user_id=${testOwner}`);
  await new Promise<void>(resolve => server.close(() => resolve()));
});
describe("Mountain Legacy authenticated development routes", () => {
  it("denies anonymous history, writes, catalogue and preferences even in development", async () => {
    for (const [path, body] of [
      ["", undefined], ["", { outings: [outing("anonymous")] }], ["/catalogue", undefined],
      ["/leaderboard", { optIn: true, displayName: "Anonymous" }],
    ] as const) expect((await request(path, "", body)).status).toBe(401);
  });
  it("projects owned released-recorder backups without traces and tolerates null track fields", async () => {
    for (const [id, snapshot] of [
      ["legacy-gps", { date: "2025-01-01", elevationGain: 333, distance: 5, trackPoints: [{ lat: 1 }, { lat: 2 }] }],
      ["legacy-null", { date: "2025-01-01", elevationGain: 999, trackPoints: null, rawGPSFixes: null }],
    ] as const) await db.execute(sql`INSERT INTO recorded_hike_backups(owner_user_id,hike_id,snapshot,revision)
       VALUES(${testOwner},${id},${JSON.stringify(snapshot)}::jsonb,'synthetic')`);
    const response = await request();
    expect(response.status).toBe(200);
    const data = await responseData(response);
    expect(data.gps).toEqual([{
      id: "recorded:legacy-gps", sourceId: "legacy-gps", date: "2025-01-01",
      peaks: [], validated: false, ascentM: 333, distanceKm: 5,
    }]);
    expect(JSON.stringify(data.gps)).not.toContain("trackPoints");
    expect((await responseData(await request("", `${testOwner}-other`))).gps).toEqual([]);
  });
  it("does not attach a recording owned by another account", async () => {
    expect((await request("", `${testOwner}-other`, {
      outings: [outing("foreign-link", { linkedGpsId: "recorded:legacy-gps" })],
    })).status).toBe(409);
    expect((await request("", testOwner, {
      outings: [outing("own-link", { linkedGpsId: "recorded:legacy-gps" })],
    })).status).toBe(200);
    await db.execute(sql`DELETE FROM mountain_legacy_outings WHERE owner_user_id=${testOwner} AND outing_id='own-link'`);
  });
  it("bulk saves canonical facts and returns no-store personal history", async () => {
    expect((await request("", testOwner, { outings: [outing("bulk-a"), outing("bulk-b")] })).status).toBe(200);
    const response = await request();
    expect(response.headers.get("cache-control")).toBe("no-store");
    const data = await responseData(response);
    expect(data.outings).toHaveLength(2);
    expect(data.outings[0].peaks[0]).toMatchObject({ name: "Synthetic canonical peak", elevationM: 1000 });
  });
  it("retries are idempotent, and stale payloads do not overwrite", async () => {
    expect((await request("", testOwner, { outings: [outing("bulk-a")] })).status).toBe(200);
    expect((await request("", testOwner, { outings: [outing("bulk-a", { notes: "conflicting retry" })] })).status).toBe(409);
    expect((await responseData(await request())).outings).toHaveLength(2);
  });
  it("cannot read another owner, and identical IDs are independent per owner", async () => {
    const other = `${testOwner}-other`;
    expect((await responseData(await request("", other))).outings).toEqual([]);
    expect((await request("", other, { ownerUserId: testOwner, outings: [outing("bulk-a", { notes: "Other owner" })] })).status).toBe(200);
    expect((await responseData(await request())).outings.find((o: any) => o.id === "bulk-a").notes).toBe("Synthetic private memory");
  });
  it("rolls back whole batch on a conflicting revision", async () => {
    expect((await request("", testOwner, { outings: [outing("should-rollback"), outing("bulk-b", { notes: "conflict" })] })).status).toBe(409);
    expect((await responseData(await request())).outings.some((o: any) => o.id === "should-rollback")).toBe(false);
  });
  it("edits and tombstones without resurrecting history on retry", async () => {
    expect((await request("", testOwner, { outings: [outing("bulk-a", { revision: 2, deleted: true })] })).status).toBe(200);
    expect((await request("", testOwner, { outings: [outing("bulk-a", { revision: 2, deleted: true })] })).status).toBe(200);
    expect((await request("", testOwner, { outings: [outing("bulk-a", { revision: 3, deleted: false })] })).status).toBe(409);
  });
  it("does not promote arbitrary route estimates to actual or qualified credits", async () => {
    expect((await request("", testOwner, { outings: [outing("estimate", {
      gain: { source: "route_estimate", metres: 1000, routeId: "unreviewed", evidence: "Trust me" },
    })] })).status).toBe(400);
  });
  it("rejects invalid dates, batch duplicate IDs and gain", async () => {
    for (const outings of [
      [outing("bad", { date: { precision: "day", value: "2025-02-30" } })],
      [outing("bad"), outing("bad")],
      [outing("bad", { gain: { source: "manual", metres: -1 } })],
    ]) expect((await request("", testOwner, { outings })).status).toBe(400);
  });
  it("keeps ranking opt-in separate and refuses email-shaped display names", async () => {
    expect((await request("/leaderboard", testOwner, { optIn: true, displayName: "private@example.test" })).status).toBe(400);
    expect((await request("/leaderboard", testOwner, { optIn: true, displayName: "Synthetic walker" })).status).toBe(200);
    const enabled = await responseData(await request("/leaderboard?scope=local"));
    expect(enabled).toMatchObject({ optIn: true, status: "unavailable", rows: [] });
    expect((await request("/leaderboard", testOwner, { optIn: false, displayName: "Synthetic walker" })).status).toBe(200);
    expect((await responseData(await request("/leaderboard?metric=summits"))).optIn).toBe(false);
  });
});
