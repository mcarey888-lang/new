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
async function request(path = "", owner = testOwner, body?: unknown, method = body ? "PUT" : "GET"): Promise<Omit<Response,"json"> & {json():Promise<any>}> {
  return fetch(`${base}/mountain-legacy${path}`, {
    method,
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

describe("completed owner history and prospective ranking orchestration",()=>{
  const owner=`${testOwner}-completion`,other=`${owner}-other`,third=`${owner}-third`;
  const finished=new Date(Date.now()-60000),started=new Date(finished.getTime()-900000);
  const recording=()=>({
    id:"real-recording",name:"Synthetic recording",date:finished.toISOString(),elevationGain:99999,distance:99999,
    activityId:"stable-recording-id",
    rawGPSFixes:Array.from({length:61},(_,i)=>({lat:57+Math.max(0,i-5)*.0001,lon:-5,alt:1000,
      ts:started.getTime()+i*15000,acc:5,altAcc:5,acceptedForTrace:true,source:"foreground"})),
    recordingEvents:[{type:"start",ts:started.getTime()},{type:"finish",ts:finished.getTime()}],
  });
  beforeAll(async()=>{
    for(const person of [owner,other,third]) await db.execute(sql`
      INSERT INTO mountain_legacy_preferences(owner_user_id,opt_in,display_name,eligible_after,local_opt_in,coarse_region)
      VALUES(${person},true,'Synthetic walker',${new Date(started.getTime()-60000)},true,'GB-WLS')`);
    await db.execute(sql`INSERT INTO recorded_hike_backups(owner_user_id,hike_id,snapshot,revision)
      VALUES(${owner},'real-recording',${JSON.stringify(recording())}::jsonb,'first')`);
  });
  afterAll(async()=>{
    await db.execute(sql`DELETE FROM activity_follows WHERE follower IN (${owner},${other},${third}) OR followed IN (${owner},${other},${third})`);
    await db.execute(sql`DELETE FROM mountain_legacy_verifications WHERE owner_user_id IN (${owner},${other},${third})`);
    await db.execute(sql`DELETE FROM mountain_legacy_preferences WHERE owner_user_id IN (${owner},${other},${third})`);
    await db.execute(sql`DELETE FROM recorded_hike_backups WHERE owner_user_id IN (${owner},${other},${third})`);
    await db.execute(sql`DELETE FROM tracked_hill_sessions WHERE activity_id=${`${owner}-historic`}`);
    await db.execute(sql`DELETE FROM tracked_hill_sessions WHERE activity_id=${`${owner}-canonical`}`);
    await db.execute(sql`DELETE FROM canonical_activities WHERE owner_user_id=${owner}`);
  });
  it("does not expose or verify another owner's recording",async()=>{
    expect(await(await request("/verify/real-recording",other,undefined,"POST")).json()).toMatchObject({status:"ineligible"});
    expect((await(await request("",other)).json()).gps).toEqual([]);
  });
  it("requires explicit eligibility, computes metrics and canonical dwell independently of claims",async()=>{
    const response=await request("/verify/real-recording",owner,undefined,"POST");
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({status:"eligible",ascentM:0,summitIds:["11111111-1111-4111-8111-111111111111"],sensorAttested:false});
  });
  it("does not duplicate credit when verification is retried",async()=>{
    await request("/verify/real-recording",owner,undefined,"POST");
    const result=await(await request("/leaderboard?period=all&metric=days",owner)).json();
    expect(result.status).toBe("ready");expect(result.myRank).toBe(1);
  });
  it("projects verified summit evidence without rewriting original GPS gain",async()=>{
    const history=await(await request("",owner)).json();
    expect(history.gps.find((g:any)=>g.sourceId==="real-recording")).toMatchObject({
      summitsValidated:true,validated:false,ascentM:99999,
      peaks:[expect.objectContaining({id:"11111111-1111-4111-8111-111111111111"})],
    });
  });
  it("supports verified summit counts, not manual peaks",async()=>{
    const result=await(await request("/leaderboard?period=all&metric=summits",owner)).json();
    expect(result.myRank).toBe(1);
  });
  it("keeps Following distinct from Mutual",async()=>{
    await db.execute(sql`INSERT INTO activity_follows(follower,followed) VALUES(${other},${owner})`);
    const following=await(await request("/leaderboard?period=all&metric=days&scope=following",other)).json();
    expect(following.rows).toHaveLength(1);
    expect((await(await request("/leaderboard?period=all&metric=days&scope=mutual",other)).json()).rows).toHaveLength(0);
    await db.execute(sql`INSERT INTO activity_follows(follower,followed) VALUES(${owner},${other})`);
    expect((await(await request("/leaderboard?period=all&metric=days&scope=mutual",other)).json()).rows).toHaveLength(1);
  });
  it("requires independent coarse local consent and never derives a location",async()=>{
    await db.execute(sql`UPDATE mountain_legacy_preferences SET local_opt_in=false,coarse_region=NULL WHERE owner_user_id=${third}`);
    expect(await(await request("/leaderboard?period=all&scope=local",third)).json()).toMatchObject({status:"unavailable",coarseRegion:null});
    await db.execute(sql`UPDATE mountain_legacy_preferences SET coarse_region='GB-ENG' WHERE owner_user_id=${other}`);
    expect((await(await request("/leaderboard?period=all&metric=days&scope=local",other)).json()).rows).toHaveLength(0);
  });
  it("invalidates old verification as soon as the saved source revision changes",async()=>{
    await db.execute(sql`UPDATE recorded_hike_backups SET revision='edited' WHERE owner_user_id=${owner} AND hike_id='real-recording'`);
    expect((await(await request("/leaderboard?period=all&metric=days",owner)).json()).myRank).toBeNull();
    await request("/verify/real-recording",owner,undefined,"POST");
  });
  it("quarantines the same raw trace replayed under another recording/account",async()=>{
    await db.execute(sql`INSERT INTO recorded_hike_backups(owner_user_id,hike_id,snapshot,revision)
      VALUES(${other},'copy',${JSON.stringify(recording())}::jsonb,'copy')`);
    await request("/verify/copy",other,undefined,"POST");
    expect((await(await request("/leaderboard?period=all&metric=days",owner)).json()).rows).toHaveLength(0);
    await db.execute(sql`UPDATE recorded_hike_backups SET deleted_at=now() WHERE owner_user_id=${other} AND hike_id='copy'`);
    expect((await(await request("/leaderboard?period=all&metric=days",owner)).json()).myRank).toBe(1);
  });
  it("withdrawal removes ranking immediately, rejoin cannot backfill the old outing",async()=>{
    expect((await request("/leaderboard",owner,{optIn:false,displayName:"Synthetic walker"})).status).toBe(200);
    expect((await(await request("/leaderboard?period=all&metric=days",other)).json()).rows).toHaveLength(0);
    await request("/leaderboard",owner,{optIn:true,displayName:"Synthetic walker"});
    expect(await(await request("/verify/real-recording",owner,undefined,"POST")).json()).toMatchObject({
      status:"ineligible",reasons:["before_competition_consent_no_backfill"],
    });
  });
  it("includes only explicitly owned historical sessions and preserves uncertain context",async()=>{
    await db.execute(sql`INSERT INTO tracked_hill_sessions(user_id,activity_id,completion_type,estimated_total_gain_m)
      VALUES(${owner},${`${owner}-historic`},'estimated_manual',500),
        (NULL,${`${owner}-unowned`},'estimated_manual',900)`);
    try {
      const result=await(await request("",owner)).json();
      const historical=result.gps.filter((g:any)=>g.id.startsWith("hill:"));
      expect(historical).toHaveLength(1);
      expect(historical[0]).toMatchObject({context:"unclassified",gainSource:"estimate",ascentM:500,datePrecision:"unknown"});
    } finally {await db.execute(sql`DELETE FROM tracked_hill_sessions WHERE user_id IS NULL AND activity_id=${`${owner}-unowned`}`);}
  });
  it("deduplicates actual canonical/backup/training SQL projections by owned lineage, preserving indoor estimates",async()=>{
    const inserted=await db.execute(sql`INSERT INTO canonical_activities(owner_user_id,source_type,source_id,source_payload_hash,
      primary_context,activity_kind,occurred_at,recorded_ascent_m,evidence_state)
      VALUES(${owner},'training_manual',${`${owner}-canonical`},'synthetic-hash','training','indoor_stairs',${finished},100,'unverified_manual')
      RETURNING id`);
    await db.execute(sql`INSERT INTO tracked_hill_sessions(user_id,activity_id,canonical_activity_id,completion_type,estimated_total_gain_m)
      VALUES(${owner},${`${owner}-canonical`},${inserted.rows[0]!.id},'estimated_manual',500)`);
    const backup={date:finished.toISOString(),manualEntryId:`${owner}-canonical`,elevationGain:900,activityKind:"indoor_stairs"};
    await db.execute(sql`INSERT INTO recorded_hike_backups(owner_user_id,hike_id,snapshot,revision)
      VALUES(${owner},'manual-backup',${JSON.stringify(backup)}::jsonb,'synthetic')`);
    const history=await(await request("",owner)).json();
    expect(history.gps.filter((a:any)=>a.context==="indoor")).toEqual([
      expect.objectContaining({id:inserted.rows[0]!.id,ascentM:100,gainSource:"estimate",context:"indoor"}),
    ]);
    expect(history.gps.some((a:any)=>a.id==="recorded:manual-backup")).toBe(false);
  });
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
      aliases:["recorded:legacy-gps","legacy-gps"],gainSource:"gps",context:"outdoor",
    },{
      id:"recorded:legacy-null",sourceId:"legacy-null",date:"2025-01-01",peaks:[],validated:false,
      ascentM:999,distanceKm:null,aliases:["recorded:legacy-null","legacy-null"],gainSource:"unknown",context:"unclassified",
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
