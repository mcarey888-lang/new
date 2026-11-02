import type { Request, Response } from "express";
import { z } from "zod";

import {
  fetchOSMPeaks,
  fetchTopoElevations,
  geocodeLocation,
  normalizeLocation,
  osmPeaksToHills,
  type Hill,
} from "../../routes/hills-unified.js";
import type {
  TargetMountainProfile,
} from "../../routes/virtual-expedition.js";
import {
  lookupVerifiedCanonicalSummitsInArea,
  lookupVerifiedCanonicalMountain,
  type VerifiedCanonicalMountain,
} from "../mountain/canonicalMountainLookup.js";
import {
  canonicalRouteToTargetProfile,
  selectVerifiedRoute,
  verifiedRouteChoices,
} from "./canonicalTargetProfile.js";
import {
  isDeterministicCandidateCompatible,
  isDeterministicCandidateSuitable,
  isDeterministicTargetFeasible,
  matchDeterministicExpedition,
  matchQuickestHighSummits,
  recommendAdditionalSummit,
  type DeterministicExpeditionMatch,
} from "./deterministicMatcher.js";
import {
  loadLocalDatabaseCandidates,
} from "./localCandidates.js";

interface ScoreBreakdown {
  overall: number;
  elevation: number;
  distance?: number;
  technicalSuitability?: number;
  duration: number;
  altitude: number;
  consecutiveDays: number;
  adventureScore?: number;
  dnaMatchScore?: number;
}

interface ExpeditionPlan {
  title: string;
  concept: string;
  days: Array<{
    label: string;
    title: string;
    focus: string;
    routes: Array<{ name: string; routeIdentityKey?: string; why: string }>;
  }>;
  alternatives: Record<string, string[]>;
  adventureScore: number;
  dnaMatchScore: number;
  dnaMatchNotes: string;
}

export interface FallbackProfileResult {
  profile: TargetMountainProfile;
  source: string;
  cached: boolean;
  usedAi: boolean;
  metricSources?: Record<string, string>;
}

export interface VirtualExpeditionHandlerDependencies {
  /** Admin authoring can adapt the successful result without duplicating matching. */
  transformResult?: (result: Record<string, unknown>) => unknown;
  resolveFallbackProfile: (targetMountain: string) => Promise<FallbackProfileResult>;
  prepareCandidateHills: (hills: Hill[], profileDna: TargetMountainProfile["routeDna"]) => Hill[];
  computePhysicalScore: (
    hills: Hill[],
    summitElevations: Array<number | null>,
    profile: TargetMountainProfile,
    hasWeekendPairing: boolean,
  ) => ScoreBreakdown;
  canonicalLookup?: typeof lookupVerifiedCanonicalMountain;
  canonicalAreaLookup?: typeof lookupVerifiedCanonicalSummitsInArea;
  loadLocalCandidates?: typeof loadLocalDatabaseCandidates;
  geocode?: typeof geocodeLocation;
  fetchPeaks?: typeof fetchOSMPeaks;
  peaksToHills?: typeof osmPeaksToHills;
  fetchElevations?: typeof fetchTopoElevations;
  matchCandidates?: typeof matchDeterministicExpedition | typeof matchQuickestHighSummits;
  now?: () => number;
}

type CachedArea = {
  hills: Hill[];
  userLat: number;
  userLng: number;
  cachedAt: number;
  queriedRows: {
    cachedHills: number;
    seededTrails: number;
  };
  discoveryWarnings: string[];
  discoveryDiagnostics: DiscoveryDiagnostics;
  canonicalSummitShortlist: Array<Record<string, unknown>>;
  excludedLocalRoutes: Array<Record<string, unknown>>;
};

type DiscoveryDiagnostics = {
  preparedDatabaseCandidates: number;
  databaseCandidatesFeasible: boolean;
  maxAttainableSafeAscent: number;
  targetAscentThreshold: number;
  externalEnrichmentAttempted: boolean;
  externalPeaksFound: number;
  externalRoutesAdded: number;
  externalEnrichmentStatus: "not_needed" | "complete" | "depleted" | "partial" | "failed";
  summitElevationEnrichmentStatus: "not_needed" | "complete" | "partial" | "failed";
  canonicalSummitsFound?: number;
};

function distanceKmBetween(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r;
  const dLng = (b.lng - a.lng) * r;
  const v = Math.sin(dLat / 2) ** 2
    + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.atan2(Math.sqrt(v), Math.sqrt(1 - v));
}

/** Symmetric two-axis match: both undershoot and overshoot reduce the score. */
export function symmetricMatchPercentage(actual: number, target: number): number {
  return actual > 0 && target > 0
    ? Math.round(Math.min(actual, target) / Math.max(actual, target) * 100) : 0;
}

function manualRouteRecord(hill: Hill, userLat: number, userLng: number): Record<string, unknown> {
  const distance = hill.routeDistance ?? 0;
  const gain = hill.elevation;
  return {
    summitName: hill.summitName ?? hill.name,
    summitIdentityKey: hill.summitIdentityKey ?? hill.summitId ?? hill.name,
    summitId: hill.summitId ?? hill.summitIdentityKey ?? null,
    summitElevationASL: hill.summitElevationASL ?? null,
    routeName: hill.routeName ?? null,
    routeIdentityKey: hill.routeIdentityKey ?? hill.routeId ?? null,
    routeId: hill.routeId ?? hill.routeIdentityKey ?? null,
    routeGainM: gain,
    routeDistanceKm: hill.routeDistance ?? null,
    estimatedAverageGradientPercent: distance > 0 ? Math.round(gain / (distance * 10) * 100) / 100 : null,
    gradientIsEstimated: true,
    difficulty: hill.grade,
    technicalCharacter: hill.surface,
    provenance: {
      dataSource: hill.dataSource ?? "unknown",
      routeDataStatus: hill.routeDataStatus ?? "unknown",
      confidence: hill.routeDataStatus === "external_route" ? "verified"
        : hill.routeDataStatus === "terrain_calculated" ? "calculated" : "estimated",
    },
    distanceFromSearchLocationKm: typeof hill.lat === "number" && typeof hill.lng === "number"
      ? Math.round(distanceKmBetween({ lat: userLat, lng: userLng }, { lat: hill.lat, lng: hill.lng }) * 100) / 100
      : null,
  };
}

const areaCache = new Map<string, CachedArea>();
const AREA_CACHE_TTL_MS = 30 * 60 * 1_000;

function maxAttainableAscent(hills: Hill[]): number {
  return [...hills]
    .filter(hill => Number.isFinite(hill.elevation) && hill.elevation > 0)
    .sort((a, b) => b.elevation - a.elevation)
    .slice(0, 8)
    .reduce((sum, hill) => sum + hill.elevation * 3, 0);
}

function excludedLocalRouteDiagnostics(hills: Hill[]): Array<Record<string, unknown>> {
  const genericName = /\b(way|valley|coast|interest|sightseeing|heritage|trail|path|walk)\b/i;
  return hills
    .filter(hill => genericName.test(hill.name) || (hill.routeDistance ?? 0) >= 20)
    .map(hill => ({
      name: hill.name,
      routeName: hill.routeName ?? null,
      routeIdentityKey: hill.routeIdentityKey ?? null,
      distanceKm: hill.routeDistance ?? null,
      reason: genericName.test(hill.name)
        ? "Excluded generic local route: not attached to a verified or named summit."
        : "Excluded generic long-distance local route: not a principal summit objective.",
    }));
}

function fallbackMetricSources(source: FallbackProfileResult["source"]): Record<string, string> {
  return {
    name: source,
    country: source,
    summitElevation: source,
    totalElevationGain: source,
    totalDistance: source,
    typicalDuration: source,
    estimatedDays: source,
    dailyElevationGain: source,
    difficulty: source,
    altitudeExposure: source,
    routeDna: source,
    notes: source,
  };
}

