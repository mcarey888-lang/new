import { Router, type IRouter } from "express";
import { getAuth } from "@clerk/express";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod/v4";
import { db, executeEngineReadOnlyQuery } from "@workspace/db";
import { canonicalActivities, mountainLegacyOutings, mountainLegacyPreferences } from "@workspace/db/schema";
import { legacyOutingSchema, legacyPeakSchema, leaderboardBounds, type LegacyPeak, type LegacyOuting } from "@workspace/mountain-legacy";
import { requireAuth } from "../middlewares/requireAuth";
import { checkLegacyRevision, gpsLegacyProjection, legacyBatchSchema, LegacyConflict, rankLegacyGps, type RankedGps } from "../services/mountainLegacy";
import { loadOwnedLegacyHistory } from "../services/mountainLegacyHistory";
import mediaRouter from "./mountain-legacy-media";
import { reviewedCollectionCodes, verifiedLegacyCollection } from "../services/mountainLegacyCollections";
import verificationRouter from "./mountain-legacy-verification";
import { trustedLegacyRouteEstimates } from "../services/mountainLegacyRoutes";
import { legacyMediaReferences,LegacyMediaError } from "../services/mountainLegacyMedia";
import { LEGACY_GPS_RULE } from "../services/mountainLegacyVerification";

const router: IRouter = Router();
router.use("/mountain-legacy", requireAuth({ json: true }), (req, res, next) => {
  res.set("Cache-Control", "no-store");
  // The existing development middleware may deliberately allow anonymous
  // requests. Personal history still always requires a verified owner.
  try {
    if (!getAuth(req).userId) return res.status(401).json({ error: "Sign in to open your private mountain history." });
  } catch { return res.status(401).json({ error: "Sign in to open your private mountain history." }); }
  return next();
});
const ownerOf = (req: Parameters<typeof getAuth>[0]) => getAuth(req).userId!;
router.use(mediaRouter);
router.use(verificationRouter);
router.get("/mountain-legacy/routes", async (req,res)=>{
  try {
    const id=String(req.query.mountainId??"");
    const routes=await trustedLegacyRouteEstimates(id);
    return res.json({status:routes.length?"available":"unavailable",routes,
      reason:routes.length?"Verified route start, ascent, exact version and reuse evidence.":
        "No complete version-matched verified route evidence is currently available. Use actual manual gain or Unknown."});
  } catch { return res.status(503).json({status:"unavailable",routes:[],reason:"Trusted route evidence could not be read."}); }
});
interface CatalogueRow extends Record<string, unknown> {
  id: string; name: string; elevationM: number | null; country: string | null; region: string | null;
  latitude: number | null; longitude: number | null; classificationCodes: string[];
}
const CATALOGUE_COLUMNS = `m.id::text AS id,m.name,m.elevation_m AS "elevationM",
 m.country,m.region,ST_Y(m.geom) AS latitude,ST_X(m.geom) AS longitude,
 COALESCE(c.codes,ARRAY[]::text[]) AS "classificationCodes"`;
const CATALOGUE_CLASS_JOIN = `LEFT JOIN LATERAL (
 SELECT array_agg(DISTINCT mc.classification_code) AS codes FROM public.mountain_source_records msr
 JOIN public.mountain_classifications mc ON mc.source_record_id=msr.id
 WHERE msr.mountain_id=m.id) c ON TRUE`;
const escapeLike = (q: string) => `%${q.replace(/[\\%_]/g, "\\$&")}%`;

