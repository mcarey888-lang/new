/**
 * Pure presentation helpers for Mountain Legacy. No storage, no network:
 * everything here is derived from the shared domain package so it can be
 * tested without React Native.
 */
import { getGetLegacyLeaderboardQueryKey } from "@workspace/api-client-react";
import {
  calculateLegacyStats, legacyAchievements, legacyPeakSchema, normalisePeakId,
  type GpsLegacyOuting, type LegacyBadge, type LegacyDate, type LegacyOuting, type LegacyPeak,
} from "@workspace/mountain-legacy";

export const COLLECTIONS = [
  { code: "wainwrights", label: "Wainwrights" },
  { code: "munros", label: "Munros" },
  { code: "welsh3000s", label: "Welsh 3000s" },
  { code: "threepeaks", label: "Three Peaks" },
] as const;
export type CollectionCode = typeof COLLECTIONS[number]["code"];

const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Maps a catalogue record to a validated peak, or null. Never guesses identity. */
export function peakFromCatalogue(rec: Record<string, unknown>): LegacyPeak | null {
  const codes = Array.isArray(rec.classificationCodes) ? rec.classificationCodes
    : Array.isArray(rec.classifications) ? rec.classifications : [];
  const parsed = legacyPeakSchema.safeParse({
    id: str(rec.id),
    name: str(rec.name),
    elevationM: num(rec.elevationM) ?? num(rec.elevation) ?? null,
    country: str(rec.country),
    region: str(rec.region),
    latitude: num(rec.latitude) ?? num(rec.lat) ?? null,
    longitude: num(rec.longitude) ?? num(rec.lng) ?? num(rec.lon) ?? null,
    classificationCodes: codes.filter((c): c is string => typeof c === "string"),
  });
  return parsed.success ? parsed.data : null;
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function formatLegacyDate(date: LegacyDate): string {
  if (date.precision === "unknown") return "Date unknown";
  if (date.precision === "year") return date.value;
  const [y, m, d] = date.value.split("-");
  const month = MONTHS[Number(m) - 1];
  return date.precision === "month" ? `${month} ${y}` : `${Number(d)} ${month} ${y}`;
}
/** Sortable key; unknown dates sort last. */
export const dateSortKey = (date: LegacyDate) => date.precision === "unknown" ? "0000" : date.value;
export const dateYear = (date: LegacyDate) => date.precision === "unknown" ? null : date.value.slice(0, 4);

export function buildLegacyDate(
  precision: LegacyDate["precision"], year: string, month: string, day: string,
): LegacyDate {
  const y = year.trim(), m = month.trim().padStart(2, "0"), d = day.trim().padStart(2, "0");
  if (precision === "unknown") return { precision };
  if (precision === "year") return { precision, value: y };
  if (precision === "month") return { precision, value: `${y}-${m}` };
  return { precision, value: `${y}-${m}-${d}` };
}

export const formatMetres = (m: number | null | undefined) =>
  m === null || m === undefined ? "—" : `${Math.round(m).toLocaleString("en-GB")} m`;

export function gainLabel(outing: LegacyOuting): string {
  if (outing.gain.source === "unknown") return "Gain not recorded";
  if (outing.gain.source === "manual") return `${formatMetres(outing.gain.metres)} · your figure`;
  return `${formatMetres(outing.gain.metres)} · route estimate`;
}

export interface PeakFilters { country: string | null; region: string | null; minElevation: number | null; year: string | null }
export const EMPTY_FILTERS: PeakFilters = { country: null, region: null, minElevation: null, year: null };

export function filterPeaks<P extends LegacyPeak>(
  peaks: readonly P[], filters: PeakFilters, yearsByPeak: Map<string, Set<string>>,
): P[] {
  return peaks.filter(p =>
    (!filters.country || p.country === filters.country) &&
    (!filters.region || p.region === filters.region) &&
    (filters.minElevation === null || (p.elevationM ?? -1) >= filters.minElevation) &&
    (!filters.year || yearsByPeak.get(normalisePeakId(p.id))?.has(filters.year)));
}

export interface Ascent { selfReportedPeaks: boolean; key: string; source: "manual" | "gps"; outingId: string; date: LegacyDate; route: string; notes: string; photos: string[]; gain: string; peaks: LegacyPeak[]; linkedGpsId: string | null }

/** Every recorded visit, newest first. Linked memories are folded into their GPS hike. */
export function ascentTimeline(outings: readonly LegacyOuting[], gps: readonly GpsLegacyOuting[]): Ascent[] {
  const aliases = new Map(gps.flatMap(g => [[g.id, g.id] as const,
    ...(g.sourceId ? [[`recorded:${g.sourceId}`, g.id] as const, [g.sourceId, g.id] as const] : [])]));
  const gpsIds = new Set(aliases.keys());
  const linked = new Map<string, LegacyOuting[]>();
  for (const o of outings.filter(o => !o.deleted && !o.mergedInto && o.linkedGpsId && gpsIds.has(o.linkedGpsId))) {
    const id = aliases.get(o.linkedGpsId!)!;
    linked.set(id, [...(linked.get(id) ?? []), o]);
  }
  const items: Ascent[] = [
    ...gps.map(g => {
      const memories = linked.get(g.id) ?? [];
      const memory = memories[0];
      return {
        key: `gps:${g.id}`, source: "gps" as const, outingId: memory?.id ?? g.id,
        date: { precision: "day" as const, value: g.date.slice(0, 10) },
        route: memories.map(m => m.route).filter(Boolean).join(" / "),
        notes: memories.map(m => m.notes).filter(Boolean).join("\n\n"),
        photos: [...new Set(memories.flatMap(m => m.photos))],
        gain: g.ascentM === null ? "Gain not recorded" : `${formatMetres(g.ascentM)} · GPS recorded`,
        // An unverified GPS backup may carry no summits; the linked memory's
        // self-reported summits are shown, labelled, never promoted to GPS.
        peaks: [...new Map([...g.peaks, ...memories.flatMap(m => m.peaks)].map(p => [normalisePeakId(p.id), p])).values()],
        selfReportedPeaks: memories.length > 0, linkedGpsId: g.id,
      };
    }),
    ...outings.filter(o => !o.deleted && !o.mergedInto && !(o.linkedGpsId && gpsIds.has(o.linkedGpsId))).map(o => ({
      key: `manual:${o.id}`, source: "manual" as const, outingId: o.id, date: o.date,
      route: o.route, notes: o.notes, photos: o.photos, gain: gainLabel(o), peaks: o.peaks, selfReportedPeaks: true, linkedGpsId: o.linkedGpsId,
    })),
  ];
  return items.sort((a, b) => dateSortKey(b.date).localeCompare(dateSortKey(a.date)));
}

export function yearsByPeak(timeline: readonly Ascent[]): Map<string, Set<string>> {
  const map = new Map<string, Set<string>>();
  for (const a of timeline) {
    const y = dateYear(a.date);
    if (!y) continue;
    for (const p of a.peaks) {
      const id = normalisePeakId(p.id);
      if (!map.has(id)) map.set(id, new Set());
      map.get(id)!.add(y);
    }
  }
  return map;
}

/** Counts only reliable classification codes; no denominator is invented. */
export function collectionCounts(peaks: readonly LegacyPeak[]): Record<CollectionCode, number> {
  const out = { wainwrights: 0, munros: 0, welsh3000s: 0, threepeaks: 0 } as Record<CollectionCode, number>;
  for (const p of peaks) for (const c of COLLECTIONS) {
    const codes = p.classificationCodes.map(x => x.toLowerCase());
    const canonical = c.code === "wainwrights" ? "w" : c.code === "munros" ? "m" : null;
    if (codes.includes(c.code) || (canonical && codes.includes(canonical))) out[c.code]++;
  }
  return out;
}

/** Badges a save would newly earn, computed with the shared domain rules. */
export function badgesEarnedBy(
  before: readonly LegacyOuting[], added: readonly LegacyOuting[], gps: readonly GpsLegacyOuting[],
): LegacyBadge[] {
  const prior = new Set(legacyAchievements(calculateLegacyStats(before, gps), before).map(b => b.id));
  const replaced = new Set(added.map(o => o.id));
  const after = [...before.filter(o => !replaced.has(o.id)), ...added];
  return legacyAchievements(calculateLegacyStats(after, gps), after).filter(b => !prior.has(b.id));
}

export function uniqueValues(values: readonly (string | null)[]): string[] {
  return [...new Set(values.filter((v): v is string => !!v))].sort((a, b) => a.localeCompare(b));
}

/** Completion only when the server supplies a canonical denominator. */
export function collectionProgress(collected: number, total: unknown): { total: number; percent: number } | null {
  if (typeof total !== "number" || !Number.isInteger(total) || total <= 0) return null;
  const n = Math.min(collected, total);
  return { total, percent: Math.round((n / total) * 1000) / 10 };
}
export const readCollectionTotal = (data: unknown): number | null => {
  const v = (data as { collectionTotal?: unknown } | undefined)?.collectionTotal;
  return typeof v === "number" && Number.isInteger(v) && v > 0 ? v : null;
};

/** Leaderboard responses carry personal optIn/myRank, so the owner is part of the key. */
export const legacyLeaderboardKey = (ownerId: string, params: Parameters<typeof getGetLegacyLeaderboardQueryKey>[0]) =>
  [...getGetLegacyLeaderboardQueryKey(params), { owner: ownerId }] as const;
