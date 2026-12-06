import { Router, type IRouter } from "express";
import { getAuth } from "@clerk/express";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod/v4";
import { db, executeEngineReadOnlyQuery } from "@workspace/db";
import { canonicalActivities, mountainLegacyOutings, mountainLegacyPreferences } from "@workspace/db/schema";
import { legacyOutingSchema, legacyPeakSchema, leaderboardBounds, type LegacyPeak, type LegacyOuting } from "@workspace/mountain-legacy";
import { requireAuth } from "../middlewares/requireAuth";
import { checkLegacyRevision, gpsLegacyProjection, legacyBatchSchema, LegacyConflict, rankLegacyGps, type RankedGps } from "../services/mountainLegacy";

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
  if (collection === "welsh3000s" || collection === "threepeaks") return res.json({
    peaks: [], truncated: false, collectionTotal: null,
    collectionCoverage: "Canonical membership for this collection has not been verified. Search individual summits; no completion percentage is fabricated.",
  });
  try {
    const rows = await executeEngineReadOnlyQuery<CatalogueRow>(
      `SELECT ${CATALOGUE_COLUMNS} FROM public.mountains m ${CATALOGUE_CLASS_JOIN}
       WHERE ($1='' OR m.name ILIKE $2 ESCAPE '\\')
       AND ($3='' OR COALESCE(m.region,'') ILIKE $4 ESCAPE '\\' OR COALESCE(m.country,'') ILIKE $4 ESCAPE '\\')
       AND ($5::text IS NULL OR $5=ANY(c.codes))
       ORDER BY m.prominence_m DESC NULLS LAST,m.name,m.id LIMIT 501`,
      [q, escapeLike(q), region, escapeLike(region), collection === "wainwrights" ? "W" : collection === "munros" ? "M" : null],
    );
    const code = collection === "wainwrights" ? "W" : collection === "munros" ? "M" : null;
    const counts = code ? await executeEngineReadOnlyQuery<{ total: string }>(
      `SELECT count(DISTINCT msr.mountain_id)::text AS total FROM public.mountain_source_records msr
       JOIN public.mountain_classifications mc ON mc.source_record_id=msr.id WHERE mc.classification_code=$1`,
      [code],
    ) : [];
    return res.json({
      peaks: rows.slice(0, 500), truncated: rows.length > 500,
      collectionTotal: counts.length ? Number(counts[0]!.total) : null,
      collectionCoverage: collection ? "Membership from canonical source classification records. Results may be truncated; no unverified denominator." :
        "Canonical summit catalogue. Classifications supplied only where supported by source records.",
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
    const gps = await db.select({
      id: canonicalActivities.id, sourceId: canonicalActivities.sourceId, occurredAt: canonicalActivities.occurredAt,
      recordedAscentM: canonicalActivities.recordedAscentM, distanceKm: canonicalActivities.distanceKm,
      evidenceState: canonicalActivities.evidenceState,
    }).from(canonicalActivities).where(and(
      eq(canonicalActivities.ownerUserId, owner),
      sql`${canonicalActivities.sourceType} IN ('tracked_hill_session','explore_hike')`,
      sql`${canonicalActivities.activityKind} IN ('outdoor_hike','hike','gps_hike')`,
      sql`${canonicalActivities.lifecycle} IN ('synced','corrected','completed_local')`,
      sql`${canonicalActivities.primaryContext} <> 'mountain_simulation'`,
      sql`${canonicalActivities.evidenceState} <> 'unverified_manual'`,
    )).limit(10001);
    if (outings.length > 10000 || gps.length > 10000)
      return res.status(503).json({ error: "History exceeds this sync page capacity; no partial lifetime total is returned." });
    // Released recorders also back up owned hikes without activating the
    // canonical bridge. Project only summary fields; never return GPS traces.
    const backups = await db.execute(sql`
      SELECT hike_id AS "sourceId",snapshot->>'date' AS date,
      snapshot->>'activityId' AS "activityId",
      snapshot->>'elevationGain' AS "ascentM",snapshot->>'distance' AS "distanceKm"
      FROM recorded_hike_backups WHERE owner_user_id=${owner} AND deleted_at IS NULL
      AND (CASE WHEN jsonb_typeof(snapshot->'trackPoints')='array' THEN jsonb_array_length(snapshot->'trackPoints') ELSE 0 END>1
        OR CASE WHEN jsonb_typeof(snapshot->'rawGPSFixes')='array' THEN jsonb_array_length(snapshot->'rawGPSFixes') ELSE 0 END>1) LIMIT 10001
    `);
    if (backups.rows.length > 10000)
      return res.status(503).json({ error: "Recording history exceeds this sync page capacity; no partial total was returned." });
    const projected = gps.map(gpsLegacyProjection);
    const identities = new Set(projected.flatMap(g => [g.id, g.sourceId ?? g.id]));
    for (const row of backups.rows as Array<Record<string, unknown>>) {
      const sourceId = String(row.sourceId);
      if (identities.has(sourceId) || (row.activityId && identities.has(String(row.activityId)))) continue;
      const date = String(row.date);
      if (!Number.isFinite(Date.parse(date))) continue;
      projected.push({
        id: `recorded:${sourceId}`, sourceId, date, peaks: [], validated: false,
        ascentM: row.ascentM !== null && Number.isFinite(Number(row.ascentM)) && Number(row.ascentM) >= 0 ? Number(row.ascentM) : null,
        distanceKm: row.distanceKm !== null && Number.isFinite(Number(row.distanceKm)) && Number(row.distanceKm) >= 0 ? Number(row.distanceKm) : null,
      });
      identities.add(sourceId);
    }
    return res.json({
      outings: outings.map(row => legacyOutingSchema.parse(row.payload)),
      gps: projected,
      gpsCoverage: "Owned synchronized outdoor canonical activities and private GPS hike backups, reconciled with this device. Recorded gain is not competitive validation. Indoor training is not included. Summit visits are never inferred from planned routes.",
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
  const peaks = new Map(rows.map(row => [row.id.toLowerCase(), legacyPeakSchema.parse(row)]));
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
    // A personal route estimate is accepted only when a separately verified
    // route source can prove it. This release offers actual manual/unknown.
    if (parsed.data.outings.some(o => o.gain.source === "route_estimate"))
      return res.status(400).json({ error: "Reliable route-estimate verification is unavailable. Use actual manually entered gain or Unknown." });
    const canonical = await canonicalizePeaks(parsed.data.outings);
    // Canonical normalization is stable; client timestamps remain claim metadata.
    await db.transaction(async tx => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${`legacy:${owner}`},0))`);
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
    if (error instanceof LegacyConflict) return res.status(409).json({ error: error.message });
    return res.status(503).json({ error: "History could not sync. Your local history is preserved; retry when the catalogue and server are available." });
  }
});

const preferenceSchema = z.object({
  optIn: z.boolean(),
  displayName: z.string().trim().min(1).max(50).refine(name => !/[@\r\n]/.test(name), "Use a non-email public name"),
});
router.put("/mountain-legacy/leaderboard", async (req, res) => {
  const parsed = preferenceSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: "Choose a public nickname, not an email address." });
  try {
    const owner = ownerOf(req);
    await db.insert(mountainLegacyPreferences).values({ ownerUserId: owner, ...parsed.data })
      .onConflictDoUpdate({ target: mountainLegacyPreferences.ownerUserId, set: { ...parsed.data, updatedAt: new Date() } });
    return res.json({ ok: true });
  } catch { return res.status(503).json({ error: "Ranking preference was not saved. Please retry." }); }
});

router.get("/mountain-legacy/leaderboard", async (req, res) => {
  const query = z.object({
    period: z.enum(["week", "month", "all"]).default("week"),
    metric: z.enum(["elevation", "summits", "days", "distance"]).default("elevation"),
    scope: z.enum(["global", "friends", "local"]).default("global"),
  }).safeParse(req.query);
  if (!query.success) return res.status(400).json({ error: "Invalid leaderboard selection" });
  const owner = ownerOf(req);
  const { period, metric, scope } = query.data;
  const bounds = leaderboardBounds(period, new Date());
  try {
    const [preference] = await db.select().from(mountainLegacyPreferences)
      .where(eq(mountainLegacyPreferences.ownerUserId, owner)).limit(1);
    const base = { ...bounds, period, metric, scope, optIn: preference?.optIn ?? false };
    if (scope === "local" || metric === "summits") return res.json({
      ...base, status: "unavailable", rows: [], myRank: null,
      reason: scope === "local" ? "No consented coarse-region ranking data exists. Precise locations will never be used." :
        "Verified summit-visit evidence is not yet available for rankings. Manual and inferred summit visits never qualify.",
    });
    const result = await db.execute(sql`
      SELECT a.id,a.owner_user_id AS owner,p.display_name AS name,a.source_type AS "sourceType",
      a.source_id AS "sourceId",a.occurred_at AS "occurredAt",
      a.validated_ascent_m AS "ascentM",a.distance_km AS "distanceKm",a.duration_seconds AS "durationSeconds",
      a.evidence_state AS "evidenceState",a.activity_kind AS "activityKind",a.primary_context AS "primaryContext",
      q.status AS qualification
      FROM canonical_activities a
      JOIN mountain_legacy_preferences p ON p.owner_user_id=a.owner_user_id AND p.opt_in=true
      JOIN LATERAL (
        SELECT status FROM canonical_activity_qualifications
        WHERE owner_user_id=a.owner_user_id AND activity_id=a.id AND purpose='leaderboard'
        ORDER BY evaluated_at DESC,id DESC LIMIT 1
      ) q ON q.status='eligible'
      WHERE a.lifecycle IN ('synced','corrected','completed_local') AND a.occurred_at >= ${bounds.start}::timestamptz
      AND a.occurred_at < ${bounds.end}::timestamptz
      AND (${scope}='global' OR a.owner_user_id=${owner} OR EXISTS (
        SELECT 1 FROM activity_follows f WHERE f.follower=${owner} AND f.followed=a.owner_user_id))
      ORDER BY a.owner_user_id,a.occurred_at,a.id LIMIT 20001
    `);
    if (result.rows.length > 20000) return res.json({
      ...base, status: "unavailable", reason: "Ranking requires a larger verified aggregation; no partial ranks shown.", rows: [], myRank: null,
    });
    const records = result.rows.map((r: any): RankedGps => ({
      ...r, occurredAt: new Date(r.occurredAt).toISOString(), summitIds: [],
    }));
    const ranked = rankLegacyGps(records, preference?.optIn ? owner : "", metric);
    return res.json({ ...base, status: "ready", ...ranked });
  } catch { return res.status(503).json({ error: "Rankings unavailable. No private history was shared." }); }
});

export default router;