router.get("/mountain-legacy/catalogue", async (req, res) => {
  const query = z.object({
    q: z.string().trim().max(80).default(""),
    region: z.string().trim().max(100).default(""),
    collection: z.enum(["wainwrights", "munros", "welsh3000s", "threepeaks"]).optional(),
  }).safeParse(req.query);
  if (!query.success) return res.status(400).json({ error: "Invalid summit search" });
  const { q, region, collection } = query.data;
  try {
    const explicit = collection === "welsh3000s" || collection === "threepeaks" ? await verifiedLegacyCollection(collection) : null;
    if ((collection === "welsh3000s" || collection === "threepeaks") && !explicit) return res.json({
      peaks: [], truncated: false, collectionTotal: null,
      collectionCoverage: "Reviewed summit membership could not be reconciled with current canonical identities. No percentage is fabricated.",
    });
    const rows = await executeEngineReadOnlyQuery<CatalogueRow>(
      `SELECT ${CATALOGUE_COLUMNS} FROM public.mountains m ${CATALOGUE_CLASS_JOIN}
       WHERE ($1='' OR m.name ILIKE $2 ESCAPE '\\')
       AND ($3='' OR COALESCE(m.region,'') ILIKE $4 ESCAPE '\\' OR COALESCE(m.country,'') ILIKE $4 ESCAPE '\\')
       AND ($5::text IS NULL OR $5=ANY(c.codes))
       AND ($6::uuid[] IS NULL OR m.id=ANY($6::uuid[]))
       ORDER BY m.prominence_m DESC NULLS LAST,m.name,m.id LIMIT 501`,
      [q, escapeLike(q), region, escapeLike(region), collection === "wainwrights" ? "W" : collection === "munros" ? "M" : null, explicit],
    );
    const code = collection === "wainwrights" ? "W" : collection === "munros" ? "M" : null;
    const counts = code ? await executeEngineReadOnlyQuery<{ total: string }>(
      `SELECT count(DISTINCT msr.mountain_id)::text AS total FROM public.mountain_source_records msr
       JOIN public.mountain_classifications mc ON mc.source_record_id=msr.id WHERE mc.classification_code=$1`,
      [code],
    ) : [];
    return res.json({
      peaks: rows.slice(0, 500).map(row => ({ ...row, classificationCodes: [...new Set([...(row.classificationCodes ?? []), ...reviewedCollectionCodes(row.id)])] })), truncated: rows.length > 500,
      collectionTotal: explicit?.length ?? (counts.length ? Number(counts[0]!.total) : null),
      collectionCoverage: collection ? "Membership from canonical source classification records. Results may be truncated; no unverified denominator." :
        "Canonical summit catalogue. Classifications supplied only where supported by source records. Welsh 3000s uses the reviewed traditional 15; National Three Peaks is an any-time collection, not proof of a timed challenge.",
    });
  } catch {
    return res.status(503).json({ error: "Summit catalogue unavailable. Your saved history is unchanged." });
  }
});

router.get("/mountain-legacy", async (req, res) => {
  const owner = ownerOf(req);
  try {
    const outings = await db.select().from(mountainLegacyOutings)
      .where(eq(mountainLegacyOutings.ownerUserId, owner)).limit(10001);
    const projected = await loadOwnedLegacyHistory(owner);
    if (outings.length > 10000)
      return res.status(503).json({ error: "History exceeds this sync page capacity; no partial lifetime total is returned." });
    return res.json({
      outings: outings.map(row => legacyOutingSchema.parse(row.payload)),
      gps: projected,
      gpsCoverage: "Owner-scoped canonical activities, hike backups and training sessions reconciled by stable identity. Outdoor GPS/manual/estimated history contributes once. Indoor, virtual and unclassified totals remain separate; no unowned/global history is assigned. Recorded history does not prove competition or summit eligibility.",
    });
  } catch {
    return res.status(503).json({ error: "Private history sync unavailable. Keep your device copy and retry." });
  }
});

/** Existing identities are resolved to canonical facts rather than trusting
 * submitted names, heights, membership or coordinates. */
async function canonicalizePeaks(outings: LegacyOuting[]): Promise<LegacyOuting[]> {
  const ids = [...new Set(outings.flatMap(o => o.peaks.map(p => p.id.replace(/^sde:mountain:/i, ""))))];
  if (ids.some(id => !/^[0-9a-f-]{36}$/i.test(id))) throw new Error("Invalid catalogue identity");
  const rows = await executeEngineReadOnlyQuery<CatalogueRow>(
    `SELECT ${CATALOGUE_COLUMNS} FROM public.mountains m ${CATALOGUE_CLASS_JOIN} WHERE m.id=ANY($1::uuid[])`, [ids],
  );
  const peaks = new Map(rows.map(row => [row.id.toLowerCase(), legacyPeakSchema.parse({
    ...row, classificationCodes: [...new Set([...(row.classificationCodes ?? []), ...reviewedCollectionCodes(row.id)])],
  })]));
  return outings.map(outing => ({
    ...outing,
    peaks: outing.peaks.map(peak => {
      const canonical = peaks.get(peak.id.replace(/^sde:mountain:/i, "").toLowerCase());
      if (!canonical) throw new Error("Summit catalogue identity no longer resolves");
      return canonical;
    }),
  }));
}

