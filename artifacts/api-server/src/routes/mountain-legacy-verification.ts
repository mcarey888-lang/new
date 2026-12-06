import { Router } from "express";
import { getAuth } from "@clerk/express";
import { sql } from "drizzle-orm";
import { db, executeEngineReadOnlyQuery } from "@workspace/db";
import { legacyPeakSchema } from "@workspace/mountain-legacy";
import { verifyLegacyGps, verifiedLegacySummitVisits } from "../services/mountainLegacyVerification";
const router=Router();
router.post("/mountain-legacy/verify/:hikeId",async(req,res)=>{
  const owner=getAuth(req).userId!, hikeId=String(req.params.hikeId);
  if(!hikeId || hikeId.length>256) return res.status(400).json({error:"Invalid recording."});
  try {
    const initial=await db.execute(sql`SELECT b.snapshot,b.revision,p.eligible_after AS after,p.opt_in
      FROM recorded_hike_backups b JOIN mountain_legacy_preferences p ON p.owner_user_id=b.owner_user_id
      WHERE b.owner_user_id=${owner} AND b.hike_id=${hikeId} AND b.deleted_at IS NULL`);
    const row=initial.rows[0] as any;
    if(!row || !row.opt_in || !row.after)
      return res.json({status:"ineligible",reasons:["join_prospective_competition_first"],sensorAttested:false});
    const decision=verifyLegacyGps(row.snapshot,new Date(row.after));
    if(decision.status==="eligible") {
      const raw=row.snapshot.rawGPSFixes as Array<{lat:number;lon:number}>;
      const lat=raw.map(p=>p.lat),lon=raw.map(p=>p.lon);
      const candidates=await executeEngineReadOnlyQuery(
        `SELECT id::text,name,elevation_m AS "elevationM",country,region,ST_Y(geom) AS latitude,ST_X(geom) AS longitude
         FROM public.mountains WHERE status='verified'
         AND ST_Y(geom) BETWEEN $1 AND $2 AND ST_X(geom) BETWEEN $3 AND $4 LIMIT 2001`,
        [Math.min(...lat)-0.1,Math.max(...lat)+0.1,Math.min(...lon)-0.1,Math.max(...lon)+0.1]);
      if(candidates.length>2000) decision.reasons.push("summit_catalogue_window_exceeds_capacity_no_partial_credit");
      else decision.summitIds=verifiedLegacySummitVisits(row.snapshot,candidates.map(p=>legacyPeakSchema.parse(p)));
      if(decision.summitIds.length>100) {
        decision.summitIds=[];decision.reasons.push("too_many_summit_visits_requires_review_no_partial_credit");
      }
    }
    const saved=await db.transaction(async tx=>{
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`legacy:${owner}`},0))`);
      const current=await tx.execute(sql`SELECT b.revision,p.opt_in,p.eligible_after AS after
        FROM recorded_hike_backups b JOIN mountain_legacy_preferences p ON p.owner_user_id=b.owner_user_id
        WHERE b.owner_user_id=${owner} AND b.hike_id=${hikeId} AND b.deleted_at IS NULL`);
      const r=current.rows[0] as any;
      if(!r?.opt_in || r.revision!==row.revision || !r.after || new Date(r.after).getTime()!==new Date(row.after).getTime()) return false;
      const {trackHash,...privateSummary}=decision;
      await tx.execute(sql`INSERT INTO mountain_legacy_verifications(owner_user_id,hike_id,source_revision,track_hash,result)
        VALUES(${owner},${hikeId},${row.revision},${trackHash},${JSON.stringify(privateSummary)}::jsonb)
        ON CONFLICT(owner_user_id,hike_id) DO UPDATE SET source_revision=EXCLUDED.source_revision,
        track_hash=EXCLUDED.track_hash,result=EXCLUDED.result,evaluated_at=now()`);
      return true;
    });
    const {trackHash: _hash,...receipt}=decision;
    return res.json(saved ? receipt : {status:"ineligible",reasons:["recording_or_consent_changed_retry"],sensorAttested:false});
  } catch {
    return res.status(503).json({error:"Verification unavailable. No unverified competition credit was granted."});
  }
});
export default router;