export function filterCanonicalPrincipalSummits(
  summits: VerifiedCanonicalMountain[],
): VerifiedCanonicalMountain[] {
  const normalize = (value: string) => value.normalize("NFKC").toLowerCase()
    .replace(/[^a-z0-9]+/g, " ").trim();
  const owners = new Map<string, Set<string>>();
  const addOwner = (label: string, summitIdentity: string) => {
    const key = normalize(label);
    const identities = owners.get(key) ?? new Set<string>();
    identities.add(summitIdentity);
    owners.set(key, identities);
  };
  for (const summit of summits) {
    for (const route of summit.routes) {
      addOwner(route.name, summit.canonicalSourceKey);
      for (const alias of route.aliases) addOwner(alias, summit.canonicalSourceKey);
    }
  }
  return summits.filter(summit => {
    // A known sub-30m prominence feature is a subsidiary top, not a
    // selectable principal summit. Unknown prominence remains eligible so
    // trusted legacy/principal DoBIH records are not discarded.
    if (summit.prominenceM != null && summit.prominenceM < 30) return false;
    const routeOwners = owners.get(normalize(summit.name));
    if (routeOwners && [...routeOwners].some(owner => owner !== summit.canonicalSourceKey)) return false;
    const feature = normalize(summit.summitFeature ?? "");
    if (/\b(ridge|edge|path|trail|way|route)\b/.test(feature)) return false;
    // Some trusted legacy rows predate structured entity classification. When
    // no parent route can be established, a route-feature label is negative
    // evidence only; names are never used as positive summit evidence.
    return !/\b(ridge|edge|path|trail|way)\b/.test(normalize(summit.name));
  });
}

function canonicalSummitToHills(
  mountain: VerifiedCanonicalMountain,
  routeOwners?: Map<string, string>,
): Hill[] {
  const normalize = (value: string) => value.normalize("NFKC").toLowerCase()
    .replace(/[^a-z0-9]+/g, " ").trim();
  const owner = routeOwners?.get(normalize(mountain.name));
  if (owner && owner !== mountain.canonicalSourceKey) return [];
  // Verified route facts take precedence. No trailhead coordinates are exposed:
  // the mountain coordinate remains the summit identity only.
  return mountain.routes
    .filter(candidate =>
      typeof candidate.totalAscentM === "number"
      && typeof candidate.distanceKm === "number"
      && typeof candidate.typicalDurationHours === "number")
    .sort((a, b) =>
      `${a.description} ${a.name}`.localeCompare(`${b.description} ${b.name}`, "en")
      || a.identityKey.localeCompare(b.identityKey))
    .map(route => {
      const totalAscentM = route.totalAscentM!;
      const distanceKm = route.distanceKm!;
      const typicalDurationHours = route.typicalDurationHours!;
      return {
        name: mountain.name,
        summitName: mountain.name,
        summitId: mountain.canonicalSourceKey,
        routeIdentityKey: route.routeId ?? route.identityKey,
        routeId: route.routeId ?? route.identityKey,
        routeName: route.name,
        entityType: "summit",
        summitIdentityKey: `sde:mountain:${mountain.id}`,
        summitProminenceM: mountain.prominenceM,
        elevation: totalAscentM,
        distance: distanceKm,
        repeats: 1,
        totalElevation: totalAscentM,
        surface: `${route.description} ${route.name}`.trim() || "mountain route",
        grade: totalAscentM >= 1_000 ? "Hard" : "Moderate",
        emoji: "mountain",
        lat: mountain.latitude,
        lng: mountain.longitude,
        routeType: "hill",
        routeDistance: distanceKm,
        estimatedTime: `${typicalDurationHours} h`,
        summitElevationASL: route.summitElevationM ?? mountain.elevationM,
        dataSource: "canonical_verified",
        routeDataStatus: "external_route",
      };
    });
}

function buildDeterministicPlan(
  profile: TargetMountainProfile,
  match: DeterministicExpeditionMatch,
): ExpeditionPlan {
  const scoreByIdentity = new Map(match.rankedCandidates
    .filter(candidate => candidate.routeIdentityKey)
    .map(candidate => [candidate.routeIdentityKey!, candidate]));
  const scoreByName = new Map(match.rankedCandidates.map(candidate => [candidate.name, candidate]));
  // Quickest-high-summits is a minimum-cardinality plan: each selected
  // summit gets one day, and never gets an empty filler day.
  const dayCount = match.matchMethod === "quickest_high_summits_v1"
    ? Math.max(1, match.selectedHills.length)
    : Math.min(Math.max(1, profile.estimatedDays), Math.max(1, match.selectedHills.length));
  const days: ExpeditionPlan["days"] = Array.from({ length: dayCount }, (_, index) => ({
    label: dayCount === 1 ? "Expedition day" : `Day ${index + 1}`,
    title: index === 0 ? "Primary ascent stage" : "Additional walking stage",
    focus: index === 0 ? "sustained climbing and terrain match" : "continue towards your expedition objective at your own pace",
    routes: [],
  }));
  const dayAscent = new Array(dayCount).fill(0) as number[];

  for (const hill of match.selectedHills) {
    const destination = dayAscent.indexOf(Math.min(...dayAscent));
    const ranked = (hill.routeIdentityKey
      ? scoreByIdentity.get(hill.routeIdentityKey)
      : undefined) ?? scoreByName.get(hill.name);
    const summit = hill.summitElevationASL != null
      ? ` Summit ${hill.summitElevationASL.toLocaleString()}m ASL.`
      : "";
    const routeDistance = hill.routeDistance != null
      ? ` Distance ${hill.routeDistance.toLocaleString()}km.`
      : "";
    const duration = hill.estimatedTime ? ` Duration ${hill.estimatedTime}.` : "";
    const terrainFit = ranked
      ? ` Terrain/technical fit ${ranked.components.terrainRouteType}%.`
      : "";
    const routeFactStatus = hill.routeDataStatus === "external_route"
      ? "verified route facts"
      : hill.routeDataStatus === "terrain_calculated"
        ? "calculated terrain route facts"
        : hill.routeDataStatus === "seeded_estimate"
          ? "estimated seeded route facts"
          : hill.routeDataStatus === "unverified_cache"
            ? "unverified cached route facts"
            : "route fact status unknown";
    const sourceLabel = hill.dataSource === "legacy_cache"
      ? "legacy route cache"
      : hill.dataSource === "seeded_osm"
        ? "seeded OSM catalogue"
        : hill.dataSource
          ? hill.dataSource.replaceAll("_", " ")
          : "source not recorded";
    const source = ` Source: ${sourceLabel}; ${routeFactStatus}.`;
    days[destination].routes.push({
      name: hill.name,
      routeIdentityKey: hill.routeIdentityKey,
      why: `${hill.routeName ? `${hill.routeName}: ` : ""}${hill.elevation.toLocaleString()}m route ascent${hill.repeats > 1 ? ` × ${hill.repeats} repeats` : ""}.`
        + `${summit}${routeDistance}${duration}${terrainFit}`
        + ` deterministic fit ${ranked?.score ?? 0}%.${source}`,
    });
    dayAscent[destination] += hill.elevation * hill.repeats;
  }

  const selectedIdentities = new Set(match.selectedHills.map(hill =>
    hill.routeIdentityKey ?? hill.name));
  const alternatives = match.rankedCandidates
    .filter(candidate =>
      !selectedIdentities.has(candidate.routeIdentityKey ?? candidate.name) &&
      candidate.compatible)
    .slice(0, 3)
    .map(candidate => candidate.name);
  const highestLocalSummit = Math.max(
    0,
    ...match.selectedHills.flatMap(hill =>
      hill.summitElevationASL != null ? [hill.summitElevationASL] : []),
  );
  const altitudeNote = highestLocalSummit === 0
    ? " Local candidates do not provide summit altitude, so the target's absolute altitude cannot be reproduced or compared."
    : profile.summitElevation >= highestLocalSummit + 500
      ? " The target's absolute summit altitude cannot be reproduced locally."
      : "";

  return {
    title: `${profile.name}: local simulation`,
    concept: `The smallest deterministic combination of genuine local summit objectives that matches the target route's elevation gain and distance, using verified route facts or clearly labelled terrain-calculated estimates.`,
    days: days.filter(day => day.routes.length > 0),
    alternatives: Object.fromEntries(match.selectedHills.map(hill => [
      hill.routeIdentityKey ?? hill.name,
      alternatives,
    ])),
    adventureScore: match.deterministicScore,
    dnaMatchScore: match.deterministicScore,
    dnaMatchNotes: `Selected by ${match.matchMethod}: ${match.outingCount} outings across ${match.distinctRouteCount} distinct routes; ${match.achievedAscent.toLocaleString()}m of ${profile.totalElevationGain.toLocaleString()}m ascent (${Math.round(match.targetRatio * 100)}%) and ${match.achievedDistance.toLocaleString()}km of ${profile.totalDistance.toLocaleString()}km (${Math.round(match.distanceRatio * 100)}%). Summit altitude is local route context and is not substituted for ascent.${altitudeNote} Prominence is unavailable because local route facts do not contain prominence.${match.strongestAlternative ? ` Strongest alternative combination: ${match.strongestAlternative}` : ""}`,
  };
}