router.put("/mountain-legacy", async (req, res) => {
  const parsed = legacyBatchSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Check the outing dates, summits and gain; no history was changed." });
  const owner = ownerOf(req);
  try {
    const canonical = await canonicalizePeaks(parsed.data.outings);
    const photoIds=legacyMediaReferences(canonical);
    for(const outing of canonical) {
      if(outing.gain.source!=="route_estimate") continue;
      const requested=outing.gain;
      const routes=(await Promise.all(outing.peaks.map(p=>trustedLegacyRouteEstimates(p.id)))).flat();
      const verified=routes.find(route=>route.id===requested.routeId && route.ascentM===requested.metres);
      if(!verified) return res.status(400).json({error:"Reliable version-matched route estimate is unavailable. Use actual manual gain or Unknown."});
      outing.gain={source:"route_estimate",routeId:verified.id,metres:verified.ascentM,evidence:verified.evidence};
    }
    // Canonical normalization is stable; client timestamps remain claim metadata.
    await db.transaction(async tx => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`legacy:${owner}`},0))`);
      if(photoIds.length) {
        const owned=await tx.execute(sql`SELECT photo_id FROM mountain_legacy_photos WHERE owner_user_id=${owner}
          AND photo_id IN (SELECT jsonb_array_elements_text(${JSON.stringify(photoIds)}::jsonb)) AND state='ready'`);
        if(owned.rows.length!==photoIds.length) throw new LegacyConflict();
      }
      for (const incoming of canonical) {
        const [existing] = await tx.select().from(mountainLegacyOutings).where(and(
          eq(mountainLegacyOutings.ownerUserId, owner), eq(mountainLegacyOutings.outingId, incoming.id),
        )).limit(1);
        const current = existing ? legacyOutingSchema.parse(existing.payload) : null;
        if (checkLegacyRevision(current, incoming) === "identical") continue;
        if (incoming.linkedGpsId) {
          if (incoming.linkedGpsId.startsWith("recorded:")) {
            const owned = await tx.execute(sql`SELECT hike_id FROM recorded_hike_backups
              WHERE owner_user_id=${owner} AND hike_id=${incoming.linkedGpsId.slice(9)} AND deleted_at IS NULL`);
            if (!owned.rows.length) throw new LegacyConflict();
          } else {
            if (!/^[0-9a-f-]{36}$/i.test(incoming.linkedGpsId)) throw new LegacyConflict();
            const [gps] = await tx.select({ id: canonicalActivities.id }).from(canonicalActivities)
              .where(and(eq(canonicalActivities.ownerUserId, owner), eq(canonicalActivities.id, incoming.linkedGpsId))).limit(1);
            if (!gps) throw new LegacyConflict();
          }
        }
        await tx.insert(mountainLegacyOutings).values({
          ownerUserId: owner, outingId: incoming.id, revision: incoming.revision, payload: incoming,
        }).onConflictDoUpdate({
          target: [mountainLegacyOutings.ownerUserId, mountainLegacyOutings.outingId],
          set: { revision: incoming.revision, payload: incoming, updatedAt: new Date() },
        });
      }
    });
    return res.json({ ok: true });
  } catch (error) {
    if (error instanceof LegacyMediaError) return res.status(error.status).json({error:error.message});
    if (error instanceof LegacyConflict) return res.status(409).json({ error: error.message });
    return res.status(503).json({ error: "History could not sync. Your local history is preserved; retry when the catalogue and server are available." });
  }
});

const preferenceSchema = z.object({
  optIn: z.boolean(),
  displayName: z.string().trim().min(1).max(50).refine(name => !/[@\r\n]/.test(name), "Use a non-email public name"),
  localOptIn:z.boolean().optional().default(false),
  coarseRegion:z.enum(["GB-ENG","GB-SCT","GB-WLS","GB-NIR","IE"]).nullable().optional().default(null),
});
router.put("/mountain-legacy/leaderboard", async (req, res) => {
  const parsed = preferenceSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Choose a public nickname, not an email address." });
  try {
    const owner = ownerOf(req);
    if(parsed.data.localOptIn && (!parsed.data.coarseRegion || !parsed.data.optIn))
      return res.status(400).json({error:"Choose an optional country-scale region and join rankings before local sharing."});
    await db.transaction(async tx=>{
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`legacy:${owner}`},0))`);
      const [old]=await tx.select().from(mountainLegacyPreferences).where(eq(mountainLegacyPreferences.ownerUserId,owner)).limit(1);
      const eligibleAfter=parsed.data.optIn ? (!old?.optIn || !old.eligibleAfter ||
        old.coarseRegion!==parsed.data.coarseRegion || old.localOptIn!==parsed.data.localOptIn ? new Date() : old.eligibleAfter) : null;
      const data={...parsed.data,coarseRegion:parsed.data.localOptIn?parsed.data.coarseRegion:null,eligibleAfter};
      await tx.insert(mountainLegacyPreferences).values({ownerUserId:owner,...data})
        .onConflictDoUpdate({target:mountainLegacyPreferences.ownerUserId,set:{...data,updatedAt:new Date()}});
    });
    return res.json({ ok: true });
  } catch { return res.status(503).json({ error: "Ranking preference was not saved. Please retry." }); }
});

