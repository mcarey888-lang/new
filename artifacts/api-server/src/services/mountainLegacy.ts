import { legacyOutingSchema, eligibleLeaderboardActivity, type GpsLegacyOuting, type LegacyOuting } from "@workspace/mountain-legacy";
import { z } from "zod/v4";

export const legacyBatchSchema = z.object({ outings: z.array(legacyOutingSchema).min(1).max(100) })
  .superRefine(({ outings }, ctx) => {
    if (new Set(outings.map(o => o.id)).size !== outings.length)
      ctx.addIssue({ code: "custom", message: "Duplicate outing identity in batch" });
    if (JSON.stringify(outings).length > 1_000_000)
      ctx.addIssue({ code: "custom", message: "History batch too large" });
  });

const stable = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") return `{${Object.entries(value).sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${JSON.stringify(k)}:${stable(v)}`).join(",")}}`;
  return JSON.stringify(value);
};
export class LegacyConflict extends Error {
  constructor() { super("A different revision is already saved. Both copies remain available for review."); }
}

/** Pure revision policy, shared by real persistence and its regression tests. */
export function checkLegacyRevision(current: LegacyOuting | null, incoming: LegacyOuting): "write" | "identical" {
  if (!current) {
    if (incoming.revision !== 1) throw new LegacyConflict();
    return "write";
  }
  if (current.revision === incoming.revision && stable(current) === stable(incoming)) return "identical";
  if (current.deleted || incoming.revision !== current.revision + 1 ||
      current.createdAt !== incoming.createdAt) throw new LegacyConflict();
  return "write";
}

export interface RankedGps {
  owner: string; name: string; id: string; sourceType: string; sourceId: string;
  occurredAt: string; ascentM: number | null; distanceKm: number | null; durationSeconds: number | null;
  evidenceState: string; activityKind: string; primaryContext: string;
  qualification: string | null; summitIds: string[];
}
export function rankLegacyGps(
  records: RankedGps[], viewer: string, metric: "elevation" | "summits" | "days" | "distance", now = new Date(),
) {
  const seen = new Set<string>();
  const fingerprints = new Set<string>();
  const scores = new Map<string, { name: string; elevation: number; distance: number; days: Set<string>; summits: Set<string> }>();
  for (const row of records) {
    const source = `${row.owner}:${row.sourceType}:${row.sourceId}`;
    const fingerprint = `${row.owner}:${row.occurredAt}:${row.durationSeconds}:${row.ascentM}:${row.distanceKm}`;
    const duplicate = seen.has(source) || fingerprints.has(fingerprint);
    seen.add(source);
    fingerprints.add(fingerprint);
    if (!eligibleLeaderboardActivity({
      validated: row.qualification === "eligible" && row.evidenceState === "competition_eligible",
      realGps: ["outdoor_hike", "hike", "gps_hike", "hill_session"].includes(row.activityKind) &&
        row.primaryContext !== "mountain_simulation" && ["tracked_hill_session", "explore_hike"].includes(row.sourceType),
      duplicate, occurredAt: row.occurredAt, ascentM: row.ascentM, distanceKm: row.distanceKm,
      durationSeconds: row.durationSeconds,
    }, now)) continue;
    const score = scores.get(row.owner) ?? {
      name: row.name, elevation: 0, distance: 0, days: new Set<string>(), summits: new Set<string>(),
    };
    score.elevation += row.ascentM!;
    score.distance += row.distanceKm!;
    score.days.add(row.occurredAt.slice(0, 10));
    row.summitIds.forEach(id => score.summits.add(id));
    scores.set(row.owner, score);
  }
  const rows = [...scores.entries()].map(([owner, score]) => ({
    owner, name: score.name, value: metric === "days" ? score.days.size :
      metric === "summits" ? score.summits.size : metric === "distance" ? score.distance : score.elevation,
  })).filter(row => row.value > 0).sort((a, b) => b.value - a.value || a.name.localeCompare(b.name) || a.owner.localeCompare(b.owner));
  let previousValue: number | null = null;
  let rank = 0;
  const ranked = rows.map((row, i) => {
    if (row.value !== previousValue) rank = i + 1;
    previousValue = row.value;
    return { rank, name: row.name, value: row.value, isMe: row.owner === viewer };
  });
  return { rows: ranked.slice(0, 100), myRank: ranked.find(row => row.isMe)?.rank ?? null };
}

/** The canonical history projection does not currently prove summit visits.
 * Do not infer a summit from a route's name, planned objective or location. */
export function gpsLegacyProjection(row: {
  id: string; sourceId?: string; occurredAt: Date; recordedAscentM: number | null; distanceKm: number | null;
  evidenceState: string;
}): GpsLegacyOuting {
  return {
    id: row.id, sourceId: row.sourceId, date: row.occurredAt.toISOString(), peaks: [],
    ascentM: row.recordedAscentM, distanceKm: row.distanceKm,
    validated: ["quality_accepted", "verified_activity", "verified_summit_ascent", "competition_eligible"].includes(row.evidenceState),
  };
}
