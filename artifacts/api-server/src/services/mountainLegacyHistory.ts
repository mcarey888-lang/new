import { sql } from "drizzle-orm";
import { db,executeEngineReadOnlyQuery } from "@workspace/db";
import { reconcileLegacyActivities,legacyPeakSchema, type GpsLegacyOuting } from "@workspace/mountain-legacy";
import { LEGACY_GPS_RULE } from "./mountainLegacyVerification";
import { reviewedCollectionCodes } from "./mountainLegacyCollections";

const metric = (value: unknown): number | null => value !== null && value !== undefined &&
  Number.isFinite(Number(value)) && Number(value) >= 0 ? Number(value) : null;
export function legacyActivityContext(context: unknown, kind: unknown): GpsLegacyOuting["context"] {
  if (context === "mountain_simulation" || kind === "virtual") return "virtual";
  if (/^(indoor|treadmill|stepper|stair|gym)/.test(String(kind))) return "indoor";
  if (["outdoor_hike", "hike", "gps_hike", "hill_session", "hill_repeats"].includes(String(kind))) return "outdoor";
  return "unclassified";
}
export async function loadOwnedLegacyHistory(owner: string): Promise<GpsLegacyOuting[]> {
  const canonical = await db.execute(sql`
    SELECT id,source_id AS "sourceId",source_type AS "sourceType",source_snapshot AS snapshot,
    primary_context AS context,activity_kind AS kind,occurred_at AS date,
    recorded_ascent_m AS gain,distance_km AS distance,evidence_state AS evidence
    FROM canonical_activities WHERE owner_user_id=${owner}
    AND lifecycle IN ('synced','corrected','completed_local') ORDER BY occurred_at,id LIMIT 10001`);
  const backups = await db.execute(sql`
    SELECT hike_id AS id,jsonb_build_object(
      'date',snapshot->'date','activityId',snapshot->'activityId','manualEntryId',snapshot->'manualEntryId',
      'gain',snapshot->'elevationGain','distance',snapshot->'distance',
      'context',snapshot->'primaryContext','kind',snapshot->'activityKind',
      'gps',CASE WHEN jsonb_typeof(snapshot->'trackPoints')='array' THEN jsonb_array_length(snapshot->'trackPoints') ELSE 0 END>1
       OR CASE WHEN jsonb_typeof(snapshot->'rawGPSFixes')='array' THEN jsonb_array_length(snapshot->'rawGPSFixes') ELSE 0 END>1
    ) AS summary FROM recorded_hike_backups
    WHERE owner_user_id=${owner} AND deleted_at IS NULL ORDER BY hike_id LIMIT 10001`);
  const sessions = await db.execute(sql`
    SELECT id,activity_id AS "activityId",canonical_activity_id AS "canonicalId",
    hill_id AS "hillId",completion_type AS type,completed_at AS completed,created_at AS created,
    recorded_elevation_gain_m AS actual,estimated_total_gain_m AS estimate,recorded_distance_km AS distance
    FROM tracked_hill_sessions WHERE user_id=${owner} ORDER BY id LIMIT 10001`);
  if ([canonical, backups, sessions].some(result => result.rows.length > 10000))
    throw new Error("History needs pagination; no partial lifetime total returned.");
  const activities: GpsLegacyOuting[] = [];
  for (const r of canonical.rows as any[]) {
    const snapshot = r.snapshot ?? {};
    activities.push({
      id: r.id, sourceId: r.sourceId,
      aliases: [snapshot.legacyTrackedHillSessionId ? `hill:${snapshot.legacyTrackedHillSessionId}` : "",
        snapshot.hikeId ?? "", snapshot.manualEntryId ?? "", snapshot.activityId ?? ""].filter(Boolean),
      date: new Date(r.date).toISOString(), peaks: [], context: legacyActivityContext(r.context, r.kind),
      ascentM: metric(r.gain), distanceKm: metric(r.distance), validated: false,
      gainSource: r.sourceType === "training_manual" || snapshot.evidenceClassification === "estimated_manual" ? "estimate" :
        r.evidence === "unverified_manual" ? "manual" : "gps",
    });
  }
  for (const r of backups.rows as any[]) {
    const s = r.summary;
    if (!s.date || !Number.isFinite(Date.parse(s.date))) continue;
    // Unknown provenance is retained separately, never silently labelled GPS.
    const explicitContext=legacyActivityContext(s.context,s.kind);
    activities.push({
      id: `recorded:${r.id}`, sourceId: r.id, aliases: [s.activityId, s.manualEntryId].filter(Boolean),
      date: s.date, peaks: [], ascentM: metric(s.gain), distanceKm: metric(s.distance), validated: false,
      gainSource: s.gps ? "gps" : s.manualEntryId ? "manual" : "unknown",
      context: explicitContext==="virtual" || explicitContext==="indoor" ? explicitContext :
        s.gps || s.manualEntryId ? "outdoor" : explicitContext,
    });
  }
  for (const r of sessions.rows as any[]) activities.push({
    id: `hill:${r.id}`, aliases: [r.activityId, r.canonicalId].filter(Boolean),
    date: new Date(r.completed ?? r.created).toISOString(), datePrecision: r.completed ? "day" : "unknown",
    peaks: [], ascentM: metric(r.type === "tracked_gps" ? r.actual : r.estimate),
    distanceKm: metric(r.distance), validated: false, gainSource: r.type === "tracked_gps" ? "gps" : "estimate",
    // A historic undifferentiated training row is not proof of an outdoor hike.
    context: r.hillId ? "outdoor" : "unclassified",
  });
  const reconciled=reconcileLegacyActivities(activities);
  const checks=await db.execute(sql`SELECT v.hike_id,v.result
    FROM mountain_legacy_verifications v JOIN recorded_hike_backups b
    ON b.owner_user_id=v.owner_user_id AND b.hike_id=v.hike_id AND b.revision=v.source_revision AND b.deleted_at IS NULL
    WHERE v.owner_user_id=${owner} AND v.result->>'status'='eligible' AND v.result->>'rule'=${LEGACY_GPS_RULE} LIMIT 10001`);
  if(checks.rows.length>10000) throw new Error("Verification history needs pagination.");
  const ids=[...new Set(checks.rows.flatMap((r:any)=>(r.result.summitIds??[]) as string[]))];
  const catalogue=ids.length?await executeEngineReadOnlyQuery(
    `SELECT m.id::text,m.name,m.elevation_m AS "elevationM",m.country,m.region,ST_Y(m.geom) AS latitude,ST_X(m.geom) AS longitude,
    COALESCE((SELECT array_agg(DISTINCT mc.classification_code)
      FROM public.mountain_source_records msr JOIN public.mountain_classifications mc ON mc.source_record_id=msr.id
      WHERE msr.mountain_id=m.id),ARRAY[]::text[]) AS "classificationCodes"
    FROM public.mountains m WHERE m.id=ANY($1::uuid[]) AND m.status='verified'`,[ids]):[];
  const peaks=new Map(catalogue.map(p=>{
    const value=legacyPeakSchema.parse(p);
    value.classificationCodes=[...new Set([...value.classificationCodes,...reviewedCollectionCodes(value.id)])];
    return[value.id,value] as const;
  }));
  if(peaks.size!==ids.length) throw new Error("Verified summit identity needs review; no partial total returned.");
  for(const check of checks.rows as any[]) {
    const activity=reconciled.find(a=>(a.aliases??[a.id]).includes(`recorded:${check.hike_id}`));
    if(!activity || activity.context!=="outdoor") continue;
    activity.peaks=(check.result.summitIds??[]).map((id:string)=>peaks.get(id)!);
    activity.summitsValidated=true;
    // A trustworthy summit visit does NOT silently validate an inflated summary
    // gain or rewrite the user's original recording/elevation algorithm.
    activity.validated=activity.ascentM!==null && activity.distanceKm!==null &&
      Math.abs(activity.ascentM-check.result.ascentM)<=Math.max(25,check.result.ascentM*.1) &&
      Math.abs(activity.distanceKm-check.result.distanceKm)<=Math.max(.2,check.result.distanceKm*.15);
  }
  return reconciled;
}