router.get("/mountain-legacy/leaderboard", async (req, res) => {
  const query = z.object({
    period: z.enum(["week", "month", "all"]).default("week"),
    metric: z.enum(["elevation", "summits", "days", "distance"]).default("elevation"),
    scope: z.enum(["global", "following", "mutual", "friends", "local"]).default("global"),
  }).safeParse(req.query);
  if (!query.success) return res.status(400).json({ error: "Invalid leaderboard selection" });
  const owner = ownerOf(req);
  const { period, metric, scope } = query.data;
  const bounds = leaderboardBounds(period, new Date());
  try {
    const [preference] = await db.select().from(mountainLegacyPreferences)
      .where(eq(mountainLegacyPreferences.ownerUserId, owner)).limit(1);
    const base = { ...bounds, period, metric, scope, optIn: preference?.optIn ?? false,
      displayName:preference?.displayName??"",localOptIn:preference?.localOptIn??false,
      coarseRegion:preference?.coarseRegion??null,eligibleAfter:preference?.eligibleAfter??null };
    if (scope === "local" && (!preference?.localOptIn || !preference.coarseRegion)) return res.json({
      ...base, status: "unavailable", rows: [], myRank: null,
      reason: "Local rankings require a separate optional country-scale region choice. No region is inferred from your GPS.",
    });
    const result = await db.execute(sql`
      SELECT v.hike_id AS id,v.owner_user_id AS owner,p.display_name AS name,
      'explore_hike' AS "sourceType",v.hike_id AS "sourceId",v.result->>'startedAt' AS "occurredAt",
      (v.result->>'ascentM')::float8 AS "ascentM",(v.result->>'distanceKm')::float8 AS "distanceKm",
      (v.result->>'durationSeconds')::int AS "durationSeconds",'competition_eligible' AS "evidenceState",
      'outdoor_hike' AS "activityKind",'free_hike' AS "primaryContext",'eligible' AS qualification,
      v.result->'summitIds' AS "summitIds"
      FROM mountain_legacy_verifications v
      JOIN mountain_legacy_preferences p ON p.owner_user_id=v.owner_user_id AND p.opt_in=true AND p.eligible_after IS NOT NULL
      JOIN recorded_hike_backups b ON b.owner_user_id=v.owner_user_id AND b.hike_id=v.hike_id
        AND b.revision=v.source_revision AND b.deleted_at IS NULL
      WHERE v.result->>'status'='eligible' AND v.result->>'rule'=${LEGACY_GPS_RULE}
      AND (v.result->>'startedAt')::timestamptz>=p.eligible_after
      AND (v.result->>'startedAt')::timestamptz>=${bounds.start}::timestamptz
      AND (v.result->>'startedAt')::timestamptz<${bounds.end}::timestamptz
      AND (${scope}<>'local' OR (p.local_opt_in=true AND p.coarse_region=${preference?.coarseRegion??null}))
      AND (${scope} IN ('global','local') OR v.owner_user_id=${owner} OR (
        EXISTS(SELECT 1 FROM activity_follows f WHERE f.follower=${owner} AND f.followed=v.owner_user_id)
        AND (${scope}<>'mutual' OR EXISTS(SELECT 1 FROM activity_follows f WHERE f.follower=v.owner_user_id AND f.followed=${owner}))))
      AND NOT EXISTS(
        SELECT 1 FROM mountain_legacy_verifications duplicate
        JOIN recorded_hike_backups other ON other.owner_user_id=duplicate.owner_user_id AND other.hike_id=duplicate.hike_id
          AND other.revision=duplicate.source_revision AND other.deleted_at IS NULL
        WHERE duplicate.track_hash=v.track_hash AND duplicate.result->>'status'='eligible'
          AND (duplicate.owner_user_id<>v.owner_user_id OR duplicate.hike_id<>v.hike_id))
      ORDER BY v.owner_user_id,v.hike_id LIMIT 20001
    `);
    if (result.rows.length > 20000) return res.json({
      ...base, status: "unavailable", reason: "Ranking requires a larger verified aggregation; no partial ranks shown.", rows: [], myRank: null,
    });
    const records = result.rows.map((r: any): RankedGps => ({
      ...r, occurredAt: new Date(r.occurredAt).toISOString(), summitIds: r.summitIds??[],
    }));
    const ranked = rankLegacyGps(records, preference?.optIn ? owner : "", metric);
    return res.json({ ...base, status: "ready", ...ranked });
  } catch { return res.status(503).json({ error: "Rankings unavailable. No private history was shared." }); }
});

export default router;