export function createVirtualExpeditionHandler(
  dependencies: VirtualExpeditionHandlerDependencies,
) {
  const canonicalLookup = dependencies.canonicalLookup ?? lookupVerifiedCanonicalMountain;
  const canonicalAreaLookup = dependencies.canonicalAreaLookup ?? lookupVerifiedCanonicalSummitsInArea;
  const loadLocalCandidates = dependencies.loadLocalCandidates ?? loadLocalDatabaseCandidates;
  const geocode = dependencies.geocode ?? geocodeLocation;
  const fetchPeaks = dependencies.fetchPeaks ?? fetchOSMPeaks;
  const peaksToHills = dependencies.peaksToHills ?? osmPeaksToHills;
  const fetchElevations = dependencies.fetchElevations ?? fetchTopoElevations;
  const matchCandidates = dependencies.matchCandidates ?? matchDeterministicExpedition;
  const now = dependencies.now ?? Date.now;

  return async function virtualExpeditionHandler(req: Request, res: Response) {
    const startedAt = performance.now();
    const timings: Record<string, number> = {
      canonicalTargetLookup: 0,
      targetRouteProfile: 0,
      localDatabaseLookup: 0,
      externalGeographicEnrichment: 0,
      elevationEnrichment: 0,
      deterministicMatching: 0,
      aiNarration: 0,
      total: 0,
    };
    const timed = async <T>(stage: string, work: () => Promise<T> | T): Promise<T> => {
      const stageStartedAt = performance.now();
      try {
        return await work();
      } finally {
        timings[stage] = (timings[stage] ?? 0) + Math.round(performance.now() - stageStartedAt);
      }
    };
    const log = (req as Request & {
      log?: {
        info?: (obj: object, message: string) => void;
        warn?: (obj: object, message: string) => void;
        error?: (obj: object, message: string) => void;
      };
    }).log;

    let parsingRequest = true;
    try {
      const input = z.object({
        mode: z.enum(["automatic", "manual", "manual_builder"]).optional().default("automatic"),
        resolveOnly: z.boolean().optional().default(false),
        profileOnly: z.boolean().optional().default(false),
        // Additive aliases make the builder contract tolerant of older clients.
        manualBuilder: z.boolean().optional().default(false),
        builderMode: z.enum(["automatic", "manual"]).optional(),
        targetMountain: z.string().trim().min(2).max(200),
        targetCountry: z.string().trim().min(2).max(120).optional(),
        targetRegion: z.string().trim().min(2).max(160).optional(),
        userLocation: z.string().trim().min(2).max(300),
        radius: z.number().positive().max(200).optional().default(30),
        daysOverride: z.number().int().positive().max(Number.MAX_SAFE_INTEGER).optional().nullable(),
        expeditionStyle: z.literal("quickest_high_summits").optional().default("quickest_high_summits"),
        difficultyPreference: z.string().optional().nullable(),
        targetRouteIdentityKey: z.string().trim().min(1).max(200).optional().nullable(),
        targetRouteId: z.string().regex(/^sde:route:[^@\s]+@[^@\s]+$/).optional().nullable(),
        requireVerifiedRouteSelection: z.boolean().optional().default(false),
        selectedRouteIdentityKeys: z.array(z.string().trim().min(1).max(240)).max(32)
          .optional().default([]),
        selectedRoutes: z.array(z.object({
          routeIdentityKey: z.string().trim().min(1).max(240),
        })).max(32).optional().default([]),
      }).parse(req.body);
      parsingRequest = false;
      const manualMode = input.mode !== "automatic" || input.manualBuilder
        || input.builderMode === "manual";
      const userLocation = normalizeLocation(input.userLocation);
      const radiusKm = Math.min(100, Math.max(5, input.radius));
      const warnings: string[] = [];
      let usedAi = false;
      let profileCached = false;
      let metricSources: Record<string, string> = {};
      let targetMountainSource = "unverified_fallback";
      let targetRouteSource = "unavailable";
      let routeDataStatus: "verified" | "unverified" = "unverified";
      let selectedTargetRouteIdentityKey: string | null = null;
      let selectedTargetRouteName: string | null = null;

      const canonicalResult = await timed("canonicalTargetLookup", () =>
        canonicalLookup({
          name: input.targetMountain,
          country: input.targetCountry,
          region: input.targetRegion,
        }));
      if (canonicalResult.kind === "ambiguous") {
        timings.total = Math.round(performance.now() - startedAt);
        return res.status(409).json({
          error: "Multiple verified mountains match that name. Add a country or region.",
          code: "AMBIGUOUS_MOUNTAIN",
          candidates: canonicalResult.matches,
          _meta: process.env.NODE_ENV === "production" ? undefined : { timingsMs: timings },
        });
      }

      const canonicalMountain = canonicalResult.kind === "match"
        ? canonicalResult.mountain
        : null;
      const availableVerifiedRoutes = canonicalMountain
        ? verifiedRouteChoices(canonicalMountain)
        : [];
      if (canonicalMountain) targetMountainSource = "summit_data_engine_verified";

      if (
        canonicalMountain
        && input.targetRouteIdentityKey
        && !canonicalMountain.routes.some(route => route.identityKey === input.targetRouteIdentityKey)
      ) {
        timings.total = Math.round(performance.now() - startedAt);
        return res.status(422).json({
          error: "The selected verified route does not belong to this mountain.",
          code: "TARGET_ROUTE_NOT_FOUND",
          routes: availableVerifiedRoutes,
          _meta: process.env.NODE_ENV === "production" ? undefined : { timingsMs: timings },
        });
      }

      const selectedCanonicalRoute = canonicalMountain
        ? selectVerifiedRoute(canonicalMountain, input.targetRouteIdentityKey, input.targetRouteId)
        : null;
      if (canonicalMountain && input.targetRouteId && !selectedCanonicalRoute) {
        timings.total = Math.round(performance.now() - startedAt);
        return res.status(422).json({
          error: "The selected verified route does not belong to this mountain.",
          code: "TARGET_ROUTE_NOT_FOUND",
          routes: availableVerifiedRoutes,
          _meta: process.env.NODE_ENV === "production" ? undefined : { timingsMs: timings },
        });
      }
      const routeSelectionRequired = Boolean(
        canonicalMountain && canonicalMountain.routes.length > 1 && !selectedCanonicalRoute,
      );
      if (routeSelectionRequired) {
        timings.total = Math.round(performance.now() - startedAt);
        return res.status(409).json({
          error: `Choose a verified ${canonicalMountain!.name} route before generating the expedition.`,
          code: "TARGET_ROUTE_SELECTION_REQUIRED",
          targetMountain: {
            id: canonicalMountain!.id,
            canonicalName: canonicalMountain!.name,
            matchedBy: canonicalMountain!.matchedBy,
          },
          routes: availableVerifiedRoutes,
          _meta: process.env.NODE_ENV === "production" ? undefined : { timingsMs: timings },
        });
      }

      let targetProfile: TargetMountainProfile | null = null;
      if (canonicalMountain && selectedCanonicalRoute) {
        const adapted = await timed("targetRouteProfile", () =>
          canonicalRouteToTargetProfile(canonicalMountain, selectedCanonicalRoute));
        if (adapted) {
          targetProfile = adapted.profile;
          metricSources = adapted.metricSources;
          targetRouteSource = "summit_data_engine_verified_route";
          routeDataStatus = "verified";
          selectedTargetRouteIdentityKey = adapted.route.identityKey;
          selectedTargetRouteName = adapted.route.name;
        } else {
          if (input.targetRouteIdentityKey) {
            timings.total = Math.round(performance.now() - startedAt);
            return res.status(422).json({
              error: `Verified facts for ${selectedCanonicalRoute.name} are incomplete.`,
              code: "TARGET_ROUTE_FACTS_UNAVAILABLE",
              selectedRoute: availableVerifiedRoutes.find(
                route => route.identityKey === input.targetRouteIdentityKey,
              ) ?? null,
              routes: availableVerifiedRoutes,
              _meta: process.env.NODE_ENV === "production"
                ? undefined
                : { timingsMs: timings },
            });
          }
          warnings.push(
            `Verified route ${selectedCanonicalRoute.name} lacks required route facts; using an explicitly unverified fallback profile.`,
          );
        }
      } else if (canonicalMountain && canonicalMountain.routes.length === 0) {
        warnings.push(
          `${canonicalMountain.name} is verified, but no fully verified route facts are available; using an explicitly unverified route profile.`,
        );
      } else if (routeSelectionRequired) {
        warnings.push(
          `Several verified routes are available for ${canonicalMountain!.name}; none was selected, so no verified route was silently chosen.`,
        );
      }

      if (!targetProfile) {
        const fallback = await timed("targetRouteProfile", () =>
          dependencies.resolveFallbackProfile(input.targetMountain));
        targetProfile = fallback.profile;
        profileCached = fallback.cached;
        usedAi = fallback.usedAi;
        targetRouteSource = fallback.source;
        metricSources = fallback.metricSources ?? fallbackMetricSources(fallback.source);
        warnings.push(
          fallback.cached
            ? "Target route metrics came from an unverified legacy profile cache."
            : "Target route metrics are AI-estimated because verified and cached route facts were unavailable.",
        );
        if (canonicalMountain) {
          targetProfile = {
            ...targetProfile,
            name: canonicalMountain.name,
            country: canonicalMountain.country ?? canonicalMountain.region ?? targetProfile.country,
            summitElevation: canonicalMountain.elevationM ?? targetProfile.summitElevation,
          };
          metricSources.name = "summit_data_engine.mountains.verified";
          if (canonicalMountain.country) {
            metricSources.country = "summit_data_engine.mountains.verified";
          }
          if (canonicalMountain.elevationM != null) {
            metricSources.summitElevation = "summit_data_engine.mountains.verified";
          }
        } else {
          targetMountainSource = fallback.source;
        }
      }

      const effectiveProfile: TargetMountainProfile = input.daysOverride
        ? { ...targetProfile, estimatedDays: input.daysOverride }
        : targetProfile;
      if (input.daysOverride) metricSources.estimatedDays = "user_override";

      // Setup screens can resolve the canonical target and route without
      // paying for (or accidentally triggering) local discovery and matching.
      // This is intentionally after route-selection validation and fallback
      // profile resolution so the response remains useful for summaries.
      if (input.resolveOnly || input.profileOnly) {
        timings.total = Math.round(performance.now() - startedAt);
        return res.json({
          resolutionOnly: true,
          targetProfile: effectiveProfile,
          targetRoute: {
            identityKey: selectedTargetRouteIdentityKey,
            name: selectedTargetRouteName,
            status: routeDataStatus,
            factsAvailable: Boolean(selectedCanonicalRoute && targetRouteSource
              === "summit_data_engine_verified_route"),
          },
          targetMountain: canonicalMountain ? {
            id: canonicalMountain.id,
            canonicalSourceKey: canonicalMountain.canonicalSourceKey,
            canonicalName: canonicalMountain.name,
            matchedBy: canonicalMountain.matchedBy,
          } : null,
          availableVerifiedRoutes,
          provenance: {
            targetMountainSource,
            targetRouteSource,
            routeDataStatus,
            selectedTargetRouteIdentityKey,
            selectedTargetRouteName,
            metricSources,
            usedAi,
            aiUsage: { targetProfile: usedAi, localCandidateDiscovery: false, routeSelection: false, narration: false },
          },
          _meta: {
            resolutionOnly: true,
            profileCached,
            daysOverrideApplied: Boolean(input.daysOverride),
            timingsMs: process.env.NODE_ENV === "production" ? undefined : timings,
          },
        });
      }

      const areaKey = `${userLocation.toLowerCase()}|${radiusKm}|${input.expeditionStyle}`;
      const cachedArea = areaCache.get(areaKey);
      let localHills: Hill[];
      let userLat: number;
      let userLng: number;
      let areaCacheHit = false;
      let localQueriedRows = { cachedHills: 0, seededTrails: 0 };
      let discoveryWarnings: string[] = [];
      let discoveryDiagnostics: DiscoveryDiagnostics;
      let canonicalSummitShortlist: Array<Record<string, unknown>> = [];
      let excludedLocalRoutes: Array<Record<string, unknown>> = [];

      if (cachedArea && now() - cachedArea.cachedAt < AREA_CACHE_TTL_MS) {
        localHills = cachedArea.hills;
        userLat = cachedArea.userLat;
        userLng = cachedArea.userLng;
        localQueriedRows = cachedArea.queriedRows;
        discoveryWarnings = [...cachedArea.discoveryWarnings];
        discoveryDiagnostics = { ...cachedArea.discoveryDiagnostics };
        canonicalSummitShortlist = cachedArea.canonicalSummitShortlist;
        excludedLocalRoutes = cachedArea.excludedLocalRoutes;
        warnings.push(...discoveryWarnings);
        areaCacheHit = true;
      } else {
        const coords = await timed("externalGeographicEnrichment", () => geocode(userLocation));
        if (!coords) {
          return res.status(400).json({
            error: `Could not geocode location: "${userLocation}"`,
          });
        }
        userLat = coords.lat;
        userLng = coords.lng;
        const canonicalSummits = await timed("localDatabaseLookup", () =>
          canonicalAreaLookup({ centerLat: userLat, centerLng: userLng, radiusKm, limit: 50 }));
        const normalizeRouteLabel = (value: string) => value.normalize("NFKC").toLowerCase()
          .replace(/[^a-z0-9]+/g, " ").trim();
        const routeOwners = new Map<string, string>();
        for (const summit of canonicalSummits) {
          for (const route of summit.routes) {
            routeOwners.set(normalizeRouteLabel(route.name), summit.canonicalSourceKey);
            for (const alias of route.aliases) {
              routeOwners.set(normalizeRouteLabel(alias), summit.canonicalSourceKey);
            }
          }
        }
        const principalCanonicalSummits = filterCanonicalPrincipalSummits(canonicalSummits);
        const canonicalMountainId = (summit: VerifiedCanonicalMountain) =>
          `sde:mountain:${summit.id}`;
        const canonicalHills = principalCanonicalSummits.flatMap(summit =>
          canonicalSummitToHills(summit, routeOwners));
        // A canonical summit remains the identity authority even when its
        // catalogue has no complete route facts.  Ask the injected terrain
        // estimator for a route-shaped estimate at the canonical coordinate,
        // then restore every identity field from the canonical record.  This
        // deliberately does not turn the estimate into a verified route.
        const routeLessSummits = principalCanonicalSummits.filter(summit =>
          !canonicalHills.some(hill => hill.summitIdentityKey === canonicalMountainId(summit))
          && typeof summit.latitude === "number" && Number.isFinite(summit.latitude)
          && typeof summit.longitude === "number" && Number.isFinite(summit.longitude)
          && typeof summit.elevationM === "number" && Number.isFinite(summit.elevationM));
        const syntheticId = (sourceKey: string): number => {
          const hash = [...sourceKey].reduce(
            (value, character) => ((value * 31) + character.charCodeAt(0)) >>> 0, 2_166_136_261);
          return hash || 1;
        };
        const syntheticPeaks = routeLessSummits.map(summit => ({
          id: syntheticId(summit.canonicalSourceKey),
          lat: summit.latitude as number,
          lng: summit.longitude as number,
          name: summit.name,
          ele: summit.elevationM as number,
        }));
        let estimatedTerrain: Hill[] = [];
        if (syntheticPeaks.length) {
          try {
            // OpenTopoData accepts at most 100 points; the estimator samples
            // five points per summit. Process the full canonical shortlist in
            // deterministic bounded batches rather than truncating it.
            estimatedTerrain = await timed("elevationEnrichment", async () => {
              const routes: Hill[] = [];
              for (let start = 0; start < syntheticPeaks.length; start += 19) {
                routes.push(...await peaksToHills(
                  syntheticPeaks.slice(start, start + 19),
                  userLat,
                  userLng,
                  radiusKm,
                  0,
                ));
              }
              return routes;
            });
          } catch (error) {
            log?.warn?.({ err: error }, "Canonical summit terrain estimation failed");
          }
        }
        const terrainBySyntheticId = new Map(estimatedTerrain.map(hill => [
          hill.summitIdentityKey?.replace(/^osm:node:/, ""),
          hill,
        ]));
        const canonicalTerrainHills: Hill[] = [];
        for (const summit of routeLessSummits) {
          const id = String(syntheticId(summit.canonicalSourceKey));
          const route = terrainBySyntheticId.get(id)
            ?? estimatedTerrain.find(hill => hill.name === summit.name);
          if (!route) continue;
          const summitElevationM = summit.elevationM as number;
          canonicalTerrainHills.push({
            ...route,
            name: summit.name,
            summitName: summit.name,
            routeName: summit.name,
            summitId: summit.canonicalSourceKey,
            summitIdentityKey: canonicalMountainId(summit),
            summitProminenceM: summit.prominenceM,
            summitElevationASL: summitElevationM,
            lat: summit.latitude as number,
            lng: summit.longitude as number,
            routeIdentityKey: `route:terrain:${summit.canonicalSourceKey}`,
            routeId: `route:terrain:${summit.canonicalSourceKey}`,
            entityType: "summit",
            dataSource: "canonical_verified",
        routeDataStatus: "terrain_calculated",
          });
        }
        const canonicalCandidateHills = [...canonicalHills, ...canonicalTerrainHills];
        canonicalSummitShortlist = principalCanonicalSummits.map(summit => ({
          name: summit.name,
          summitElevationASL: summit.elevationM ?? null,
          prominenceM: summit.prominenceM ?? null,
          summitIdentityKey: canonicalMountainId(summit),
          routeCount: summit.routes.length,
          source: "canonical_verified",
          routeAvailable: canonicalCandidateHills.some(hill =>
            hill.summitIdentityKey === canonicalMountainId(summit)),
          skippedReason: canonicalCandidateHills.some(hill =>
            hill.summitIdentityKey === canonicalMountainId(summit))
            ? null
            : "No complete verified route facts or usable terrain estimate are available for this canonical summit.",
        }));
        // Default discovery never begins with generic cached route rows.
        // They are queried only for exclusion diagnostics after summit sources
        // are depleted, and are never promoted to candidates.
        localHills = canonicalCandidateHills;
        localQueriedRows = { cachedHills: 0, seededTrails: 0 };
        const preparedDatabaseHills = dependencies.prepareCandidateHills(
          localHills,
          effectiveProfile.routeDna,
        );
        const compatibleDatabaseHills = preparedDatabaseHills.filter(hill =>
          isDeterministicCandidateCompatible(hill, effectiveProfile));
        const databaseMatch = input.expeditionStyle === "quickest_high_summits"
          ? matchQuickestHighSummits(
            compatibleDatabaseHills,
            effectiveProfile,
            input.difficultyPreference,
          )
          : null;
        discoveryDiagnostics = {
          preparedDatabaseCandidates: compatibleDatabaseHills.length,
          databaseCandidatesFeasible: databaseMatch
            ? databaseMatch.selectedHills.length > 0
            : isDeterministicTargetFeasible(
              compatibleDatabaseHills,
              effectiveProfile,
              input.difficultyPreference,
            ),
          maxAttainableSafeAscent: maxAttainableAscent(compatibleDatabaseHills),
          targetAscentThreshold: effectiveProfile.totalElevationGain * 0.9,
          externalEnrichmentAttempted: false,
          externalPeaksFound: 0,
          externalRoutesAdded: 0,
          externalEnrichmentStatus: "not_needed",
          summitElevationEnrichmentStatus: "not_needed",
          canonicalSummitsFound: principalCanonicalSummits.length,
        };
      }

      let preparedHills = dependencies.prepareCandidateHills(
        localHills,
        effectiveProfile.routeDna,
      );
      const compatiblePreparedHills = preparedHills.filter(hill =>
        isDeterministicCandidateCompatible(hill, effectiveProfile));
      const sufficientBeforeEnrichment = isDeterministicTargetFeasible(
        compatiblePreparedHills,
        effectiveProfile,
        input.difficultyPreference,
      );
      let externalEnrichmentCompleted = false;
      const needsNamedSummitFallback = input.expeditionStyle === "quickest_high_summits"
        && !areaCacheHit
        && !localHills.some(hill => hill.dataSource === "canonical_verified");
      if (
        input.expeditionStyle === "quickest_high_summits"
          ? needsNamedSummitFallback
          : !sufficientBeforeEnrichment
      ) {
        discoveryDiagnostics.externalEnrichmentAttempted = true;
        try {
          const peaks = await timed("externalGeographicEnrichment", () =>
            fetchPeaks(userLat, userLng, radiusKm));
          discoveryDiagnostics.externalPeaksFound = peaks.length;
          if (peaks.length === 0) {
            discoveryDiagnostics.externalEnrichmentStatus = "depleted";
            const warning =
              "Canonical summit routes were unavailable and named OSM summit discovery returned no peaks; summit evidence is depleted and will be retried.";
            discoveryWarnings.push(warning);
            warnings.push(warning);
          } else {
            const externalHills = await timed("elevationEnrichment", () =>
              peaksToHills(peaks, userLat, userLng, radiusKm, 0));
            discoveryDiagnostics.externalRoutesAdded = externalHills.length;
            if (externalHills.length === 0) {
              discoveryDiagnostics.externalEnrichmentStatus = "partial";
              const warning =
                "External OSM peaks were found, but terrain/topographic enrichment produced no usable routes; enrichment is partial and will be retried.";
              discoveryWarnings.push(warning);
              warnings.push(warning);
            } else {
              // Named OSM peaks are the summit fallback. Generic local
              // Ways/trails are never promoted into this pool.
              localHills = [
                ...localHills,
                ...externalHills.map(hill => ({
                  ...hill,
                  dataSource: "osm_overpass" as const,
                  routeDataStatus: "terrain_calculated" as const,
                })),
              ];
              externalEnrichmentCompleted = true;
              discoveryDiagnostics.externalEnrichmentStatus = "complete";
              preparedHills = dependencies.prepareCandidateHills(
                localHills,
                effectiveProfile.routeDna,
              );
              const warning =
                `Canonical summit routes were unavailable; added ${externalHills.length} terrain-calculated named OSM summit candidate${externalHills.length === 1 ? "" : "s"}.`;
              discoveryWarnings.push(warning);
              warnings.push(warning);
            }
          }
        } catch (error) {
          const warning =
            `External hill discovery was unavailable; continuing with ${localHills.length} database route${localHills.length === 1 ? "" : "s"}.`;
          discoveryWarnings.push(warning);
          warnings.push(warning);
          discoveryDiagnostics.externalEnrichmentStatus = "failed";
          log?.warn?.({ err: error }, "External local-hill enrichment failed");
        }
      }

      if (!localHills.length) {
        const excluded = await timed("localDatabaseLookup", () =>
          loadLocalCandidates(userLat, userLng, radiusKm));
        localQueriedRows = excluded.queriedRows;
        discoveryWarnings.push(
          `No usable canonical or named OSM summit routes were found; ${excluded.hills.length} local route row${excluded.hills.length === 1 ? "" : "s"} were excluded because they are not verified summit attachments.`,
        );
        return res.status(404).json({
          error: `Insufficient verified or named summit evidence was found within ${radiusKm} km of ${userLocation}. Try a larger radius.`,
          warnings: [...new Set([...warnings, ...discoveryWarnings])],
        });
      }
      if (!areaCacheHit) {
        const excluded = await timed("localDatabaseLookup", () =>
          loadLocalCandidates(userLat, userLng, radiusKm));
        localQueriedRows = excluded.queriedRows;
        excludedLocalRoutes = excludedLocalRouteDiagnostics(excluded.hills);
      }
      // Failed or partial enrichment is deliberately not promoted into the
      // 30-minute cache. A subsequent request can retry immediately.
      const discoveryEvidenceComplete = ![
        "depleted", "partial", "failed",
      ].includes(discoveryDiagnostics.externalEnrichmentStatus);
      if (
        discoveryEvidenceComplete
        && (
          input.expeditionStyle === "quickest_high_summits"
            ? localHills.length > 0
            : sufficientBeforeEnrichment || externalEnrichmentCompleted
        )
      ) {
        areaCache.set(areaKey, {
          hills: localHills,
          userLat,
          userLng,
          cachedAt: now(),
          queriedRows: localQueriedRows,
          discoveryWarnings,
          discoveryDiagnostics,
          canonicalSummitShortlist,
          excludedLocalRoutes,
        });
      }

      const candidateHills = preparedHills;
      if (!candidateHills.length) {
        return res.status(404).json({
          error: "No safe routes compatible with the target Route DNA were found.",
        });
      }

      // Manual mode deliberately uses the same safety-filtered pool and matcher
      // evidence as automatic mode, but never lets the matcher add objectives.
      const automaticMatch = await timed("deterministicMatching", () =>
        (input.expeditionStyle === "quickest_high_summits"
          ? matchQuickestHighSummits
          : matchCandidates)(candidateHills, effectiveProfile, input.difficultyPreference));
      const requestedRouteKeys = new Set([
        ...input.selectedRouteIdentityKeys,
        ...input.selectedRoutes.map(route => route.routeIdentityKey),
      ]);
      const eligibleSelectionPool = candidateHills.filter(hill =>
        isDeterministicCandidateSuitable(
          hill, effectiveProfile, input.difficultyPreference));
      const selectedManual = manualMode
        ? eligibleSelectionPool.filter(hill =>
          requestedRouteKeys.has(hill.routeIdentityKey ?? hill.routeId ?? ""))
        : automaticMatch.selectedHills;
      if (manualMode) {
        const selectedSummits = new Set<string>();
        for (const hill of selectedManual) {
          const identity = hill.summitIdentityKey ?? hill.summitId ?? hill.name;
          if (selectedSummits.has(identity)) {
            return res.status(422).json({
              error: "Only one route per summit can be selected. Choose a route or replace the existing route.",
              code: "DUPLICATE_SUMMIT_SELECTION",
              summitIdentityKey: identity,
            });
          }
          selectedSummits.add(identity);
        }
        const unknown = [...requestedRouteKeys].filter(key =>
          !eligibleSelectionPool.some(hill => (hill.routeIdentityKey ?? hill.routeId) === key));
        if (unknown.length) {
          return res.status(422).json({
            error: "One or more selected routes are unavailable, unsafe, or outside the eligible summit pool.",
            code: "SELECTED_ROUTE_NOT_ELIGIBLE",
            routeIdentityKeys: unknown,
          });
        }
      }
      const manualGain = selectedManual.reduce((sum, hill) => sum + hill.elevation * hill.repeats, 0);
      const manualDistance = selectedManual.reduce((sum, hill) => sum + (hill.routeDistance ?? 0) * hill.repeats, 0);
      const manualGainRatio = effectiveProfile.totalElevationGain > 0
        ? manualGain / effectiveProfile.totalElevationGain : 0;
      const manualDistanceRatio = effectiveProfile.totalDistance > 0
        ? manualDistance / effectiveProfile.totalDistance : 0;
      const manualGainScore = symmetricMatchPercentage(
        manualGain, effectiveProfile.totalElevationGain) / 100;
      const manualDistanceScore = symmetricMatchPercentage(
        manualDistance, effectiveProfile.totalDistance) / 100;
      const match = manualMode
        ? {
          ...automaticMatch,
          selectedHills: selectedManual,
          deterministicScore: Math.round((manualGainScore + manualDistanceScore) * 50),
          achievedAscent: manualGain,
          achievedDistance: manualDistance,
          targetRatio: manualGainRatio,
          distanceRatio: manualDistanceRatio,
          matchDiagnostics: {
            ...automaticMatch.matchDiagnostics,
            plannedAscent: manualGain,
            plannedDistance: manualDistance,
            ascentRatio: manualGainRatio,
            distanceRatio: manualDistanceRatio,
            withinNormal: Math.abs(manualGainRatio - 1) <= 0.15
              && Math.abs(manualDistanceRatio - 1) <= 0.20,
            withinWidened: Math.abs(manualGainRatio - 1) <= 0.30
              && Math.abs(manualDistanceRatio - 1) <= 0.35,
          },
        }
        : automaticMatch;
       warnings.push(...match.warnings.map(warning => warning
         .replace("Route ascent is advisory in quickest-high-summits mode", "Route ascent is a fit diagnostic in quickest-high-summits mode")
         .replace("ascent and distance are advisory.", "ascent and distance are fit diagnostics.")));
      if (!match.selectedHills.length && !manualMode) {
        return res.status(404).json({
          error: "No safe route combination could be built from the available candidates.",
          warnings,
        });
      }

      const recommendedHills = match.selectedHills;
      const additionalSummit = recommendAdditionalSummit(
        eligibleSelectionPool,
        match,
        effectiveProfile,
        input.difficultyPreference,
      );
      const expedition = buildDeterministicPlan(effectiveProfile, match);
      const summitElevations: Array<number | null> = recommendedHills.map(
        hill => hill.summitElevationASL ?? null,
      );
      const missingIndices = recommendedHills
        .map((hill, index) =>
          hill.summitElevationASL == null && hill.lat != null && hill.lng != null ? index : -1)
        .filter(index => index >= 0);
      if (missingIndices.length > 0) {
        try {
          const elevations = await timed("elevationEnrichment", () =>
            fetchElevations(missingIndices.map(index => ({
              lat: recommendedHills[index].lat!,
              lng: recommendedHills[index].lng!,
            }))));
          const resolvedCount = missingIndices.filter((_, elevationIndex) =>
            typeof elevations[elevationIndex] === "number"
            && Number.isFinite(elevations[elevationIndex])).length;
          missingIndices.forEach((hillIndex, elevationIndex) => {
            summitElevations[hillIndex] = elevations[elevationIndex] ?? null;
          });
          if (resolvedCount === missingIndices.length) {
            discoveryDiagnostics.summitElevationEnrichmentStatus = "complete";
          } else {
            discoveryDiagnostics.summitElevationEnrichmentStatus = "partial";
            areaCache.delete(areaKey);
            warnings.push(
              resolvedCount === 0
                ? "Local summit altitude enrichment returned no usable elevations; enrichment is partial and the area will be retried."
                : "Local summit altitude enrichment returned only some elevations; enrichment is partial and the area will be retried.",
            );
          }
        } catch (error) {
          discoveryDiagnostics.summitElevationEnrichmentStatus = "failed";
          areaCache.delete(areaKey);
          warnings.push("Local summit altitude enrichment was unavailable; ascent matching remains valid.");
          log?.warn?.({ err: error }, "Local summit altitude enrichment failed");
        }
      }

      const physicalScore = dependencies.computePhysicalScore(
        recommendedHills,
        summitElevations,
        effectiveProfile,
        effectiveProfile.estimatedDays === 1 || expedition.days.length >= 2,
      );
      const selectedRouteKeys = new Set(recommendedHills.map(hill => hill.routeIdentityKey));
      const selectedTerrainScores = match.rankedCandidates
        .filter(candidate => selectedRouteKeys.has(candidate.routeIdentityKey))
        .map(candidate => candidate.components.terrainRouteType);
      if (selectedTerrainScores.length) {
        physicalScore.technicalSuitability = Math.round(
          selectedTerrainScores.reduce((sum, score) => sum + score, 0) / selectedTerrainScores.length,
        );
      }
      physicalScore.adventureScore = match.deterministicScore;
      physicalScore.dnaMatchScore = match.deterministicScore;

      const localCandidateSources = [
        ...new Set(candidateHills.map(hill => hill.dataSource ?? "unknown")),
      ];
      const localCandidateRouteDataStatuses = [
        ...new Set(candidateHills.map(hill => hill.routeDataStatus ?? "unknown")),
      ];
      const eligibleManualRoutes = candidateHills
        .filter(hill => isDeterministicCandidateSuitable(
          hill, effectiveProfile, input.difficultyPreference))
        .sort((a, b) =>
          (a.summitName ?? a.name).localeCompare(b.summitName ?? b.name, "en")
          || (a.routeName ?? "").localeCompare(b.routeName ?? "", "en")
          || (a.routeIdentityKey ?? "").localeCompare(b.routeIdentityKey ?? ""));
      const manualSummits = new Map<string, {
        summitName: string;
        summitIdentityKey: string;
        summitElevationASL: number | null;
        routes: Array<Record<string, unknown>>;
      }>();
      for (const hill of eligibleManualRoutes) {
        const identity = hill.summitIdentityKey ?? hill.summitId ?? hill.name;
        const existing = manualSummits.get(identity) ?? {
          summitName: hill.summitName ?? hill.name,
          summitIdentityKey: identity,
          summitElevationASL: hill.summitElevationASL ?? null,
          routes: [],
        };
        existing.routes.push(manualRouteRecord(hill, userLat, userLng));
        manualSummits.set(identity, existing);
      }
      const eligibleSummitPool = [...manualSummits.values()];
      const selectedGainForGradient = recommendedHills.reduce(
        (sum, hill) => sum + hill.elevation * hill.repeats, 0);
      const selectedDistanceForGradient = recommendedHills.reduce(
        (sum, hill) => sum + (hill.routeDistance ?? 0) * hill.repeats, 0);
      const selectedGradient = selectedDistanceForGradient > 0
        ? selectedGainForGradient / (selectedDistanceForGradient * 10) : null;
      const targetGradient = effectiveProfile.totalDistance > 0
        ? effectiveProfile.totalElevationGain / (effectiveProfile.totalDistance * 10) : null;
      const gradientSimilarity = selectedGradient != null && targetGradient != null && targetGradient > 0
        ? Math.round(Math.min(selectedGradient / targetGradient, targetGradient / selectedGradient) * 100)
        : 0;
      const selectedTechnicalScores = recommendedHills
        .map(hill => match.rankedCandidates.find(candidate =>
          candidate.routeIdentityKey === hill.routeIdentityKey)?.components.terrainRouteType)
        .filter((score): score is number => typeof score === "number");
      const selectedCandidateSources = [
        ...new Set(recommendedHills.map(hill => hill.dataSource ?? "unknown")),
      ];
      const selectedCandidateRouteDataStatuses = [
        ...new Set(recommendedHills.map(hill => hill.routeDataStatus ?? "unknown")),
      ];
      if (selectedCandidateRouteDataStatuses.includes("seeded_estimate")) {
        warnings.push(
          "Selected routes include synthetic OSM-derived seeded estimates; these are not verified route facts.",
        );
      }
      timings.total = Math.round(performance.now() - startedAt);
      const shortlistBySummit = new Map<string, Record<string, unknown>>();
      for (const entry of [
        ...canonicalSummitShortlist,
        ...candidateHills.map(hill => ({
          name: hill.name,
          summitElevationASL: hill.summitElevationASL ?? null,
          prominenceM: hill.summitProminenceM ?? null,
          summitIdentityKey: hill.summitIdentityKey ?? null,
          routeIdentityKey: hill.routeIdentityKey ?? null,
          routeName: hill.routeName ?? null,
          routeAvailable: true,
          source: hill.dataSource ?? "unknown",
        })),
      ]) {
        const key = String(entry.summitIdentityKey ?? `${entry.name}:${entry.summitElevationASL}`);
        const existing = shortlistBySummit.get(key);
        if (!existing || (!existing.routeAvailable && entry.routeAvailable)) {
          shortlistBySummit.set(key, { ...existing, ...entry });
        }
      }
      const eligibleSummitShortlist = [...shortlistBySummit.values()].sort((a, b) =>
        (Number(b.summitElevationASL) || 0) - (Number(a.summitElevationASL) || 0)
        || String(a.name).localeCompare(String(b.name), "en"));
      const skippedBySummit = new Map<string, Record<string, unknown>>();
      for (const canonical of canonicalSummitShortlist.filter(entry => !entry.routeAvailable)) {
        skippedBySummit.set(String(canonical.summitIdentityKey), {
          name: canonical.name,
          summitIdentityKey: canonical.summitIdentityKey,
          summitElevationASL: canonical.summitElevationASL ?? null,
          reasons: [canonical.skippedReason],
        });
      }
      for (const hill of candidateHills.filter(hill => !recommendedHills.some(selected =>
        selected.routeIdentityKey === hill.routeIdentityKey))) {
        const ranked = match.rankedCandidates.find(candidate =>
          candidate.routeIdentityKey === hill.routeIdentityKey);
        const key = hill.summitIdentityKey ?? hill.routeIdentityKey ?? hill.name;
        if (!skippedBySummit.has(key)) {
          skippedBySummit.set(key, {
            name: hill.name,
            summitIdentityKey: hill.summitIdentityKey ?? null,
            summitElevationASL: hill.summitElevationASL ?? null,
            reasons: ranked?.eligible
              ? [match.selectedHills.length < effectiveProfile.estimatedDays
                ? "Not needed because a smaller summit combination matched the target route profile."
                : "Not selected after the available-day maximum was reached."]
              : ranked?.rejectionReasons ?? ["No eligible route facts."],
          });
        }
      }
      const skippedHigherSummits = [...skippedBySummit.values()].sort((a, b) =>
        (Number(b.summitElevationASL) || 0) - (Number(a.summitElevationASL) || 0));
      const provenance = {
        expeditionStyle: input.expeditionStyle,
        targetMountainSource,
        targetRouteSource,
        routeDataStatus,
        selectedTargetRouteIdentityKey,
        selectedTargetRouteId: selectedCanonicalRoute?.routeId ?? null,
        targetMountainId: canonicalMountain?.id
          ? `sde:mountain:${canonicalMountain.id}`
          : null,
        selectedTargetRouteName,
        availableVerifiedRoutes,
        routeSelectionRequired,
        localCandidateSources,
        localCandidateRouteDataStatuses,
        selectedCandidateSources,
        selectedCandidateRouteDataStatuses,
        selectedCandidateProvenance: recommendedHills.map(hill => ({
          name: hill.name,
          routeName: hill.routeName ?? null,
          routeIdentityKey: hill.routeIdentityKey,
          dataSource: hill.dataSource ?? "unknown",
          routeDataStatus: hill.routeDataStatus ?? "unknown",
          summitElevationASL: hill.summitElevationASL ?? null,
          routeAscentM: hill.elevation,
          routeDistanceKm: hill.routeDistance ?? null,
          summitIdentityKey: hill.summitIdentityKey ?? null,
        })),
        eligibleSummitShortlist,
        skippedHigherSummits,
        excludedLongTrails: excludedLocalRoutes,
        principalSummitCount: match.selectedHills.length,
        requestedDays: effectiveProfile.estimatedDays,
        targetAscent: match.matchDiagnostics.targetAscent,
        plannedAscent: match.matchDiagnostics.plannedAscent,
        targetDistance: match.matchDiagnostics.targetDistance,
        plannedDistance: match.matchDiagnostics.plannedDistance,
        ascentPercentage: Math.round(match.matchDiagnostics.ascentRatio * 100),
        distancePercentage: Math.round(match.matchDiagnostics.distanceRatio * 100),
        toleranceMode: match.toleranceMode,
        toleranceLimits: match.toleranceLimits,
        selectionReason: match.selectionReason,
        confidence: match.toleranceMode === "normal"
          ? "high"
          : match.toleranceMode === "widened"
            ? "medium"
            : match.toleranceMode === "approximate"
              ? "low"
              : "none",
        // Retained additively for clients that still consume the old name.
        advisoryRatios: { ascent: match.targetRatio, distance: match.distanceRatio },
        localQueriedRows,
        localDiscovery: discoveryDiagnostics,
        matchMethod: match.matchMethod,
        usedAi,
        aiUsage: {
          targetProfile: usedAi,
          localCandidateDiscovery: false,
          routeSelection: false,
          narration: false,
        },
        metricSources,
        rankedCandidateScores: match.rankedCandidates,
        warnings,
        additionalSummit: additionalSummit ? {
          deterministicIdentity: additionalSummit.deterministicIdentity,
          eligibleAlternatives: additionalSummit.eligibleAlternatives,
          current: additionalSummit.current,
          projected: additionalSummit.projected,
          provenance: additionalSummit.provenance,
          scheduleFit: additionalSummit.scheduleFit,
          scheduleAssignments: additionalSummit.scheduleAssignments,
        } : null,
        manualBuilder: manualMode ? {
          eligibleSummitPool,
          selectedRouteIdentityKeys: recommendedHills.map(hill => hill.routeIdentityKey ?? hill.routeId),
          targetDna: {
            elevationGainM: effectiveProfile.totalElevationGain,
            distanceKm: effectiveProfile.totalDistance,
            averageGradientPercent: effectiveProfile.totalDistance > 0
              ? Math.round(effectiveProfile.totalElevationGain / (effectiveProfile.totalDistance * 10) * 100) / 100
              : null,
            technicalCharacter: effectiveProfile.technicalGrade,
            routeDna: effectiveProfile.routeDna,
          },
          liveDna: {
            combinedGainM: manualGain,
            combinedDistanceKm: manualDistance,
            gainMatchPercentage: Math.round(manualGainScore * 100),
            distanceMatchPercentage: Math.round(manualDistanceScore * 100),
            overallScore: match.deterministicScore,
            estimatedAverageGradientPercent: selectedGradient != null
              ? Math.round(selectedGradient * 100) / 100 : null,
            gradientSimilarityPercentage: gradientSimilarity,
            technicalSuitabilityPercentage: selectedTechnicalScores.length
              ? Math.round(selectedTechnicalScores.reduce((sum, score) => sum + score, 0)
                / selectedTechnicalScores.length) : 0,
            remainingGainM: effectiveProfile.totalElevationGain - manualGain,
            remainingDistanceKm: effectiveProfile.totalDistance - manualDistance,
            range: match.matchDiagnostics.withinNormal ? "within"
              : match.matchDiagnostics.withinWidened ? "within_widened" : manualGainRatio < 1 || manualDistanceRatio < 1 ? "below" : "above",
          },
          suggestion: additionalSummit ? {
            ...additionalSummit,
            recommendedSummit: additionalSummit.candidate,
            projectedTotals: additionalSummit.projected,
            requiresConfirmation: true,
          } : null,
        } : undefined,
      };

      if (process.env.NODE_ENV !== "production") {
        log?.info?.({
          timingsMs: timings,
          targetMountainSource,
          targetRouteSource,
          localCandidateSources,
          matchMethod: match.matchMethod,
          usedAi,
        }, "Virtual expedition provenance");
      }

      const result = {
        targetProfile: effectiveProfile,
        expedition,
        recommendedHills,
        improveYourMatch: additionalSummit ? {
          ...additionalSummit,
          recommendedSummit: additionalSummit.candidate,
        } : null,
        alternatives: expedition.alternatives,
        adventureScore: match.deterministicScore,
        dnaMatchScore: match.deterministicScore,
        simulationScore: physicalScore.overall,
        scoreBreakdown: physicalScore,
        provenance,
        manualBuilder: manualMode ? provenance.manualBuilder : undefined,
        // Top-level aliases keep the builder usable by clients that do not
        // retain the nested manualBuilder object between selection changes.
        eligibleSummitPool: manualMode ? eligibleSummitPool : undefined,
        targetDna: manualMode ? provenance.manualBuilder?.targetDna : undefined,
        suggestNextSummit: manualMode ? provenance.manualBuilder?.suggestion : undefined,
        _meta: {
          profileCached,
          areaCacheHit,
          usingAiExpedition: false,
          daysOverrideApplied: Boolean(input.daysOverride),
          expeditionStyle: input.expeditionStyle,
          hillsAvailable: candidateHills.length,
          timingsMs: process.env.NODE_ENV === "production" ? undefined : timings,
        },
      };
      return res.json(dependencies.transformResult ? dependencies.transformResult(result) : result);
    } catch (error) {
      timings.total = Math.round(performance.now() - startedAt);
      if (parsingRequest && error instanceof z.ZodError) {
        return res.status(400).json({ error: "Please check your expedition search details.", code: "INVALID_EXPEDITION_INPUT" });
      }
      // Provider errors can contain credentials, request content or coordinates.
      // Keep a useful failure event without serializing the raw error or input.
      log?.error?.({ code: "VIRTUAL_EXPEDITION_FAILED", timingsMs: timings }, "virtual-expedition failed");
      return res.status(500).json({ error: "Your expedition could not be prepared. Please retry.", code: "VIRTUAL_EXPEDITION_FAILED" });
    }
  };
}