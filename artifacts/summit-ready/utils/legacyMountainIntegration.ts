import { legacyOutingSchema, legacyPeakSchema, type LegacyPeak, type LegacyOuting } from "@workspace/mountain-legacy";
import type { MountainLookupResponse } from "./mountainDetailPresentation";
import { canonicalMountainImageUrl } from "./mountainHero";

/** A summit identity is not a trail ID, route alias, display name or expedition. */
export function canonicalSummitId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const id = value.trim().replace(/^sde:mountain:/i, "").toLowerCase();
  return /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(id) ? id : null;
}

/** Resolution has already crossed the existing server's verified-alias boundary.
 * Discovery/cache/AI responses never acquire identity from a title or route. */
export function peakFromMountainLookup(lookup: MountainLookupResponse | null): LegacyPeak | null {
  const id = lookup?.source === "canonical" ? canonicalSummitId(lookup.canonicalIdentity?.id) : null;
  if (!id || !lookup) return null;
  const facts = lookup.trustedFacts?.verificationStatus === "verified" ? lookup.trustedFacts : undefined;
  const parsed = legacyPeakSchema.safeParse({
    id, name: lookup.canonicalIdentity?.canonicalName || lookup.mountainName,
    elevationM: facts?.elevationM ?? null, country: lookup.country ?? null, region: lookup.region ?? null,
    latitude: facts?.coordinates?.latitude ?? null, longitude: facts?.coordinates?.longitude ?? null,
    // Membership is hydrated authoritatively by the existing canonical sync service.
    // Missing membership offline must not be invented from a mountain name.
    classificationCodes: [],
  });
  return parsed.success ? parsed.data : null;
}

export function legacyMountainTarget(peak: LegacyPeak) {
  const id = canonicalSummitId(peak.id);
  return id ? { pathname: "/mountain" as const, params: {
    name: peak.name, catalogueId: id,
    ...(peak.region ? { region: peak.region } : {}),
    ...(peak.country ? { country: peak.country } : {}),
  } } : null;
}

export function legacyMountainImageUri(peak: LegacyPeak): string | undefined {
  const id = canonicalSummitId(peak.id);
  if (!id) return undefined;
  const base = process.env.EXPO_PUBLIC_DOMAIN ? `https://${process.env.EXPO_PUBLIC_DOMAIN}/api` : "/api";
  return canonicalMountainImageUrl(base, id, peak.name, [peak.region, peak.country].filter(Boolean).join(", "));
}

export function canonicalVisitCounts(peaks: ReadonlyArray<LegacyPeak & { ascents: number }>): ReadonlyMap<string, number> {
  const counts = new Map<string, number>();
  for (const peak of peaks) {
    const id = canonicalSummitId(peak.id);
    if (id && Number.isSafeInteger(peak.ascents) && peak.ascents > 0) counts.set(id, Math.max(counts.get(id) ?? 0, peak.ascents));
  }
  return counts;
}

/** Reuse one id for retries of a sheet submission; a new sheet means a new visit.
 * Summit altitude remains metadata. Unknown historical gain is never zero/altitude. */
export function newMountainVisit(peak: LegacyPeak, id: string, now: string): LegacyOuting {
  const canonicalId = canonicalSummitId(peak.id);
  if (!canonicalId) throw new Error("This mountain needs a verified summit identity before it can be saved.");
  return legacyOutingSchema.parse({
    id, revision: 1, peaks: [{ ...peak, id: canonicalId }],
    date: { precision: "unknown" }, gain: { source: "unknown" },
    distanceKm: null, route: "", notes: "", photos: [], linkedGpsId: null, mergedInto: null,
    deleted: false, mergedOriginals: [], createdAt: now, updatedAt: now,
  });
}
