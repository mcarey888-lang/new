import { z } from "zod/v4";

/** Personal claims are intentionally not canonical activity qualifications. */
export const legacyPeakSchema = z.object({
  id: z.string().min(1).max(256),
  name: z.string().min(1).max(160),
  elevationM: z.number().finite().nonnegative().nullable(),
  country: z.string().max(100).nullable(),
  region: z.string().max(160).nullable(),
  latitude: z.number().min(-90).max(90).nullable(),
  longitude: z.number().min(-180).max(180).nullable(),
  classificationCodes: z.array(z.string().max(30)).max(40).default([]),
});
export type LegacyPeak = z.infer<typeof legacyPeakSchema>;

export const legacyDateSchema = z.discriminatedUnion("precision", [
  z.object({ precision: z.literal("unknown") }),
  z.object({ precision: z.literal("year"), value: z.string().regex(/^\d{4}$/) }),
  z.object({ precision: z.literal("month"), value: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/) }),
  z.object({ precision: z.literal("day"), value: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/) }),
]).superRefine((date, ctx) => {
  if (date.precision === "unknown") return;
  const day = date.precision === "year" ? `${date.value}-01-01`
    : date.precision === "month" ? `${date.value}-01` : date.value;
  const parsed = new Date(`${day}T00:00:00Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== day ||
      Number(day.slice(0, 4)) < 1800 || day > new Date().toISOString().slice(0, 10)) {
    ctx.addIssue({ code: "custom", message: "Choose a real date in the past, or Unknown." });
  }
});
export type LegacyDate = z.infer<typeof legacyDateSchema>;

export const legacyGainSchema = z.discriminatedUnion("source", [
  z.object({ source: z.literal("unknown") }),
  z.object({ source: z.literal("manual"), metres: z.number().int().min(0).max(100000) }),
  z.object({
    source: z.literal("route_estimate"),
    metres: z.number().int().min(0).max(100000),
    routeId: z.string().min(1).max(256),
    evidence: z.string().min(1).max(500),
  }),
]);
export type LegacyGain = z.infer<typeof legacyGainSchema>;

export const legacyOutingSchema = z.object({
  id: z.string().min(1).max(128),
  revision: z.number().int().min(1),
  peaks: z.array(legacyPeakSchema).min(1).max(100),
  date: legacyDateSchema,
  gain: legacyGainSchema,
  distanceKm: z.number().finite().min(0).max(2000).nullable(),
  route: z.string().max(500).default(""),
  notes: z.string().max(10000).default(""),
  /** Private device files or owned media IDs only; never public sharing consent. */
  photos: z.array(z.string().max(1000)).max(20).default([]),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  deleted: z.boolean().default(false),
  mergedInto: z.string().max(128).nullable().default(null),
  linkedGpsId: z.string().max(256).nullable().default(null),
  /** Retain all original claims when consolidating duplicate outings. */
  mergedOriginals: z.array(z.record(z.string(), z.unknown())).max(100).default([]),
}).superRefine((outing, ctx) => {
  if (new Set(outing.peaks.map(p => normalisePeakId(p.id))).size !== outing.peaks.length) {
    ctx.addIssue({ code: "custom", message: "A peak can appear only once in an outing." });
  }
});
export type LegacyOuting = z.infer<typeof legacyOutingSchema>;

export interface GpsLegacyOuting {
  id: string;
  /** Original recorder identity, used to reconcile device/server projections. */
  sourceId?: string;
  date: string;
  peaks: LegacyPeak[];
  ascentM: number | null;
  distanceKm: number | null;
  /** Set only by a trusted server projection, never a manual-edit UI. */
  validated: boolean;
  gainSource?: "gps" | "manual" | "route_estimate" | "estimate" | "unknown";
  context?: "outdoor" | "indoor" | "virtual" | "unclassified";
  aliases?: string[];
  datePrecision?: "day" | "unknown";
  summitsValidated?: boolean;
}
export const legacyGpsOutingSchema = z.object({
  id: z.string().min(1).max(256), sourceId: z.string().max(256).optional(),
  date: z.string().refine(value => Number.isFinite(Date.parse(value)), "Invalid recorded date"),
  peaks: z.array(legacyPeakSchema).max(100),
  ascentM: z.number().finite().nonnegative().nullable(),
  distanceKm: z.number().finite().nonnegative().nullable(),
  validated: z.boolean(),
  gainSource: z.enum(["gps", "manual", "route_estimate", "estimate", "unknown"]).optional(),
  context: z.enum(["outdoor", "indoor", "virtual", "unclassified"]).optional(),
  aliases: z.array(z.string()).optional(),
  datePrecision: z.enum(["day", "unknown"]).optional(),
  summitsValidated: z.boolean().optional(),
});
/** Stable identities only. Never collapse separate outings by date/name/height.
 * Union all aliases before choosing a projection, including bridging records. */
export function reconcileLegacyActivities(records: readonly GpsLegacyOuting[]): GpsLegacyOuting[] {
  const parent = new Map<string, string>();
  const find = (id: string): string => {
    if (!parent.has(id)) parent.set(id, id);
    const p = parent.get(id)!;
    if (p !== id) parent.set(id, find(p));
    return parent.get(id)!;
  };
  const keys = (o: GpsLegacyOuting) => [o.id, ...(o.sourceId ? [o.sourceId, `recorded:${o.sourceId}`] : []), ...(o.aliases ?? [])];
  for (const row of records) {
    const ids = keys(row);
    for (const id of ids.slice(1)) parent.set(find(id), find(ids[0]));
  }
  const groups = new Map<string, GpsLegacyOuting[]>();
  for (const row of records) { const root = find(row.id); groups.set(root, [...(groups.get(root) ?? []), row]); }
  return [...groups.values()].map(rows => {
    const contexts = new Set(rows.map(r => r.context).filter(c=>c && c!=="unclassified"));
    return { ...rows[0], aliases: [...new Set(rows.flatMap(keys))],
      ...(contexts.size>1 ? { context: "unclassified" as const } :
        rows[0].context==="unclassified" && contexts.size===1 ? {context:[...contexts][0]} : {}) };
  });
}
export const normalisePeakId = (id: string) => id.trim().replace(/^sde:mountain:/i, "").toLowerCase();
export const activeOutings = (outings: readonly LegacyOuting[]) =>
  outings.filter(o => !o.deleted && !o.mergedInto);

export interface LegacyStats {
  trackedM: number;
  manualM: number;
  estimatedM: number;
  combinedM: number;
  unknownGainOutings: number;
  uniqueSummits: number;
  totalAscents: number;
  outingCount: number;
  activeMonths: number;
  indoorM: number;
  virtualM: number;
  unclassifiedM: number;
  highest: LegacyPeak | null;
  countries: string[];
  peaks: Array<LegacyPeak & { ascents: number }>;
}

/** Outing gain is summed once, regardless of its peak count. GPS identity wins
 * only after an explicit link/merge; dates/names alone never erase history. */
export function calculateLegacyStats(
  outings: readonly LegacyOuting[], gps: readonly GpsLegacyOuting[] = [],
): LegacyStats {
  const reconciled = reconcileLegacyActivities(gps);
  const uniqueGps = reconciled.filter(o => !o.context || o.context === "outdoor");
  const gpsAliases = new Map(uniqueGps.flatMap(o => [
    [o.id, o.id] as const,
    ...(o.sourceId ? [[`recorded:${o.sourceId}`, o.id] as const, [o.sourceId, o.id] as const] : []),
    ...(o.aliases ?? []).map(alias => [alias, o.id] as const),
  ]));
  const gpsIds = new Set(gpsAliases.keys());
  const manual = activeOutings(outings);
  const linked = new Map<string, LegacyPeak[]>();
  for (const outing of manual) {
    if (outing.linkedGpsId && gpsIds.has(outing.linkedGpsId)) {
      const id = gpsAliases.get(outing.linkedGpsId)!;
      linked.set(id, [...(linked.get(id) ?? []), ...outing.peaks]);
    }
  }
  const peaks = new Map<string, LegacyPeak & { ascents: number }>();
  const addPeaks = (items: LegacyPeak[]) => {
    for (const peak of items) {
      const id = normalisePeakId(peak.id);
      const previous = peaks.get(id);
      peaks.set(id, { ...peak, id, ascents: (previous?.ascents ?? 0) + 1 });
    }
  };
  const result: LegacyStats = {
    trackedM: 0, manualM: 0, estimatedM: 0, combinedM: 0,
    unknownGainOutings: 0, uniqueSummits: 0, totalAscents: 0,
    outingCount: uniqueGps.length, highest: null, countries: [], peaks: [],
    activeMonths: 0, indoorM: 0, virtualM: 0, unclassifiedM: 0,
  };
  for (const outing of uniqueGps) {
    if (outing.ascentM !== null && Number.isFinite(outing.ascentM) && outing.ascentM >= 0) {
      if (outing.gainSource === "manual") result.manualM += outing.ascentM;
      else if (outing.gainSource === "route_estimate" || outing.gainSource === "estimate") result.estimatedM += outing.ascentM;
      else if (outing.gainSource !== "unknown") result.trackedM += outing.ascentM;
      else result.unknownGainOutings++;
    }
    else result.unknownGainOutings++;
    // Summit claims attached to a GPS hike remain self-reported; a link proves
    // identity/deduplication only, never validates a summit or leaderboard credit.
    addPeaks([...new Map([...outing.peaks, ...(linked.get(outing.id) ?? [])]
      .map(p => [normalisePeakId(p.id), p])).values()]);
  }
  for (const outing of manual) {
    // An explicitly attached memory supplements GPS; it is not another ascent.
    if (outing.linkedGpsId && gpsIds.has(outing.linkedGpsId)) continue;
    result.outingCount++;
    addPeaks(outing.peaks);
    if (outing.gain.source === "unknown") result.unknownGainOutings++;
    else if (outing.gain.source === "manual") result.manualM += outing.gain.metres;
    else result.estimatedM += outing.gain.metres;
  }
  result.peaks = [...peaks.values()];
  result.uniqueSummits = peaks.size;
  result.totalAscents = result.peaks.reduce((sum, p) => sum + p.ascents, 0);
  result.highest = result.peaks.filter(p => p.elevationM !== null)
    .sort((a, b) => b.elevationM! - a.elevationM!)[0] ?? null;
  result.countries = [...new Set(result.peaks.flatMap(p => p.country ? [p.country] : []))].sort();
  result.combinedM = result.trackedM + result.manualM + result.estimatedM;
  for (const activity of reconciled) {
    if (activity.context === "indoor") result.indoorM += activity.ascentM ?? 0;
    if (activity.context === "virtual") result.virtualM += activity.ascentM ?? 0;
    if (activity.context === "unclassified") result.unclassifiedM += activity.ascentM ?? 0;
  }
  result.activeMonths = new Set([
    ...uniqueGps.flatMap(o => o.datePrecision !== "unknown" && /^\d{4}-\d{2}-\d{2}/.test(o.date) ? [o.date.slice(0, 7)] : []),
    ...manual.flatMap(o => o.date.precision === "month" || o.date.precision === "day" ? [o.date.value.slice(0, 7)] : []),
  ]).size;
  return result;
}

export interface LegacyBadge {
  id: string; title: string; description: string;
  category: "mountain" | "elevation" | "consistency";
}
export function legacyAchievements(stats: LegacyStats, outings: readonly LegacyOuting[]): LegacyBadge[] {
  const badges: LegacyBadge[] = [];
  for (const count of [1, 10, 25, 100]) {
    if (stats.uniqueSummits >= count) badges.push({
      id: `legacy_unique_${count}`, title: count === 1 ? "My first collected summit" : `${count} unique summits`,
      description: "Real summits in your personal history; includes self-reported ascents.", category: "mountain",
    });
  }
  for (const count of [10, 50, 100, 250, 1000]) {
    if (stats.totalAscents >= count) badges.push({
      id: `legacy_ascents_${count}`, title: `${count} summit ascents`,
      description: "Repeat visits count; multiple peaks can belong to one outing.", category: "mountain",
    });
  }
  for (const [height, name] of [[1345, "Ben Nevis"], [4809, "Mont Blanc"], [8849, "Everest"]] as const) {
    if (stats.combinedM >= height) badges.push({
      id: `legacy_height_${height}`, title: `${name} height equivalent`,
      description: `${height.toLocaleString()}m accumulated gain, not an actual ascent of ${name}. Includes labelled manual and estimated gain.`,
      category: "elevation",
    });
  }
  for (const height of [1000, 2000, 3000, 4000]) {
    if ((stats.highest?.elevationM ?? 0) >= height) badges.push({
      id: `legacy_altitude_${height}`, title: `${height.toLocaleString()}m summit`,
      description: "Summit altitude, not elevation gained.", category: "mountain",
    });
  }
  if (stats.activeMonths >= 3) badges.push({
    id: "legacy_active_months_3", title: "Three mountain months",
    description: "Outings in three distinct months. No consecutive-day pressure.", category: "consistency",
  });
  return badges;
}

/** Only flag candidates: same summit + compatible known date is not proof. */
export function potentialLegacyDuplicates(
  candidate: LegacyOuting, outings: readonly LegacyOuting[], gps: readonly GpsLegacyOuting[] = [],
): Array<{ id: string; source: "manual" | "gps"; reason: string }> {
  const ids = new Set(candidate.peaks.map(p => normalisePeakId(p.id)));
  const overlaps = (peaks: LegacyPeak[]) => peaks.some(p => ids.has(normalisePeakId(p.id)));
  const dateMatches = (date: LegacyDate) => {
    if (candidate.date.precision === "unknown" || date.precision === "unknown") return false;
    return candidate.date.value.startsWith(date.value) || date.value.startsWith(candidate.date.value);
  };
  return [
    ...activeOutings(outings).filter(o => o.id !== candidate.id && overlaps(o.peaks) && dateMatches(o.date))
      .map(o => ({ id: o.id, source: "manual" as const, reason: "Matching summit and overlapping date" })),
    ...gps.filter(o => dateMatches({ precision: "day", value: o.date.slice(0, 10) }) &&
      (overlaps(o.peaks) || (o.peaks.length === 0 && candidate.date.precision === "day")))
      .map(o => ({ id: o.id, source: "gps" as const, reason: o.peaks.length ?
        "Recorded hike on an overlapping date" : "Recorded hike on the same day; summit visit is not verified" })),
  ];
}

/** Explicitly selected survivor retains originals, notes and photos. Gain is
 * never added together for duplicate representations of the same outing. */
export function mergeLegacyOutings(
  keep: LegacyOuting, remove: LegacyOuting, now: string,
): { survivor: LegacyOuting; tombstone: LegacyOuting } {
  if (keep.id === remove.id || keep.deleted || remove.deleted) throw new Error("Choose two active different outings.");
  const originals = [...keep.mergedOriginals, ...remove.mergedOriginals,
    { ...keep, mergedOriginals: [] }, { ...remove, mergedOriginals: [] }];
  if (originals.length > 100) throw new Error("This merge exceeds the safe history limit.");
  return {
    survivor: legacyOutingSchema.parse({
      ...keep, revision: keep.revision + 1, updatedAt: now,
      peaks: [...new Map([...remove.peaks, ...keep.peaks].map(p => [normalisePeakId(p.id), p])).values()],
      notes: [keep.notes, remove.notes].filter(Boolean).join("\n\n"),
      photos: [...new Set([...keep.photos, ...remove.photos])],
      mergedOriginals: originals,
    }),
    tombstone: { ...remove, revision: remove.revision + 1, updatedAt: now, deleted: true, mergedInto: keep.id },
  };
}

export type LeaderboardPeriod = "week" | "month" | "all";
export function leaderboardBounds(period: LeaderboardPeriod, now: Date) {
  const end = new Date(now); end.setUTCHours(0, 0, 0, 0);
  end.setUTCDate(end.getUTCDate() + 1);
  const start = new Date(now); start.setUTCHours(0, 0, 0, 0);
  if (period === "week") start.setUTCDate(start.getUTCDate() - (start.getUTCDay() + 6) % 7);
  else if (period === "month") start.setUTCDate(1);
  else start.setTime(0);
  return { start: start.toISOString(), end: end.toISOString(), timeZone: "UTC" as const };
}

/** Does not promote a client claim to verified GPS. Feed only server-qualified
 * records here; anomalies are excluded rather than silently capped. */
export function eligibleLeaderboardActivity(activity: {
  validated: boolean; realGps: boolean; duplicate: boolean;
  occurredAt: string; ascentM: number | null; distanceKm: number | null;
  durationSeconds: number | null;
}, now = new Date()): boolean {
  const at = Date.parse(activity.occurredAt);
  if (!activity.validated || !activity.realGps || activity.duplicate ||
      !Number.isFinite(at) || at > now.getTime() || at < 0) return false;
  const { ascentM, distanceKm, durationSeconds } = activity;
  if (ascentM === null || distanceKm === null || durationSeconds === null ||
      !Number.isFinite(ascentM) || !Number.isFinite(distanceKm) || !Number.isFinite(durationSeconds) ||
      ascentM < 0 || distanceKm < 0 || durationSeconds < 60) return false;
  const hours = durationSeconds / 3600;
  return distanceKm / hours <= 15 && ascentM / hours <= 2000 &&
    distanceKm <= 200 && ascentM <= 15000 && durationSeconds <= 7 * 86400;
}
