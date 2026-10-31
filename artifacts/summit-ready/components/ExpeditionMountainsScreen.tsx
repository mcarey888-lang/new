/**
 * Expedition Mountains — Mountain Bundle Discovery + Outdoor Progress Tracker
 *
 * Browse-first design: custom search at top, curated bundles below.
 * No onboarding required — works for any user regardless of mode.
 *
 * Free tier: 3 curated bundles always accessible.
 * Premium: all bundles + unlimited custom search.
 */

import {
  Mountain, Search, MapPin, ChevronRight, Lock,
  ArrowLeft, RefreshCw, CheckCircle, Plus, Compass,
  ChevronDown, ChevronUp, Info, AlertTriangle, Star,
  SlidersHorizontal, LayoutGrid, LayoutList, Globe, Clock, Play,
} from "lucide-react-native";
import { VirtualMountainCard } from "@/components/VirtualMountainCard";
import { ExpeditionDayCount } from "@/components/ExpeditionDayCount";
import { ExpeditionEditionBadge } from "@/components/ExpeditionEditionBadge";
import { ManualDnaHeader } from "@/components/ManualDnaHeader";
import { ExpoMountainArtworkImage as ExpoImage } from "@/components/MountainArtworkImage";
import { LinearGradient } from "expo-linear-gradient";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "@clerk/expo";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import Animated, { FadeInDown, FadeIn } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useApp } from "@/context/AppContext";
import { useSubscription } from "@/lib/revenuecat";
import { T } from "@/constants/theme";
import { BASECAMP, EXPLORE, SP, TYPE, SURFACE, RADIUS } from "@/constants/tokens";
import { SREyebrow, SRPanel, SRSectionHeader, SRStatusPill } from "@/components/ui";
import { ProgressRing } from "@/components/ProgressRing";
import { useScreenView } from "@/lib/analytics";
import { ChallengeDetailSheet, stripSuffix } from "@/components/ChallengeDetailSheet";
import { VIRTUAL_BUNDLES, FREE_BUNDLE_IDS, type VirtualBundle } from "@/data/virtualBundles";
import type {
  NearbyHill, SimulationScoreBreakdown, TargetMountain, VirtualExpeditionProvenance,
} from "@/context/AppContext";
import {
  VerifiedRouteChooser,
  type VerifiedTargetRouteChoice,
} from "@/components/VerifiedRouteChooser";
import {
  VerifiedMountainChooser,
  type VerifiedMountainChoice,
} from "@/components/VerifiedMountainChooser";
import {
  calculateManualDna, canShowManualChoices, requiresExtraDay, hydrateManualSnapshot,
  normalizeManualTechnicalTarget,
  buildManualSaveSnapshot,
  CUSTOM_EXPEDITION_LABELS,
  dispatchCreationChoice,
  applySelectionChange,
  assignObjectiveDay,
  confirmSuggestionFlow,
  confirmExtraDayFlow,
} from "@/utils/manualExpedition";
import { appendApprovedImageRevision, hasApprovedMountainImage, mountainImageUri } from "@/utils/mountainImage";
import { approvedExpeditionArtwork } from "@/utils/expeditionArtwork";
import { resolveApprovedMatterhornArtwork } from "@/utils/artworkResolver";
import { mountainSuggestions } from "@/constants/mountains";
import {
  signatureStageToNearbyHill,
  signatureChallengeTarget,
} from "@/utils/signatureExpedition";
import { createReadinessInput } from "@/utils/readinessAdapter";
import { projectExpeditionReadiness } from "@/utils/expeditionReadinessProjection";
import { validateExpeditionResultContract } from "@/utils/expeditionResultContract";
import { fetchExpeditionResponse } from "@/utils/expeditionRequest";
import { activityApiBase as API_BASE } from "@/utils/activityAudience";
import { fetchActiveExpeditionCatalogue, type ExpeditionCatalogueItem } from "@/utils/expeditionCatalogue";


// ── Region data ────────────────────────────────────────────────────────────────

const FILTER_REGIONS = [
  { name: "All Regions" },
  { name: "Lake District" },
  { name: "Snowdonia" },
  { name: "Scotland" },
  { name: "Peak District" },
  { name: "Yorkshire Dales" },
  { name: "Dartmoor" },
];

const BROWSE_REGIONS = [
  { name: "Lake District", slug: "Helvellyn",    expeditions: 24, challengeId: "SIG052" },
  { name: "Snowdonia",     slug: "Snowdon",       expeditions: 18, challengeId: "SIG053" },
  { name: "Scotland",      slug: "Ben Nevis",     expeditions: 22, challengeId: "SIG051" },
  { name: "Peak District", slug: "Kinder Scout",  expeditions: 16, challengeId: "SIG060" },
];

function bundleMatchesRegion(bundle: VirtualBundle, region: string): boolean {
  if (region === "All Regions") return true;
  if (region === "Scotland") return bundle.regionCountry === "Scotland";
  return bundle.regionDisplay === region;
}

function challengeMatchesRegion(regions: string | null, region: string): boolean {
  if (region === "All Regions") return true;
  if (!regions) return false;
  const r = regions.toLowerCase();
  if (region === "Scotland")      return r.includes("scotland") || r.includes("highland") || r.includes("cairngorm");
  if (region === "Snowdonia")     return r.includes("snowdonia") || r.includes("eryri") || r.includes("snowdon");
  if (region === "Lake District") return r.includes("lake district") || r.includes("cumbria");
  if (region === "Peak District") return r.includes("peak district") || r.includes("derbyshire");
  return r.includes(region.toLowerCase());
}

// ── Types ──────────────────────────────────────────────────────────────────────

interface ExpeditionResult {
  resolutionOnly?: boolean;
  routeSelectionRequired?: boolean;
  targetProfile:    TargetMountain & { notes?: string | null };
  recommendedHills: NearbyHill[];
  simulationScore:  number;
  adventureScore?:  number;
  dnaMatchScore?:   number;
  scoreBreakdown:   SimulationScoreBreakdown;
  provenance?: VirtualExpeditionProvenance;
  expedition?: {
    title: string; concept: string;
    days: Array<{ label: string; title: string; focus: string; routes: Array<{ name: string; routeIdentityKey?: string; routeId?: string; routeName?: string; why: string }> }>;
    alternatives: Record<string, string[]>;
    adventureScore: number; dnaMatchScore: number; dnaMatchNotes: string;
  } | null;
  /** Optional server-provided improvement suggestion (older API responses omit it). */
  improveYourMatch?: ImproveYourMatch | null;
  manualBuilder?: ManualBuilder | null;
  eligibleSummitPool?: ManualSummitGroup[];
  targetDna?: ManualBuilder["targetDna"];
  suggestNextSummit?: ManualBuilder["suggestion"];
}

interface ManualRoute {
  summitName: string;
  summitIdentityKey: string;
  summitId?: string | null;
  summitElevationASL?: number | null;
  routeName?: string | null;
  routeIdentityKey: string;
  routeId?: string | null;
  routeGainM: number;
  routeDistanceKm?: number | null;
  estimatedAverageGradientPercent?: number | null;
  gradientIsEstimated?: boolean;
  difficulty?: string | null;
  technicalCharacter?: string | null;
  provenance?: { dataSource?: string; routeDataStatus?: string; confidence?: string };
  distanceFromSearchLocationKm?: number | null;
}
interface ManualSummitGroup {
  summitName: string;
  summitIdentityKey: string;
  summitElevationASL?: number | null;
  routes: ManualRoute[];
}
interface ManualBuilder {
  eligibleSummitPool: ManualSummitGroup[];
  selectedRouteIdentityKeys: string[];
  targetDna: {
    elevationGainM: number; distanceKm: number;
    averageGradientPercent?: number | null; technicalCharacter?: string | null;
  };
  liveDna: {
    combinedGainM: number; combinedDistanceKm: number;
    gainMatchPercentage: number; distanceMatchPercentage: number;
    overallScore: number; estimatedAverageGradientPercent?: number | null;
    gradientSimilarityPercentage: number; technicalSuitabilityPercentage: number;
    remainingGainM: number; remainingDistanceKm: number; range: string;
  };
  suggestion?: { recommendedSummit?: NearbyHill; projectedTotals?: { gain?: number; distance?: number }; requiresConfirmation?: boolean; eligibleAlternatives?: NearbyHill[] } | null;
}

interface ImproveYourMatch {
  recommendedSummit?: NearbyHill;
  current?: { gain?: number; distance?: number; gainRatio?: number; distanceRatio?: number };
  projected?: { gain?: number; distance?: number; gainRatio?: number; distanceRatio?: number };
  provenance?: {
    dataSource?: string;
    routeDataStatus?: string;
    confidence?: string;
    [key: string]: unknown;
  };
  scheduleFit?: {
    fitsExistingSchedule?: boolean;
    assessment?: string;
    additionalDayRecommended?: boolean;
    assignments?: ScheduleAssignment[];
  };
  scheduleAssignments?: ScheduleAssignment[];
  eligibleAlternatives?: NearbyHill[];
}

interface ScheduleAssignment {
  day: number;
  summitName: string;
  summitIdentityKey?: string;
  routeIdentityKey?: string | null;
  routeName?: string | null;
  gain: number;
  distance?: number | null;
  dataSource?: string | null;
  routeDataStatus?: string | null;
  relationship?: "continuous_combined_route" | "separate_objective";
  confidence?: string;
  reason?: string;
  transitionConsideration?: string;
}

function hillGain(hill: NearbyHill): number {
  return hill.totalElevation || (hill.elevation * Math.max(1, hill.repeats || 1));
}
function hillDistance(hill: NearbyHill): number {
  return hill.routeDistance ?? hill.distance * Math.max(1, hill.repeats || 1);
}
function plannedTotals(hills: NearbyHill[]) {
  return hills.reduce((totals, hill) => ({
    gain: totals.gain + hillGain(hill),
    distance: totals.distance + hillDistance(hill),
  }), { gain: 0, distance: 0 });
}
function matchPercent(gain: number, distance: number, target: TargetMountain): number {
  const axisMatch = (actual: number, targetValue: number) =>
    actual > 0 && targetValue > 0 ? Math.min(actual, targetValue) / Math.max(actual, targetValue) : 0;
  return Math.round(((axisMatch(gain, target.totalElevationGain)
    + axisMatch(distance, target.totalDistance)) / 2) * 100);
}

function summitLabel(hill: NearbyHill): string {
  return hill.summitName ?? hill.name;
}
function routeLabel(hill: NearbyHill): string {
  const route = hill.routeName ?? hill.name;
  return route && route !== summitLabel(hill) ? route : "";
}
function summitIdentity(hill: NearbyHill): string {
  return hill.summitIdentityKey ?? hill.canonicalParentIdentityKey ?? hill.summitId ?? summitLabel(hill).trim().toLowerCase();
}
function routeTechnicalSuitability(route: ManualRoute, targetCharacter?: string | null): number {
  const text = `${route.technicalCharacter ?? ""} ${route.difficulty ?? ""}`.toLowerCase();
  const target = (targetCharacter ?? "").toLowerCase();
  const level = text.includes("alpine") || text.includes("technical") ? 5
    : text.includes("scramble") || text.includes("hard") || text.includes("exposed") ? 4
      : text.includes("moderate") ? 3 : 2;
  const targetLevel = target.includes("alpine") || target.includes("technical") ? 5
    : target.includes("scramble") || target.includes("hard") ? 4
      : target.includes("moderate") ? 3 : 2;
  return Math.round((1 - Math.abs(level - targetLevel) / 5) * 100);
}
function assignmentText(assignments: ScheduleAssignment[]): string {
  const grouped = new Map<number, ScheduleAssignment[]>();
  assignments.forEach(item => grouped.set(item.day, [...(grouped.get(item.day) ?? []), item]));
  return [...grouped.entries()].sort((a, b) => a[0] - b[0]).map(([day, items]) => {
    const lines = items.map(item => {
      const route = item.routeName && item.routeName !== item.summitName ? ` via ${item.routeName}` : "";
      const provenance = [item.dataSource, item.routeDataStatus].filter(Boolean).join(" / ") || "provenance unavailable";
      const relationship = item.relationship === "continuous_combined_route" ? "continuous combined route" : "separate objective";
      return `• ${item.summitName}${route} — +${item.gain.toLocaleString()}m / ${item.distance == null ? "distance unavailable" : `${item.distance.toFixed(1)}km`} · ${provenance} · ${relationship} · ${item.confidence ?? "unknown"} confidence\n  ${item.reason ?? "No scheduling reason provided."}${item.transitionConsideration ? ` ${item.transitionConsideration}` : ""}`;
    });
    return `Day ${day}\n${lines.join("\n")}`;
  }).join("\n\n");
}

interface PendingExpeditionRequest {
  mountain: string;
  region: string;
  radius: number;
  daysOverride?: number;
  includeSignatureChallenge: boolean;
  targetRouteIdentityKey?: string;
  targetCountry?: string;
  targetRegion?: string;
  mode?: "automatic" | "manual";
  selectedRouteIdentityKeys?: string[];
  resolveOnly?: boolean;
}

interface SigStage {
  stageOrder: number;
  routeKey: string | null;
  routeName: string;
  catalogueMountain?: {
    id: string;
    name: string;
    latitude: number;
    longitude: number;
    elevationM?: number | null;
  } | null;
  region: string | null;
  distanceKm: number | null;
  ascentM: number | null;
  estimatedHours: number | null;
  difficulty: string | null;
  dnaContribution: string | null;
  whySelected: string | null;
}

interface SigChallenge {
  challengeId: string;
  challengeName: string;
  targetMountainName: string;
  targetRoute: string | null;
  recommendedDays: number;
  dnaMatchScore: number | null;
  adventureScore: number | null;
  totalAscentM: number | null;
  totalDistanceKm: number | null;
  estimatedHours: number | null;
  difficulty: string | null;
  routeDnaFocus: string | null;
  summary: string | null;
  regions: string | null;
  featured: boolean;
  stages: SigStage[];
  limitations: string[];
}

/**
 * Convert a stored artwork path (/api/artwork/image/…) to a fully-qualified URL.
 * API_BASE ends with "/api"; stored paths already start with "/api/", so strip
 * the trailing segment to avoid doubling the prefix.
 */
/** Normalise a mountain name to its slug (matches the API's toMountainSlug). */
function toMountainSlug(name: string): string {
  return name.toLowerCase()
    .replace(/[àáâãäå]/g, "a").replace(/[èéêë]/g, "e")
    .replace(/[ìíîï]/g, "i").replace(/[òóôõöø]/g, "o")
    .replace(/[ùúûü]/g, "u").replace(/[ñ]/g, "n")
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
}

type ViewMode = "browse" | "results" | "progress";

// ── Helpers ────────────────────────────────────────────────────────────────────

function diffColor(d: string) {
  if (d === "Easy")     return T.green;
  if (d === "Moderate") return T.blue;
  if (d === "Hard")     return T.orange;
  return "#FF4444";
}
function scoreColor(s: number) {
  if (s >= 80) return T.green;
  if (s >= 60) return T.blue;
  if (s >= 40) return T.orange;
  return T.red;
}
function scoreLabel(s: number) {
  if (s >= 80) return "Excellent match";
  if (s >= 60) return "Good match";
  if (s >= 40) return "Partial match";
  return "Early stages";
}

// ── Main screen ────────────────────────────────────────────────────────────────

export default function ExpeditionMountainsScreen() {
  useScreenView("virtual_tab");
  const insets = useSafeAreaInsets();
  const {
    activeExpedition,
    activeExpeditionId,
    patchExpedition,
    startExpedition,
    summitGoal,
    sessions,
    exploreHikes,
    logExploreHike,
    trainingPlan,
    shellMode,
  } = useApp();
  const { access, canAccessExpedition } = useSubscription();
  const isSubscribed = access.fullExpeditions;
  const { userId, getToken } = useAuth();
  const readinessInput = useMemo(
    () => access.training && userId && summitGoal
      ? createReadinessInput(
        userId,
        new Date().toISOString(),
        summitGoal,
        sessions,
        exploreHikes,
        trainingPlan,
      )
      : null,
    [access.training, userId, summitGoal, sessions, exploreHikes, trainingPlan],
  );

  // view state
  const [view, setView] = useState<ViewMode>("browse");
  const [results, setResults] = useState<ExpeditionResult | null>(null);
  const [improvementDismissed, setImprovementDismissed] = useState(false);
  const [alternativeOpen, setAlternativeOpen] = useState(false);
  const [activeBundle, setActiveBundle] = useState<VirtualBundle | null>(null);
  const [activeSearch, setActiveSearch] = useState<{ mountain: string; region: string } | null>(null);

  // search inputs
  const [searchMountain, setSearchMountain] = useState("");
  const [searchRegion, setSearchRegion] = useState("");
  const [showMountainSuggestions, setShowMountainSuggestions] = useState(false);

  // ── Customisation state ──────────────────────────────────────────────────────
  /** Radius in km for the hill search — shown as chips in both browse + results. */
  const [searchRadius, setSearchRadius] = useState<number>(30);
  /** Override the mountain's natural day count (null = use mountain's default). */
  const [customDays, setCustomDays] = useState<number | null>(null);
  const [customDayInputValid, setCustomDayInputValid] = useState(true);
  /** Whether the customise panel is expanded in the results view. */
  const [customOpen, setCustomOpen] = useState(false);
  /** Editable location shown inside the results customise panel. */
  const [customLocation, setCustomLocation] = useState("");

  // fetch state
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [failedRequest, setFailedRequest] = useState<PendingExpeditionRequest | null>(null);
  const expeditionRequestRef = useRef<AbortController | null>(null);
  useEffect(() => () => {
    expeditionRequestRef.current?.abort();
    expeditionRequestRef.current = null;
  }, []);
  const [routeChoices, setRouteChoices] = useState<VerifiedTargetRouteChoice[]>([]);
  const [routeChooserOpen, setRouteChooserOpen] = useState<boolean>(false);
  const [pendingRouteRequest, setPendingRouteRequest] = useState<PendingExpeditionRequest | null>(null);
  const [mountainChoices, setMountainChoices] = useState<VerifiedMountainChoice[]>([]);
  const [mountainChooserOpen, setMountainChooserOpen] = useState<boolean>(false);
  const [manualSelectedKeys, setManualSelectedKeys] = useState<string[]>([]);
  const [manualDayAssignments, setManualDayAssignments] = useState<Record<string, number>>({});
  const [manualSearch, setManualSearch] = useState("");
  const [manualFilter, setManualFilter] = useState<"all" | "verified">("all");
  const [manualSuggestedKey, setManualSuggestedKey] = useState<string | null>(null);

  // score accordion
  const [scoreOpen, setScoreOpen] = useState(false);

  // log hike modal (progress view)
  const [logModal, setLogModal] = useState(false);
  const [logElev, setLogElev] = useState("");
  const [logDist, setLogDist] = useState("");
  const [logSaving, setLogSaving] = useState(false);
  const [logSuccess, setLogSuccess] = useState(false);
  const logTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // upsell nudge
  const [upsellVisible, setUpsellVisible] = useState(false);

  // grid / list toggle (visual state — single-column list is default)
  const [gridView, setGridView] = useState(false);

  // custom search expand/collapse
  const [customSearchOpen, setCustomSearchOpen] = useState(false);
  const [creationChoice, setCreationChoice] = useState<"automatic" | "manual" | null>(null);
  const [setupResolved, setSetupResolved] = useState(false);

  // region filter pill — can be pre-set by navigation param
  const [selectedRegion, setSelectedRegion] = useState("All Regions");

  // signature challenge (loaded alongside expedition results)
  const [sigChallenge, setSigChallenge] = useState<SigChallenge | null>(null);
  const [sigLoading, setSigLoading] = useState(false);
  const [sigExpanded, setSigExpanded] = useState(false);

  // All active expeditions; Featured is a badge, not a visibility requirement.
  const [featuredList, setFeaturedList] = useState<ExpeditionCatalogueItem[]>([]);
  const [catalogueLoading, setCatalogueLoading] = useState(true);
  const [catalogueError, setCatalogueError] = useState<string | null>(null);
  const [catalogueReload, setCatalogueReload] = useState(0);
  const [selectedFeaturedId, setSelectedFeaturedId] = useState<string | null>(null);
  const browseScrollRef = useRef<any>(null);
  const cardMountain = activeExpedition?.targetMountain?.name;
  const cardChallengeId = activeExpedition?.challengeId;
  const cardArtworkKey = `${cardChallengeId ?? ""}|${cardMountain ?? ""}`;
  const [activeCardArtwork, setActiveCardArtwork] = useState<{ key: string; uri: string | null } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const key = `${cardChallengeId ?? ""}|${cardMountain ?? ""}`;
    setActiveCardArtwork(null);
    if (!cardMountain) return () => controller.abort();
    void (async () => {
      let uri: string | null = null;
      if (!uri && cardChallengeId) {
        try {
          const response = await fetch(`${API_BASE}/sx/challenges/${encodeURIComponent(cardChallengeId)}`, {
            signal: controller.signal,
          });
          if (response.ok) {
            const data = await response.json();
            const challenge = data.challenge ?? data;
            uri = approvedExpeditionArtwork(challenge, "card", API_BASE);
          }
        } catch {
          // Retain the designed gradient if the approved challenge lookup fails.
        }
      }
      if (!uri) uri = (await resolveApprovedMatterhornArtwork(cardMountain))?.uri ?? null;
      if (!uri && hasApprovedMountainImage(cardMountain)) {
        uri = mountainImageUri(cardMountain, { width: 800, height: 300 });
      }
      if (!controller.signal.aborted) setActiveCardArtwork({ key, uri });
    })();
    return () => controller.abort();
  }, [cardChallengeId, cardMountain]);

  // ── Auto-start from URL param (e.g. navigated here from base-camp) ────────────
  const { startMountain, region: regionParam } = useLocalSearchParams<{ startMountain?: string; region?: string }>();
  useEffect(() => {
    if (startMountain) {
      setSearchMountain(startMountain);
      void fetchExpedition(startMountain, regionParam ?? activeExpedition?.location ?? "United Kingdom", searchRadius);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startMountain]);

  // Pre-select region pill when navigated from Base Camp
  useEffect(() => {
    if (regionParam) setSelectedRegion(regionParam);
  }, [regionParam]);

  // Refresh on return too, so newly activated admin records are discoverable.
  useFocusEffect(React.useCallback(() => {
    let current = true;
    const controller = new AbortController();
    setCatalogueLoading(true);
    setCatalogueError(null);
    fetchActiveExpeditionCatalogue(API_BASE, controller.signal)
      .then(items => { if (current) setFeaturedList(items); })
      .catch(error => { if (current) setCatalogueError(error instanceof Error ? error.message : "Could not load expeditions."); })
      .finally(() => { if (current) setCatalogueLoading(false); });
    return () => { current = false; controller.abort(); };
  }, [catalogueReload]));

  const topPad = Platform.OS === "web" ? 56 : insets.top + 16;
  const botPad = Platform.OS === "web" ? 120 : insets.bottom + 100;

  const isExpeditionActive = !!activeExpedition;
  // One normalized target character is shared by the live builder and save path.
  const normalizedManualTechnicalTarget = normalizeManualTechnicalTarget(
    results?.manualBuilder?.targetDna?.technicalCharacter
      ?? results?.targetDna?.technicalCharacter
      ?? results?.targetProfile.difficulty,
  );
  const matchingMountains = mountainSuggestions(searchMountain);

  function updateSearchMountain(value: string) {
    setSearchMountain(value);
    setShowMountainSuggestions(true);
    setSetupResolved(false);
    setCreationChoice(null);
  }

  function selectSearchMountain(value: string) {
    setSearchMountain(value);
    setShowMountainSuggestions(false);
    setSetupResolved(false);
    setCreationChoice(null);
  }

  // ── Fetch expedition ─────────────────────────────────────────────────────────
  async function fetchExpedition(
    mountain:     string,
    region:       string,
    radius        = searchRadius,
    daysOverride?: number,
    includeSignatureChallenge = false,
    targetRouteIdentityKey?: string,
    targetCountry?: string,
    targetRegion?: string,
    mode: "automatic" | "manual" = "automatic",
    selectedRouteIdentityKeys: string[] = [],
    resolveOnly = false,
  ) {
    expeditionRequestRef.current?.abort();
    const controller = new AbortController();
    expeditionRequestRef.current = controller;
    let request: PendingExpeditionRequest | undefined;
    setLoading(true);
    setFetchError(null);
    setFailedRequest(null);
    // Retain the resolved target/route until a replacement succeeds.
    if (resolveOnly) setResults(null);
    if (!includeSignatureChallenge) {
      setSigChallenge(null);
      setSigLoading(false);
      setSigExpanded(false);
    }
    try {
      const requestedMountain = mountain.trim().toLowerCase();
      const activeMountainNames = [
        activeExpedition?.challengeName,
        activeExpedition?.targetMountainName,
        activeExpedition?.targetMountain?.name,
      ].filter((name): name is string => !!name).map(name => name.trim().toLowerCase());
      const activeRouteKey = activeMountainNames.includes(requestedMountain)
        ? activeExpedition?.virtualExpeditionProvenance?.selectedTargetRouteIdentityKey ?? undefined
        : undefined;
      const currentResultRouteKey =
        results?.targetProfile.name.trim().toLowerCase() === requestedMountain
          ? results.provenance?.selectedTargetRouteIdentityKey ?? undefined
          : undefined;
      const persistedRouteKey = activeRouteKey ?? currentResultRouteKey;
      request = {
        mountain,
        region,
        radius,
        ...(daysOverride ? { daysOverride } : {}),
        includeSignatureChallenge,
        ...(targetRouteIdentityKey ?? persistedRouteKey
          ? { targetRouteIdentityKey: targetRouteIdentityKey ?? persistedRouteKey }
          : {}),
        ...(targetCountry ? { targetCountry } : {}),
        ...(targetRegion ? { targetRegion } : {}),
        mode,
        selectedRouteIdentityKeys,
        resolveOnly,
      };
      const res = await fetchExpeditionResponse(`${API_BASE}/virtual-expedition`, {
          targetMountain: mountain,
          userLocation:   region,
          radius,
          ...(daysOverride ? { daysOverride } : {}),
          requireVerifiedRouteSelection: true,
          ...(request.targetRouteIdentityKey
            ? { targetRouteIdentityKey: request.targetRouteIdentityKey }
            : {}),
          ...(request.targetCountry ? { targetCountry: request.targetCountry } : {}),
          ...(request.targetRegion ? { targetRegion: request.targetRegion } : {}),
          mode,
          ...(selectedRouteIdentityKeys.length ? { selectedRouteIdentityKeys } : {}),
          resolveOnly,
      }, controller.signal, 90_000, fetch, async () => {
        if (!userId) return null;
        return getToken({ skipCache: true });
      });
      if (expeditionRequestRef.current !== controller || controller.signal.aborted) return;
      const body = res.body as unknown as ExpeditionResult & {
        error?: string;
        code?: string;
        routes?: VerifiedTargetRouteChoice[];
        candidates?: VerifiedMountainChoice[];
      };
      if (
        res.status === 409
        && body.code === "AMBIGUOUS_MOUNTAIN"
        && Array.isArray(body.candidates)
        && body.candidates.length > 0
      ) {
        setMountainChoices(body.candidates);
        setPendingRouteRequest(request);
        setMountainChooserOpen(true);
        return;
      }
      if (
        res.status === 409
        && body.code === "TARGET_ROUTE_SELECTION_REQUIRED"
        && Array.isArray(body.routes)
        && body.routes.length > 0
      ) {
        setRouteChoices(body.routes);
        setPendingRouteRequest(request);
        setRouteChooserOpen(true);
        return;
      }
      if (!res.ok) {
        if (res.status === 401) throw new Error("Your sign-in has expired. Please sign in again before building an expedition.");
        if (res.status === 403) throw new Error("This expedition needs an active membership. If you have already paid, use Restore purchases and check that access is confirmed before trying again.");
        throw new Error(body.error ?? `Server error ${res.status}`);
      }
      validateExpeditionResultContract(body, { resolveOnly, mode });
      setRouteChooserOpen(false);
      setRouteChoices([]);
      setPendingRouteRequest(null);
      setMountainChooserOpen(false);
      setMountainChoices([]);
       setResults({ ...body, resolutionOnly: resolveOnly });
       if (resolveOnly) {
         setSetupResolved(true);
         setCreationChoice(null);
       }
       if (mode === "manual") {
         const suggestion = body.manualBuilder?.suggestion ?? body.suggestNextSummit;
         setManualSuggestedKey(
           suggestion?.recommendedSummit?.routeIdentityKey
           ?? suggestion?.recommendedSummit?.routeId
           ?? null,
         );
       }
      setImprovementDismissed(false);
      setAlternativeOpen(false);
      if (includeSignatureChallenge) {
        void fetchSigChallenge(mountain); // non-blocking — curated bundles only
      }
      setView("results");
    } catch (err) {
      if (expeditionRequestRef.current !== controller || controller.signal.aborted) return;
      if (request) setFailedRequest(request);
      setFetchError(err instanceof TypeError
        ? "Couldn’t reach the expedition service. Check your connection and retry; your choices have been kept."
        : err instanceof Error ? err.message : "Couldn't load expedition data.");
    } finally {
      if (expeditionRequestRef.current === controller) {
        expeditionRequestRef.current = null;
        setLoading(false);
      }
    }
  }

  // ── Fetch signature challenge ────────────────────────────────────────────────
  async function fetchSigChallenge(mountainName: string) {
    setSigChallenge(null);
    setSigLoading(true);
    setSigExpanded(false);
    try {
      const slug = toMountainSlug(mountainName);
      const res = await fetch(`${API_BASE}/sx/challenges/for-mountain/${slug}`);
      if (!res.ok) return;
      const body = await res.json() as { challenges: SigChallenge[] };
      if (body.challenges && body.challenges.length > 0) {
        const sorted = [...body.challenges].sort((a, b) => {
          if (a.featured && !b.featured) return -1;
          if (b.featured && !a.featured) return 1;
          return (b.adventureScore ?? 0) - (a.adventureScore ?? 0);
        });
        setSigChallenge(sorted[0] ?? null);
      }
    } catch {
      // fail silently — signature challenge is an enhancement, not required
    } finally {
      setSigLoading(false);
    }
  }

  // ── Bundle tap ───────────────────────────────────────────────────────────────
  function handleBundleTap(bundle: VirtualBundle) {
    if (!isSubscribed) {
      router.push({ pathname: "/paywall", params: { tier: "expeditions", trigger: "expedition_builder" } });
      return;
    }
    setActiveBundle(bundle);
    setActiveSearch(null);
    setCustomLocation(bundle.region);
    void fetchExpedition(
      bundle.goalMountain,
      bundle.region,
      searchRadius,
      customDays ?? undefined,
      true,
    );
  }

  // ── Custom search ────────────────────────────────────────────────────────────
  function handleSearch() {
    if (searchMountain.trim().length < 2 || searchRegion.trim().length < 2) return;
    setActiveBundle(null);
    setActiveSearch({ mountain: searchMountain.trim(), region: searchRegion.trim() });
    setCustomLocation(searchRegion.trim());
    setCreationChoice(null);
    setSetupResolved(false);
  }

  function submitCustomSearch() {
    if (loading || searchMountain.trim().length < 2 || searchRegion.trim().length < 2 || customDays == null) return;
    handleSearch();
    resolveTarget();
  }

  function chooseCreationMode(mode: "automatic" | "manual") {
    if (!results || !canShowManualChoices({
      targetMountain: results.targetProfile.name,
      targetRouteIdentityKey: results.provenance?.selectedTargetRouteIdentityKey,
      days: customDays,
      routeSelectionRequired: results.provenance?.routeSelectionRequired ?? results.routeSelectionRequired ?? false,
    })) return;
    setCreationChoice(mode);
    const setup = {
      targetMountain: results.targetProfile.name,
      targetRouteIdentityKey: results.provenance?.selectedTargetRouteIdentityKey,
      days: customDays,
      routeSelectionRequired: results.provenance?.routeSelectionRequired ?? results.routeSelectionRequired ?? false,
    };
    void dispatchCreationChoice({ ...setup, location: customLocation || searchRegion, radius: searchRadius }, async payload => {
      await fetchExpedition(results.targetProfile.name, customLocation || searchRegion,
        searchRadius, payload.daysOverride ?? undefined, false,
        payload.targetRouteIdentityKey ?? undefined, undefined, undefined,
        payload.mode, [], payload.resolveOnly);
    }, mode);
  }

  function resolveTarget() {
    if (searchMountain.trim().length < 2 || searchRegion.trim().length < 2 || customDays == null) return;
    void fetchExpedition(searchMountain.trim(), searchRegion.trim(), searchRadius,
      customDays ?? undefined, false, undefined, undefined, undefined, "manual", [], true);
  }

  // ── Regenerate with custom params ────────────────────────────────────────────
  function handleRegenerate() {
    const mountain = activeBundle?.goalMountain ?? activeSearch?.mountain;
    const region   = customLocation.trim() || activeBundle?.region || activeSearch?.region;
    if (!mountain || !region) return;
    setCustomOpen(false);
    void fetchExpedition(
      mountain,
      region,
      searchRadius,
      customDays ?? undefined,
      activeBundle !== null,
    );
  }

  // ── Set as goal ──────────────────────────────────────────────────────────────
  async function handleSetGoal() {
    if (!results) return;
    const mountainName = activeBundle?.goalMountain ?? activeSearch?.mountain ?? results.targetProfile.name;
    const location = customLocation.trim() || (activeBundle?.region ?? activeSearch?.region ?? "");

    await startExpedition({
      challengeName:            mountainName,
      targetMountainName:       results.targetProfile.name ?? mountainName,
      targetMountain:           results.targetProfile,
      virtualHills:             results.recommendedHills,
      simulationScore:          matchPercent(plannedTotals(results.recommendedHills).gain, plannedTotals(results.recommendedHills).distance, results.targetProfile),
      simulationScoreBreakdown: { ...results.scoreBreakdown, overall: matchPercent(plannedTotals(results.recommendedHills).gain, plannedTotals(results.recommendedHills).distance, results.targetProfile) },
      expeditionPlan:           results.expedition ?? null,
      ...(results.provenance
        ? { virtualExpeditionProvenance: results.provenance }
        : {}),
      location,
      maxRadius:                searchRadius,
      fitnessLevel:             activeExpedition?.fitnessLevel ?? "Average",
    });
    router.replace("/(expedition)/base-camp" as any);
  }

  function openManualBuilder() {
    if (!results) return;
    const saved = activeExpedition?.manualBuilderState;
    const targetRouteKey = results.provenance?.selectedTargetRouteIdentityKey ?? null;
    const canRestore = !!saved
      && (saved.targetRouteIdentityKey ?? null) === targetRouteKey;
    const restored = canRestore ? hydrateManualSnapshot({
      selectedRouteIdentityKeys: saved?.selectedRouteIdentityKeys ?? [],
      dayAssignments: saved?.dayAssignments ?? {},
      dna: {} as any,
      routes: [],
    }) : { keys: [], assignments: {} };
    const restoredKeys = restored.keys;
    setManualSelectedKeys(restored.keys);
    setManualDayAssignments(restored.assignments);
    setManualSearch("");
    void fetchExpedition(
      activeBundle?.goalMountain ?? activeSearch?.mountain ?? results.targetProfile.name,
      customLocation || activeBundle?.region || activeSearch?.region || "",
      searchRadius, customDays ?? undefined, false,
      results.provenance?.selectedTargetRouteIdentityKey ?? undefined,
       undefined, undefined, "manual", restoredKeys,
    );
  }

  function manualRouteForKey(key: string): ManualRoute | null {
    const groups = results?.manualBuilder?.eligibleSummitPool ?? results?.eligibleSummitPool ?? [];
    for (const group of groups) {
      const route = group.routes.find(item => item.routeIdentityKey === key);
      if (route) return route;
    }
    return null;
  }

  function manualControllerState() {
    const groups = results?.manualBuilder?.eligibleSummitPool ?? results?.eligibleSummitPool ?? [];
    const routes = Object.fromEntries(groups.flatMap(group => group.routes.map(route => [
      route.routeIdentityKey,
      {
        gainM: route.routeGainM,
        distanceKm: route.routeDistanceKm ?? 0,
        averageGradientPercent: route.estimatedAverageGradientPercent,
        technicalSuitability: routeTechnicalSuitability(route, normalizedManualTechnicalTarget),
        summitIdentityKey: route.summitIdentityKey,
      },
    ])));
    const targetDna = results?.manualBuilder?.targetDna ?? results?.targetDna;
    return {
      keys: manualSelectedKeys,
      assignments: manualDayAssignments,
      routes,
      target: {
        gainM: targetDna?.elevationGainM ?? results?.targetProfile.totalElevationGain ?? 0,
        distanceKm: targetDna?.distanceKm ?? results?.targetProfile.totalDistance ?? 0,
        averageGradientPercent: targetDna?.averageGradientPercent,
      },
    };
  }

  function applyManualSelection(
    action: { type: "add" | "remove" | "replace" | "reorder"; key: string; replacementKey?: string; direction?: -1 | 1 },
  ) {
    const next = applySelectionChange(manualControllerState(), action);
    setManualSelectedKeys(next.keys);
    setManualDayAssignments(next.assignments);
  }

  function toggleManualRoute(route: ManualRoute) {
    const current = manualSelectedKeys;
    const sameSummit = current.some(key => manualRouteForKey(key)?.summitIdentityKey === route.summitIdentityKey);
    if (current.includes(route.routeIdentityKey)) {
      applyManualSelection({ type: "remove", key: route.routeIdentityKey });
    } else if (sameSummit) {
      // A summit remains one objective; selecting another route replaces its route.
      const previousKey = current.find(key =>
        manualRouteForKey(key)?.summitIdentityKey === route.summitIdentityKey);
      if (previousKey) {
        applyManualSelection({
          type: "replace",
          key: previousKey,
          replacementKey: route.routeIdentityKey,
        });
      }
    } else {
      applyManualSelection({ type: "add", key: route.routeIdentityKey });
    }
  }

  function moveManualRoute(key: string, direction: -1 | 1) {
    applyManualSelection({ type: "reorder", key, direction });
  }

  function assignManualDay(routeKey: string, day: number) {
    const next = assignObjectiveDay({
      assignments: manualDayAssignments,
      selectedKeys: manualSelectedKeys,
      days: customDays ?? results?.targetProfile.estimatedDays ?? 1,
    }, routeKey, day);
    if (!next.accepted) {
      setFetchError("reason" in next
        ? next.reason
        : "These routes must remain separate objectives.");
      return;
    }
    setManualDayAssignments(next.assignments);
  }

  function suggestManualRoute() {
    if (!results) return;
    void fetchExpedition(
      activeBundle?.goalMountain ?? activeSearch?.mountain ?? results.targetProfile.name,
      customLocation || activeBundle?.region || activeSearch?.region || "",
      searchRadius, customDays ?? undefined, false,
      results.provenance?.selectedTargetRouteIdentityKey ?? undefined,
      undefined, undefined, "manual", manualSelectedKeys,
    );
  }

  function saveManualExpedition() {
    if (!results) return;
    void (async () => {
      const selected = manualSelectedKeys.map(manualRouteForKey).filter((item): item is ManualRoute => !!item);
      const hills = selected.map((route): NearbyHill => ({
        name: route.summitName,
        summitName: route.summitName,
        summitIdentityKey: route.summitIdentityKey,
        objectiveType: "manual_summit",
        summitId: route.summitId ?? route.summitIdentityKey,
        routeName: route.routeName ?? undefined,
        routeIdentityKey: route.routeIdentityKey,
        routeId: route.routeId ?? route.routeIdentityKey,
        elevation: route.routeGainM, totalElevation: route.routeGainM,
        distance: route.routeDistanceKm ?? 0, routeDistance: route.routeDistanceKm ?? undefined,
        repeats: 1, surface: route.technicalCharacter ?? "summit route",
        grade: route.difficulty ?? "Unknown", emoji: "⛰️",
        summitElevationASL: route.summitElevationASL ?? undefined,
        dataSource: route.provenance?.dataSource, routeDataStatus: route.provenance?.routeDataStatus,
        confidence: route.provenance?.confidence,
      }));
      const totals = plannedTotals(hills);
      const targetDna = results.manualBuilder?.targetDna ?? results.targetDna;
      const targetGradient = targetDna?.averageGradientPercent ?? (
        results.targetProfile.totalDistance > 0
          ? results.targetProfile.totalElevationGain / (results.targetProfile.totalDistance * 10) : null);
      const dna = calculateManualDna(selected.map(route => ({
        gainM: route.routeGainM,
        distanceKm: route.routeDistanceKm ?? 0,
        averageGradientPercent: route.estimatedAverageGradientPercent,
        technicalSuitability: routeTechnicalSuitability(route, normalizedManualTechnicalTarget),
      })), {
        gainM: results.targetProfile.totalElevationGain,
        distanceKm: results.targetProfile.totalDistance,
        averageGradientPercent: targetGradient,
      });
      const score = dna.overall;
      const maxDay = selected.reduce((max, route, index) =>
        Math.max(max, manualDayAssignments[route.routeIdentityKey] ?? index + 1), 1);
      const selectedAssignments = Object.fromEntries(selected
        .filter(route => manualDayAssignments[route.routeIdentityKey] != null)
        .map(route => [route.routeIdentityKey, manualDayAssignments[route.routeIdentityKey]]));
      const saveSnapshot = buildManualSaveSnapshot({
        selectedRouteIdentityKeys: selected.map(route => route.routeIdentityKey),
        dayAssignments: selectedAssignments,
        dna,
        routes: selected.map(route => ({
          routeIdentityKey: route.routeIdentityKey,
          summitIdentityKey: route.summitIdentityKey,
          dataSource: route.provenance?.dataSource,
          confidence: route.provenance?.confidence,
        })),
      });
      const requiresConfirmedExtraDay = requiresExtraDay(
        manualDayAssignments, selected.map(route => route.routeIdentityKey), results.targetProfile.estimatedDays);
      if (requiresConfirmedExtraDay) {
        const prompt = `This plan uses day ${maxDay}, beyond the selected ${results.targetProfile.estimatedDays}-day duration. Add the extra day?`;
        const confirmed = await confirmExtraDayFlow(
          maxDay,
          results.targetProfile.estimatedDays,
          () => Platform.OS === "web"
            ? window.confirm(prompt)
            : new Promise<boolean>(resolve => Alert.alert("Add another day?", prompt, [
              { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
              { text: "Add day", onPress: () => resolve(true) },
            ], { cancelable: true, onDismiss: () => resolve(false) })),
        );
        if (!confirmed) return;
      }
      const days = Array.from({ length: maxDay }, (_, dayIndex) => ({
        label: maxDay === 1 ? "Expedition day" : `Day ${dayIndex + 1}`,
        title: dayIndex === 0 ? "Primary ascent day" : "Summit objective day",
        focus: "selected summit route objective",
        routes: selected
          .filter(route => (manualDayAssignments[route.routeIdentityKey] ?? selected.indexOf(route) + 1) === dayIndex + 1)
          .map(route => ({
            name: route.summitName,
            routeName: route.routeName ?? undefined,
            routeId: route.routeId ?? route.routeIdentityKey,
            routeIdentityKey: route.routeIdentityKey,
            assignmentDay: dayIndex + 1,
            relationship: "separate_objective" as const,
            schedulingConfidence: "estimated" as const,
            provenance: route.provenance?.dataSource,
            confidence: route.provenance?.confidence,
            why: `+${route.routeGainM}m · ${route.routeDistanceKm ?? "distance unavailable"}km · ${route.provenance?.confidence ?? "unknown"} confidence · separate objective`,
          })),
      })).filter(day => day.routes.length > 0);
      await startExpedition({
        challengeName: results.targetProfile.name,
        targetMountainName: results.targetProfile.name,
        targetMountain: results.targetProfile,
        virtualHills: hills,
        simulationScore: score,
         simulationScoreBreakdown: {
           overall: dna.overall, elevation: dna.gainMatch, distance: dna.distanceMatch,
           gradient: dna.gradientSimilarity, technicalSuitability: dna.technicalSuitability,
           duration: dna.range === "within" || dna.range === "within_widened" ? 100 : 50,
           altitude: 0, consecutiveDays: 0,
         },
        expeditionPlan: {
          title: `${results.targetProfile.name}: selected summits`,
          concept: "A user-selected expedition using trusted summit and route identities.",
          days,
          alternatives: {},
          adventureScore: score,
          dnaMatchScore: score,
           dnaMatchNotes: `Manual DNA snapshot: ${dna.gainMatch}% gain, ${dna.distanceMatch}% distance, ${dna.gradientSimilarity}% gradient similarity, ${dna.technicalSuitability}% technical suitability; ${dna.range}.`,
        },
        virtualExpeditionProvenance: results.provenance
          ? { ...results.provenance, matchMethod: "manual_builder_v1",
              manualSnapshot: {
                selectedRouteIdentityKeys: selected.map(route => route.routeIdentityKey),
                routes: selected.map(route => ({
                  routeIdentityKey: route.routeIdentityKey,
                  summitIdentityKey: route.summitIdentityKey,
                  dataSource: route.provenance?.dataSource,
                  confidence: route.provenance?.confidence,
                })),
              } }
          : undefined,
        manualBuilderState: {
          selectedRouteIdentityKeys: saveSnapshot.selectedRouteIdentityKeys,
          dayAssignments: saveSnapshot.dayAssignments,
          targetRouteIdentityKey: results.provenance?.selectedTargetRouteIdentityKey,
          dnaBreakdown: {
            overall: score, gainMatch: dna.gainMatch, distanceMatch: dna.distanceMatch,
            gradientSimilarity: dna.gradientSimilarity, technicalSuitability: dna.technicalSuitability,
            estimatedAverageGradientPercent: dna.averageGradientPercent, range: dna.range,
          },
        },
        location: customLocation || activeSearch?.region || "",
        maxRadius: searchRadius,
        fitnessLevel: activeExpedition?.fitnessLevel ?? "Average",
      });
      router.replace("/(expedition)/base-camp" as any);
    })().catch(err => setFetchError(err instanceof Error ? err.message : "Could not save expedition."));
  }

  async function handleAddImprovement(hill: NearbyHill) {
    if (!results) return;
    const projected = plannedTotals([...results.recommendedHills, hill]);
    const rec = results.improveYourMatch;
    const isRecommended = !!rec?.recommendedSummit && (
      (rec.recommendedSummit.routeIdentityKey && rec.recommendedSummit.routeIdentityKey === hill.routeIdentityKey)
      || summitIdentity(rec.recommendedSummit) === summitIdentity(hill)
    );
    const targetDays = results.targetProfile.estimatedDays;
    // The API's assignments are authoritative for the primary recommendation.
    // Alternatives intentionally get a new day unless the exact route identity
    // proves that they are the same continuous objective. Summit coordinates
    // are never treated as trailheads.
    const serverAssignments = isRecommended
      ? (rec?.scheduleAssignments ?? rec?.scheduleFit?.assignments ?? [])
      : [];
    const assignments: ScheduleAssignment[] = serverAssignments.length > 0
      ? serverAssignments
      : [
        ...results.recommendedHills.map((existing, index): ScheduleAssignment => ({
          day: index + 1,
          summitName: summitLabel(existing),
          summitIdentityKey: summitIdentity(existing),
          routeIdentityKey: existing.routeIdentityKey ?? null,
          routeName: routeLabel(existing) || null,
          gain: hillGain(existing),
          distance: hillDistance(existing),
          dataSource: undefined,
          routeDataStatus: undefined,
          relationship: "separate_objective",
          confidence: "high",
          reason: "Current objective receives a stable dedicated day.",
          transitionConsideration: "No transition distance is added to route totals.",
        })),
        (() => {
          const relatedIndex = results.recommendedHills.findIndex(existing =>
            !!existing.routeIdentityKey && existing.routeIdentityKey === hill.routeIdentityKey);
          return {
            day: relatedIndex >= 0 ? relatedIndex + 1 : results.recommendedHills.length + 1,
            summitName: summitLabel(hill),
            summitIdentityKey: summitIdentity(hill),
            routeIdentityKey: hill.routeIdentityKey ?? null,
            routeName: routeLabel(hill) || null,
            gain: hillGain(hill),
            distance: hillDistance(hill),
            dataSource: undefined,
            routeDataStatus: undefined,
            relationship: relatedIndex >= 0 ? "continuous_combined_route" : "separate_objective",
            confidence: relatedIndex >= 0 ? "medium" : "estimated",
            reason: relatedIndex >= 0
              ? "The exact route identity supports a continuous combined route."
              : "Alternative has no trustworthy same-route/trailhead evidence; keep it as a separate objective.",
            transitionConsideration: relatedIndex >= 0
              ? "Same route identity; no additional trailhead transition assumed."
              : "Summit coordinates are not trailheads; transition evidence is unavailable.",
          } satisfies ScheduleAssignment;
        })(),
      ];
    const maxAssignedDay = assignments.reduce((max, item) => Math.max(max, item.day), 0);
    const extraDay = maxAssignedDay > targetDays;
    const scheduleSummary = assignmentText(assignments);
    const confirmationTitle = extraDay ? "Add another day?" : "Confirm schedule change";
    const confirmationMessage = `${scheduleSummary}\n\n${extraDay
      ? `This reaches day ${maxAssignedDay}, beyond the current ${targetDays}-day target.`
      : "Review the assigned objectives before changing your plan."}`;
    const confirmed = Platform.OS === "web"
      ? window.confirm(`${confirmationTitle}\n\n${confirmationMessage}`)
      : await new Promise<boolean>(resolve => {
          Alert.alert(
            confirmationTitle,
            confirmationMessage,
            [{ text: "Cancel", style: "cancel", onPress: () => resolve(false) },
              { text: extraDay ? "Confirm duration change" : "Confirm addition", onPress: () => resolve(true) }],
            { cancelable: true, onDismiss: () => resolve(false) },
          );
        });
    if (!confirmed) return;
    const nextHills = [...results.recommendedHills, hill];
    const nextTarget = extraDay
      ? { ...results.targetProfile, estimatedDays: maxAssignedDay }
      : results.targetProfile;
    const nextScore = matchPercent(projected.gain, projected.distance, nextTarget);
    const axisScore = (actual: number, targetValue: number) =>
      actual > 0 && targetValue > 0
        ? Math.round(100 * Math.min(actual, targetValue) / Math.max(actual, targetValue))
        : 0;
    const route = {
      name: routeLabel(hill) || hill.name,
      routeName: routeLabel(hill) || undefined,
      routeId: hill.routeId,
      why: "Confirmed optional match improvement",
      routeIdentityKey: hill.routeIdentityKey,
    };
    const nextPlan = results.expedition
      ? { ...results.expedition, days: extraDay
          ? [...results.expedition.days, { label: `Day ${results.expedition.days.length + 1}`, title: hill.name, focus: "Additional summit", routes: [route] }]
          : results.expedition.days.map((day, index) =>
            index === results.expedition!.days.length - 1
              ? { ...day, routes: [...day.routes, route] }
              : day) }
      : results.expedition;
    setResults({
      ...results,
      targetProfile: nextTarget,
      recommendedHills: nextHills,
      simulationScore: nextScore,
      dnaMatchScore: nextScore,
      scoreBreakdown: {
        ...results.scoreBreakdown,
        overall: nextScore,
        elevation: axisScore(projected.gain, nextTarget.totalElevationGain),
        distance: axisScore(projected.distance, nextTarget.totalDistance),
      },
      expedition: nextPlan,
    });
    setImprovementDismissed(true);
    setAlternativeOpen(false);
    // This remains a prospective result. The user still controls activation
    // with the existing Set as my Virtual Goal action.
  }

  // ── Log hike ─────────────────────────────────────────────────────────────────
  async function handleLogHike() {
    const elevM = parseFloat(logElev);
    if (isNaN(elevM) || elevM <= 0) return;
    setLogSaving(true);
    try {
      if (!activeExpedition || !activeExpeditionId) return;
      const prev = activeExpedition.virtualHikeProgress;
      const distKm = parseFloat(logDist);
      await patchExpedition(activeExpeditionId, {
        virtualHikeProgress: {
          elevationGained: prev.elevationGained + elevM,
          distanceCovered: prev.distanceCovered + (isNaN(distKm) ? 0 : distKm),
          hikesLogged: prev.hikesLogged + 1,
          creditedHikeIds: prev.creditedHikeIds,
        },
      });
      // A manually entered expedition hike needs an individual local record
      // too; the progress aggregate alone cannot be safely counted in the Bank.
      await logExploreHike({
        name: `Expedition hike — ${activeExpedition.challengeName}`,
        date: new Date().toISOString(),
        distance: isNaN(distKm) ? 0 : distKm,
        elevationGain: elevM,
        timeTaken: 0,
        notes: "Self-reported expedition hike",
        expeditionId: activeExpeditionId,
      });
      setLogElev("");
      setLogDist("");
      setLogSuccess(true);
      logTimer.current = setTimeout(() => {
        setLogSuccess(false);
        setLogModal(false);
      }, 1400);
    } finally {
      setLogSaving(false);
    }
  }

  // ── Loading overlay ──────────────────────────────────────────────────────────
  if (loading) {
    const label = activeBundle
      ? `Finding summits in ${activeBundle.regionDisplay}…`
      : `Searching ${activeSearch?.region ?? ""}…`;
    return (
      <LinearGradient colors={T.bgGrad} style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 20, padding: 32 }}>
        <View style={{ width: 68, height: 68, borderRadius: 20, backgroundColor: T.blueDim, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator color={T.blue} size="large" />
        </View>
        <Text style={{ fontSize: 17, fontFamily: "Inter_700Bold", color: T.white, textAlign: "center" }}>
          {activeBundle ? activeBundle.goalMountain : searchMountain}
        </Text>
        <Text style={{ fontSize: 13, fontFamily: "Inter_400Regular", color: T.textMuted, textAlign: "center" }}>
          {label}
        </Text>
        <Text style={{ color: T.textMuted, textAlign: "center", fontSize: 12 }}>
          Checking mapped summits and route evidence. Your selection is kept if this search fails.
        </Text>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Cancel expedition search"
          onPress={() => {
            expeditionRequestRef.current?.abort();
            expeditionRequestRef.current = null;
            setLoading(false);
          }} style={s.choiceCard}>
          <Text style={s.choiceTitle}>Cancel search</Text>
        </TouchableOpacity>
      </LinearGradient>
    );
  }

  if (fetchError && failedRequest) {
    return (
      <LinearGradient colors={T.bgGrad} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ paddingTop: topPad, paddingBottom: botPad, paddingHorizontal: 16, gap: 16 }}>
          <Text style={{ fontSize: 22, fontFamily: "Inter_700Bold", color: T.white }}>Couldn’t build your expedition</Text>
          <View style={s.card}>
            <Text style={s.choiceTitle}>{failedRequest.mountain}</Text>
            <Text style={s.choiceCopy}>{failedRequest.region} · {failedRequest.radius} km · {failedRequest.daysOverride ?? customDays} walking days</Text>
            <Text style={[s.choiceCopy, { color: T.orange, marginTop: 14 }]} accessibilityRole="alert">{fetchError}</Text>
            <Text style={s.choiceCopy}>Your target and search choices have been kept. No expedition has been created or changed.</Text>
          </View>
          <TouchableOpacity testID="retry-custom-expedition" accessibilityRole="button" style={s.choiceCard}
            onPress={() => void fetchExpedition(
              failedRequest.mountain, failedRequest.region, failedRequest.radius,
              failedRequest.daysOverride, failedRequest.includeSignatureChallenge,
              failedRequest.targetRouteIdentityKey, failedRequest.targetCountry, failedRequest.targetRegion,
              failedRequest.mode ?? "automatic", failedRequest.selectedRouteIdentityKeys ?? [],
              failedRequest.resolveOnly ?? false,
            )}>
            <Text style={s.choiceTitle}>Retry search</Text>
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" style={s.choiceCard} onPress={() => {
            setFailedRequest(null); setFetchError(null); setView("browse");
            setResults(null); setSetupResolved(false); setCreationChoice(null);
          }}>
            <Text style={s.choiceTitle}>Edit search</Text>
          </TouchableOpacity>
        </ScrollView>
      </LinearGradient>
    );
  }

  const routeChooser = (
    <VerifiedRouteChooser
      visible={routeChooserOpen}
      routes={routeChoices}
      onClose={() => setRouteChooserOpen(false)}
      onSelect={(route) => {
        const pending = pendingRouteRequest;
        if (!pending) return;
        setRouteChooserOpen(false);
        void fetchExpedition(
          pending.mountain,
          pending.region,
          pending.radius,
          pending.daysOverride,
          pending.includeSignatureChallenge,
          route.identityKey,
          pending.targetCountry,
          pending.targetRegion,
          pending.mode,
          pending.selectedRouteIdentityKeys,
           pending.resolveOnly,
        );
      }}
    />
  );
  const mountainChooser = (
    <VerifiedMountainChooser
      visible={mountainChooserOpen}
      candidates={mountainChoices}
      onClose={() => {
        setMountainChooserOpen(false);
        setPendingRouteRequest(null);
      }}
      onSelect={(candidate) => {
        const pending = pendingRouteRequest;
        if (!pending) return;
        setMountainChooserOpen(false);
        void fetchExpedition(
          pending.mountain,
          pending.region,
          pending.radius,
          pending.daysOverride,
          pending.includeSignatureChallenge,
          pending.targetRouteIdentityKey,
          candidate.country,
          candidate.region ?? undefined,
          pending.mode,
          pending.selectedRouteIdentityKeys,
          pending.resolveOnly,
        );
      }}
    />
  );

  // ── Results view ─────────────────────────────────────────────────────────────
  if (view === "results" && results) {
    const tp = results.targetProfile;
    const manual = results.manualBuilder;
    if (results.resolutionOnly) {
      return (
        <LinearGradient colors={T.bgGrad} style={{ flex: 1 }}>
          <ScrollView contentContainerStyle={{ paddingTop: topPad, paddingBottom: botPad, paddingHorizontal: 16, gap: 14 }}>
            <View style={[s.card, { gap: 8 }]}>
              <Text style={s.mountainTitle}>{tp.name}</Text>
              <Text style={s.mountainSub}>Target route: {results.provenance?.selectedTargetRouteName
                ?? (results.provenance?.routeDataStatus === "verified"
                  ? "verified route selected" : "verified facts unavailable · estimated target")}</Text>
              <Text style={s.improveCandidateMeta}>Area: {customLocation || searchRegion} · {searchRadius}km · {tp.estimatedDays} day{tp.estimatedDays === 1 ? "" : "s"}</Text>
            </View>
            <View style={{ flexDirection: "row", gap: 10 }}>
              <TouchableOpacity testID="find-equivalent-summits" onPress={() => chooseCreationMode("automatic")} style={[s.choiceCard, { borderColor: T.green + "55" }]}>
                <Text style={s.choiceTitle}>Find Equivalent Summits</Text><Text style={s.choiceCopy}>Launch the unchanged deterministic automatic planner.</Text>
              </TouchableOpacity>
              <TouchableOpacity testID="choose-your-own-summits" onPress={() => chooseCreationMode("manual")} style={[s.choiceCard, { borderColor: T.blue + "55" }]}>
                <Text style={s.choiceTitle}>Choose Your Own Summits</Text><Text style={s.choiceCopy}>Open the manual builder with this resolved target route.</Text>
              </TouchableOpacity>
            </View>
          </ScrollView>
        </LinearGradient>
      );
    }
    if (manual) {
      const pool = (manual.eligibleSummitPool ?? results.eligibleSummitPool ?? [])
        .filter(group => manualSearch.trim().length === 0
          || group.summitName.toLowerCase().includes(manualSearch.trim().toLowerCase())
          || group.routes.some(route => (route.routeName ?? "").toLowerCase().includes(manualSearch.trim().toLowerCase())))
        .filter(group => manualFilter === "all" || group.routes.some(route => route.provenance?.confidence === "verified"));
      const selected = manualSelectedKeys.map(manualRouteForKey).filter((item): item is ManualRoute => !!item);
      const dna = calculateManualDna(selected.map(route => ({
        gainM: route.routeGainM, distanceKm: route.routeDistanceKm ?? 0,
        averageGradientPercent: route.estimatedAverageGradientPercent,
        technicalSuitability: routeTechnicalSuitability(route, normalizedManualTechnicalTarget),
      })), {
        gainM: manual.targetDna.elevationGainM,
        distanceKm: manual.targetDna.distanceKm,
        averageGradientPercent: manual.targetDna.averageGradientPercent,
      });
      return (
        <LinearGradient colors={T.bgGrad} style={{ flex: 1, paddingTop: topPad }}>
          <ScrollView
            showsVerticalScrollIndicator={false}
            stickyHeaderIndices={[2]}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingBottom: botPad, paddingHorizontal: 16, gap: 12 }}
          >
            <TouchableOpacity onPress={() => { setView("browse"); setResults(null); }} style={s.backRow}>
              <ArrowLeft size={16} color={T.textMuted} /><Text style={s.backText}>Back to choices</Text>
            </TouchableOpacity>
            <View style={[s.card, { gap: 8 }]}>
              <Text style={s.mountainTitle}>{tp.name}</Text>
              <Text style={s.mountainSub}>Target route: {results.provenance?.selectedTargetRouteName ?? "selected route facts unavailable"}</Text>
              <Text style={s.mountainSub}>Target route DNA · {tp.totalElevationGain.toLocaleString()}m simulated gain · {tp.totalDistance}km</Text>
              <Text style={s.improveCandidateMeta}>Target average gradient: {manual.targetDna.averageGradientPercent == null ? "unavailable" : `${manual.targetDna.averageGradientPercent}% (estimated)`}</Text>
              <Text style={s.improveCandidateMeta}>Target technical character: {manual.targetDna.technicalCharacter ?? "unavailable"}</Text>
            </View>
            <View style={{ paddingBottom: 8, backgroundColor: T.bgGrad[0] }}>
              <ManualDnaHeader
                dna={dna}
                target={{ gainM: manual.targetDna.elevationGainM, distanceKm: manual.targetDna.distanceKm, averageGradientPercent: manual.targetDna.averageGradientPercent }}
                mountainName={tp.name}
                selectedCount={selected.length}
                hasGradientEvidence={selected.every(route => route.estimatedAverageGradientPercent != null && Number.isFinite(route.estimatedAverageGradientPercent))}
              />
            </View>
            <View style={s.card}>
              <Text style={s.sectionTitle}>Selected Summits</Text>
              {selected.length === 0
                ? <Text style={s.improveCandidateMeta}>No selected summits yet. Add an eligible summit route below.</Text>
                : selected.map((route, index) => (
                  <View key={route.routeIdentityKey} style={s.manualRouteRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={s.manualRouteName}>{route.summitName} · via {route.routeName ?? "summit route"}</Text>
                      <Text style={s.improveCandidateMeta}>Day {manualDayAssignments[route.routeIdentityKey] ?? index + 1} · {route.routeGainM}m · {route.routeDistanceKm ?? "—"}km</Text>
                    </View>
                    <TouchableOpacity testID={`move-up-${route.routeIdentityKey}`} onPress={() => moveManualRoute(route.routeIdentityKey, -1)}><ChevronUp size={16} color={T.blue} /></TouchableOpacity>
                    <TouchableOpacity testID={`move-down-${route.routeIdentityKey}`} onPress={() => moveManualRoute(route.routeIdentityKey, 1)}><ChevronDown size={16} color={T.blue} /></TouchableOpacity>
                    <TouchableOpacity onPress={() => assignManualDay(route.routeIdentityKey, Math.max(1, (manualDayAssignments[route.routeIdentityKey] ?? index + 1) - 1))}><Text style={s.manualAdd}>Day −</Text></TouchableOpacity>
                    <TouchableOpacity onPress={() => assignManualDay(route.routeIdentityKey, (manualDayAssignments[route.routeIdentityKey] ?? index + 1) + 1)}><Text style={s.manualAdd}>Day +</Text></TouchableOpacity>
                    <TouchableOpacity onPress={() => {
                      setManualSelectedKeys(current => current.filter(key => key !== route.routeIdentityKey));
                      setManualDayAssignments(current => {
                        const next = { ...current }; delete next[route.routeIdentityKey]; return next;
                      });
                    }}><Text style={s.manualAdd}>Remove</Text></TouchableOpacity>
                  </View>
                ))}
            </View>
            <View style={s.searchRow}>
              <Search size={14} color={T.blue} />
              <TextInput value={manualSearch} onChangeText={setManualSearch} placeholder="Search summits or routes" placeholderTextColor={T.textDim} style={[s.searchInput, { flex: 1 }]} />
            </View>
            <View style={s.chipRow}>
              {(["all", "verified"] as const).map(filter => (
                <TouchableOpacity key={filter} onPress={() => setManualFilter(filter)} style={[s.chip, manualFilter === filter && s.chipActive]}>
                  <Text style={[s.chipText, manualFilter === filter && s.chipTextActive]}>{filter === "all" ? "All eligible summits" : "Verified facts"}</Text>
                </TouchableOpacity>
              ))}
            </View>
            {pool.length === 0 ? (
              <View style={s.card}><Text style={s.sectionTitle}>No eligible summits found</Text><Text style={s.improveCandidateMeta}>There are no safe canonical summit routes matching this area and filter. Try a wider radius.</Text></View>
            ) : pool.map(group => (
              <View key={group.summitIdentityKey} style={s.card}>
                <Text style={s.hillName}>{group.summitName}</Text>
                <Text style={s.hillMeta}>{group.summitElevationASL == null ? "Summit elevation unavailable" : `${group.summitElevationASL.toLocaleString()}m summit elevation`}</Text>
                {group.routes.map(route => {
                  const chosen = manualSelectedKeys.includes(route.routeIdentityKey);
                  return (
                    <TouchableOpacity key={route.routeIdentityKey} onPress={() => toggleManualRoute(route)} style={[s.manualRouteRow, chosen && s.manualRouteChosen]}>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text style={s.manualRouteName}>{route.routeName ? `via ${route.routeName}` : "Summit route"}</Text>
                        <Text style={s.improveCandidateMeta}>▲ {route.routeGainM}m · {route.routeDistanceKm == null ? "distance unavailable" : `${route.routeDistanceKm}km`} · {route.estimatedAverageGradientPercent == null ? "gradient unavailable" : `${route.estimatedAverageGradientPercent}% estimated gradient`}</Text>
                        <Text style={s.improveCandidateMeta}>{route.difficulty ?? "Difficulty unavailable"} · {route.provenance?.dataSource ?? "provenance unavailable"} · {route.provenance?.confidence ?? "unknown"} confidence</Text>
                        <Text style={s.improveCandidateMeta}>{route.distanceFromSearchLocationKm == null ? "Distance from search location unavailable" : `${route.distanceFromSearchLocationKm}km from search location`}</Text>
                      </View>
                      <Text style={s.manualAdd}>{chosen ? "Remove" : "Add"}</Text>
                    </TouchableOpacity>
                  );
                })}
              </View>
            ))}
            <TouchableOpacity onPress={suggestManualRoute} style={s.improveSecondary}>
              <Compass size={15} color={T.blue} /><Text style={s.improveSecondaryText}>Suggest My Next Summit</Text>
            </TouchableOpacity>
            {manual.suggestion?.recommendedSummit && (
              <View style={s.improveCard}>
                <Text style={s.improveTitle}>Suggest My Next Summit</Text>
                <Text style={s.improveCandidateName}>{summitLabel(manual.suggestion.recommendedSummit)}</Text>
                <Text style={s.improveCandidateMeta}>
                  Projected totals: {manual.suggestion.projectedTotals?.gain ?? "—"}m gain · {manual.suggestion.projectedTotals?.distance ?? "—"}km · server-authoritative deterministic suggestion.
                </Text>
                <TouchableOpacity
                  onPress={() => void (async () => {
                    const key = manualSuggestedKey ?? manual.suggestion?.recommendedSummit?.routeIdentityKey;
                    const route = key ? manualRouteForKey(key) : null;
                    if (!route) { setFetchError("Suggested route is no longer available in the eligible pool."); return; }
                    const state = manualControllerState();
                    const controllerRoute = state.routes[route.routeIdentityKey];
                    if (!controllerRoute) {
                      setFetchError("Suggested route metrics are no longer available.");
                      return;
                    }
                    const message = `Add ${route.summitName}${route.routeName ? ` via ${route.routeName}` : ""}?`;
                    const next = await confirmSuggestionFlow(
                      state,
                      { key: route.routeIdentityKey, route: controllerRoute },
                      () => Platform.OS === "web"
                        ? window.confirm(message)
                        : new Promise<boolean>(resolve => Alert.alert("Confirm suggested summit", message, [
                          { text: "Cancel", style: "cancel", onPress: () => resolve(false) },
                          { text: "Add summit", onPress: () => resolve(true) },
                        ], { cancelable: true, onDismiss: () => resolve(false) })),
                    );
                    if (next.keys.length !== state.keys.length) {
                      setManualSelectedKeys(next.keys);
                      setManualDayAssignments(next.assignments);
                    }
                  })()}
                  style={s.improvePrimary}
                >
                  <Plus size={15} color="#fff" /><Text style={s.improvePrimaryText}>Confirm and add summit</Text>
                </TouchableOpacity>
                {(manual.suggestion.eligibleAlternatives ?? []).slice(0, 3).map(alternative => (
                  <Text key={alternative.routeIdentityKey ?? alternative.name} style={s.improveCandidateMeta}>
                    Alternative: {summitLabel(alternative)}{routeLabel(alternative) ? ` via ${routeLabel(alternative)}` : ""} · projected route facts supplied by server
                  </Text>
                ))}
              </View>
            )}
            <TouchableOpacity onPress={saveManualExpedition} disabled={selected.length === 0} style={[s.setGoalBtn, selected.length === 0 && { opacity: 0.45 }]}>
              <CheckCircle size={17} color="#fff" /><Text style={s.setGoalBtnText}>Save My Expedition</Text>
            </TouchableOpacity>
          </ScrollView>
        </LinearGradient>
      );
    }
    // Resolve-only and manual responses do not promise recommendedHills.
    // Only the full automatic plan reaches the readiness projection.
    const hills = results.recommendedHills;
    const readinessProjection = projectExpeditionReadiness(
      shellMode === "training" ? readinessInput : null,
      hills.map(hill => ({
        routeIdentityKey: hill.routeIdentityKey ?? hill.routeId,
        routeDataStatus: hill.routeDataStatus,
        dataSource: hill.dataSource,
        confidence: hill.routeDataStatus === "verified" && hill.dataSource === "canonical_verified"
          ? "verified"
          : null,
        // Use facts for one actual route completion, never the aggregate virtual
        // elevation total or planned repeat count.
        distanceKm: hill.routeDistance,
        ascentM: hill.elevation,
      })),
    );
    const currentTotals = plannedTotals(hills);
    const score = matchPercent(currentTotals.gain, currentTotals.distance, tp);
    const bd = results.scoreBreakdown;
    const isWeekend = hills.length >= 2;
    const sc = scoreColor(score);
    const isFreeBundle = activeBundle ? activeBundle.free : true; // custom search is always settable

    return (
      <LinearGradient colors={T.bgGrad} style={{ flex: 1 }}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: topPad, paddingBottom: botPad, paddingHorizontal: 16, gap: 14 }}>

          {/* Back */}
          <TouchableOpacity onPress={() => { setView("browse"); setResults(null); setFetchError(null); }} style={s.backRow} activeOpacity={0.7}>
            <ArrowLeft size={16} color={T.textMuted} />
            <Text style={s.backText}>All mountains</Text>
          </TouchableOpacity>

          {/* Mountain header */}
          <Animated.View entering={FadeInDown.duration(350)}>
            <View style={[s.card, { gap: 10 }]}>
              <LinearGradient colors={[T.blueDim, "transparent"]} style={StyleSheet.absoluteFill} />
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <View style={s.mountainIconWrap}>
                  <Mountain size={20} color={T.blue} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={s.mountainTitle}>{tp.name}</Text>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 }}>
                    <MapPin size={10} color={T.textDim} />
                    <Text style={s.mountainSub}>{tp.country}</Text>
                  </View>
                </View>
                <View style={[s.badge, { backgroundColor: diffColor(tp.difficulty) + "22", borderColor: diffColor(tp.difficulty) + "40" }]}>
                  <Text style={[s.badgeText, { color: diffColor(tp.difficulty) }]}>{tp.difficulty}</Text>
                </View>
              </View>
              <View style={s.statsRow}>
                <StatCell value={`${tp.summitElevation.toLocaleString()}m`} label="Real Summit" accent={T.blue} />
                <View style={s.statDiv} />
                <StatCell value={`${tp.totalElevationGain.toLocaleString()}m`} label="Simulated Gain" accent={T.green} />
                <View style={s.statDiv} />
                <StatCell value={`${tp.totalDistance}km`} label="Distance" accent={T.orange} />
                <View style={s.statDiv} />
                <StatCell value={`${tp.estimatedDays}d`} label="Days" accent={T.purple} />
              </View>
              {tp.notes ? <Text style={s.notesText}>{tp.notes}</Text> : null}
            </View>
          </Animated.View>

          {/* Region + customise bar */}
          <Animated.View entering={FadeInDown.delay(40).duration(350)}>
            <TouchableOpacity
              style={[s.card, { flexDirection: "row", alignItems: "center", gap: 10 }]}
              activeOpacity={0.8}
              onPress={() => setCustomOpen(v => !v)}
            >
              <MapPin size={14} color={T.green} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontSize: 14, fontFamily: "Inter_500Medium", color: T.text }}>
                  Equivalent summits in{" "}
                  <Text style={{ color: T.green, fontFamily: "Inter_700Bold" }}>
                    {customLocation || activeBundle?.regionDisplay || activeSearch?.region}
                  </Text>
                </Text>
                <Text style={{ fontSize: 11, fontFamily: "Inter_400Regular", color: T.textDim, marginTop: 2 }}>
                  {searchRadius}km radius · {tp.estimatedDays} {tp.estimatedDays === 1 ? "day" : "days"}{customDays ? " (custom)" : ""}
                </Text>
              </View>
              <View style={s.customisePill}>
                <SlidersHorizontal size={11} color={T.blue} />
                <Text style={s.customisePillText}>Edit</Text>
                {customOpen ? <ChevronUp size={11} color={T.blue} /> : <ChevronDown size={11} color={T.blue} />}
              </View>
            </TouchableOpacity>

            {/* Customise panel */}
            {customOpen && (
              <Animated.View entering={FadeInDown.duration(220)} style={s.customisePanel}>
                {/* Location */}
                <Text style={[s.inputLabel, { marginBottom: 6 }]}>Hiking location</Text>
                <View style={s.searchRow}>
                  <MapPin size={13} color={T.green} />
                  <TextInput
                    style={[s.searchInput, { flex: 1 }]}
                    value={customLocation}
                    onChangeText={setCustomLocation}
                    placeholder="e.g. Lake District"
                    placeholderTextColor={T.textDim}
                    returnKeyType="done"
                  />
                </View>

                {/* Radius */}
                <Text style={[s.inputLabel, { marginTop: 14, marginBottom: 6 }]}>Search radius</Text>
                <View style={s.chipRow}>
                  {[15, 30, 50, 80].map(r => (
                    <TouchableOpacity
                      key={r}
                      onPress={() => setSearchRadius(r)}
                      style={[s.chip, searchRadius === r && s.chipActive]}
                      activeOpacity={0.75}
                    >
                      <Text style={[s.chipText, searchRadius === r && s.chipTextActive]}>{r}km</Text>
                    </TouchableOpacity>
                  ))}
                </View>

                <ExpeditionDayCount value={customDays} onChange={setCustomDays} allowDefault onValidityChange={setCustomDayInputValid} />

                {/* Regenerate */}
                <TouchableOpacity
                  onPress={handleRegenerate}
                  disabled={!customDayInputValid}
                  style={[s.regenerateBtn, !customDayInputValid && { opacity: 0.45 }]}
                  activeOpacity={0.85}
                >
                  <RefreshCw size={14} color="#fff" />
                  <Text style={s.regenerateBtnText}>Regenerate expedition</Text>
                </TouchableOpacity>
              </Animated.View>
            )}
          </Animated.View>

          {/* Creation choices: automatic remains the default deterministic flow. */}
          <View style={{ flexDirection: "row", gap: 10 }}>
            <TouchableOpacity testID="find-equivalent-summits" onPress={() => { /* current result is already the automatic plan */ }} style={[s.choiceCard, { borderColor: T.green + "55" }]}>
              <Text style={s.choiceTitle}>Find Equivalent Summits</Text>
              <Text style={s.choiceCopy}>Build the closest local match from trusted summit and route data.</Text>
              <Text style={s.choiceActive}>Current automatic plan</Text>
            </TouchableOpacity>
            <TouchableOpacity testID="choose-your-own-summits" onPress={openManualBuilder} style={[s.choiceCard, { borderColor: T.blue + "55" }]}>
              <Text style={s.choiceTitle}>Choose Your Own Summits</Text>
              <Text style={s.choiceCopy}>Select routes you know and watch your expedition DNA update.</Text>
              <Text style={s.choiceActive}>Open manual builder</Text>
            </TouchableOpacity>
          </View>

          {/* ── Signature Challenge card ────────────────────────────────────── */}
          {activeBundle && (sigLoading || sigChallenge) && (
            <Animated.View entering={FadeInDown.delay(50).duration(380)}>
              <View style={s.sigCard}>
                <LinearGradient colors={["#1a0e2e", "transparent"]} style={StyleSheet.absoluteFill} />

                {/* Header row */}
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 10 }}>
                  <View style={s.sigBadge}>
                    <Star size={10} color={T.purple} fill={T.purple} />
                    <Text style={s.sigBadgeText}>SIGNATURE ADVENTURE</Text>
                  </View>
                  {sigChallenge && (
                    <View style={[s.sigBadge, { backgroundColor: diffColor(sigChallenge.difficulty ?? "") + "22", borderColor: diffColor(sigChallenge.difficulty ?? "") + "44" }]}>
                      <Text style={[s.sigBadgeText, { color: diffColor(sigChallenge.difficulty ?? "") }]}>{sigChallenge.difficulty}</Text>
                    </View>
                  )}
                </View>

                {sigLoading && !sigChallenge ? (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 8 }}>
                    <ActivityIndicator size="small" color={T.purple} />
                    <Text style={{ fontSize: 13, fontFamily: "Inter_400Regular", color: T.textDim }}>Finding curated adventure…</Text>
                  </View>
                ) : sigChallenge ? (
                  <>
                    <ExpeditionEditionBadge challengeId={sigChallenge.challengeId} />
                    <Text style={s.sigTitle}>{stripSuffix(sigChallenge.challengeName)}</Text>
                    {sigChallenge.targetRoute ? (
                      <Text style={s.sigRoute}>{sigChallenge.targetRoute}</Text>
                    ) : null}

                    {/* Scores row */}
                    <View style={{ flexDirection: "row", gap: 12, marginTop: 8, marginBottom: 10 }}>
                      {sigChallenge.dnaMatchScore != null && (
                        <View style={{ alignItems: "center" }}>
                          <Text style={{ fontSize: 18, fontFamily: "Inter_700Bold", color: scoreColor(sigChallenge.dnaMatchScore) }}>{sigChallenge.dnaMatchScore}%</Text>
                          <Text style={{ fontSize: 10, fontFamily: "Inter_400Regular", color: T.textDim }}>DNA Match</Text>
                        </View>
                      )}
                      {sigChallenge.adventureScore != null && (
                        <View style={{ alignItems: "center" }}>
                          <Text style={{ fontSize: 18, fontFamily: "Inter_700Bold", color: T.orange }}>{sigChallenge.adventureScore}%</Text>
                          <Text style={{ fontSize: 10, fontFamily: "Inter_400Regular", color: T.textDim }}>Adventure</Text>
                        </View>
                      )}
                      {sigChallenge.totalAscentM != null && (
                        <View style={{ alignItems: "center" }}>
                          <Text style={{ fontSize: 18, fontFamily: "Inter_700Bold", color: T.green }}>{sigChallenge.totalAscentM.toLocaleString()}m</Text>
                          <Text style={{ fontSize: 10, fontFamily: "Inter_400Regular", color: T.textDim }}>Total Ascent</Text>
                        </View>
                      )}
                      {sigChallenge.estimatedHours != null && (
                        <View style={{ alignItems: "center" }}>
                          <Text style={{ fontSize: 18, fontFamily: "Inter_700Bold", color: T.blue }}>{sigChallenge.estimatedHours}h</Text>
                          <Text style={{ fontSize: 10, fontFamily: "Inter_400Regular", color: T.textDim }}>Est. Time</Text>
                        </View>
                      )}
                    </View>

                    {/* Summary */}
                    {sigChallenge.summary ? (
                      <Text style={s.sigSummary} numberOfLines={sigExpanded ? undefined : 3}>{sigChallenge.summary}</Text>
                    ) : null}

                    {/* Stage cards */}
                    {sigChallenge.stages.map((stage) => (
                      <View key={stage.stageOrder} style={s.sigStage}>
                        <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10 }}>
                          <View style={s.sigDayBubble}>
                            <Text style={s.sigDayBubbleText}>
                              {stage.stageOrder === 1 ? "Sat" : "Sun"}
                            </Text>
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={s.sigStageName}>
                              {stage.catalogueMountain?.name?.trim() || stage.routeName}
                            </Text>
                            {stage.region ? <Text style={s.sigStageMeta}>{stage.region}</Text> : null}
                            <View style={{ flexDirection: "row", gap: 10, marginTop: 4, flexWrap: "wrap" }}>
                              {stage.distanceKm != null && <Text style={s.sigStatPill}>{stage.distanceKm}km</Text>}
                              {stage.ascentM != null && <Text style={s.sigStatPill}>▲ {stage.ascentM}m</Text>}
                              {stage.estimatedHours != null && <Text style={s.sigStatPill}>~{stage.estimatedHours}h</Text>}
                            </View>
                            {sigExpanded && stage.whySelected ? (
                              <Text style={[s.sigStageMeta, { marginTop: 4, color: T.textDim, fontStyle: "italic" }]}>{stage.whySelected}</Text>
                            ) : null}
                          </View>
                        </View>
                      </View>
                    ))}

                    {/* Expand / collapse */}
                    <TouchableOpacity
                      onPress={() => setSigExpanded(v => !v)}
                      style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: 8, alignSelf: "center" }}
                      activeOpacity={0.7}
                    >
                      {sigExpanded ? <ChevronUp size={13} color={T.textDim} /> : <ChevronDown size={13} color={T.textDim} />}
                      <Text style={{ fontSize: 12, fontFamily: "Inter_400Regular", color: T.textDim }}>
                        {sigExpanded ? "Show less" : "Why these routes?"}
                      </Text>
                    </TouchableOpacity>

                    {/* Limitations */}
                    {sigExpanded && sigChallenge.limitations.length > 0 && (
                      <View style={s.sigLimitations}>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 5, marginBottom: 4 }}>
                          <Info size={11} color={T.orange} />
                          <Text style={{ fontSize: 11, fontFamily: "Inter_600SemiBold", color: T.orange }}>LIMITATIONS</Text>
                        </View>
                        {sigChallenge.limitations.map((lim, i) => (
                          <Text key={i} style={s.sigLimitationText}>• {lim}</Text>
                        ))}
                      </View>
                    )}
                  </>
                ) : null}
              </View>
            </Animated.View>
          )}

          {/* ── Nearby equivalent hills (AI-found) ──────────────────────────── */}
          {hills.length > 0 && (
            <View style={{ gap: 0 }}>
              <Text style={[s.sectionTitle, { paddingHorizontal: 4, marginBottom: 6, fontSize: 11, color: T.textMuted }]}>
                NEARBY TRAINING SUMMITS
              </Text>
            </View>
          )}

          {/* Hills */}
          {hills.map((hill, idx) => (
            <Animated.View key={hill.name} entering={FadeInDown.delay(60 + idx * 40).duration(350)}>
              <View style={s.hillCard}>
                <LinearGradient colors={[T.greenDim, "transparent"]} style={StyleSheet.absoluteFill} />
                {isWeekend && (
                  <Text style={s.hillDay}>{idx === 0 ? "Saturday" : "Sunday"}</Text>
                )}
                <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                  <View style={s.hillEmoji}>
                    <Text style={{ fontSize: 22 }}>{hill.emoji}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.hillName}>{hill.name}</Text>
                    <Text style={s.hillMeta}>{hill.surface} · {hill.grade} · {hill.distance}km away</Text>
                  </View>
                </View>
                <View style={s.hillStats}>
                  <HillStat value={`${hill.elevation}m`} label="per rep" />
                  <View style={s.hillStatDiv} />
                  <HillStat value={`×${hill.repeats}`} label="reps" />
                  <View style={s.hillStatDiv} />
                  <HillStat value={`${hill.totalElevation}m`} label="total gain" />
                  {hill.summitElevationASL ? (
                    <>
                      <View style={s.hillStatDiv} />
                      <HillStat value={`${hill.summitElevationASL}m`} label="summit ASL" />
                    </>
                  ) : null}
                </View>
                {hill.routeType ? (
                  <Text style={s.routeType}>
                    {hill.routeType === "circular" ? "🔄 Circular" : hill.routeType === "out-and-back" ? "↔️ Out & back" : "⛰ Summit repeats"}
                    {hill.estimatedTime ? `  ·  ~${hill.estimatedTime}` : ""}
                  </Text>
                ) : null}
              </View>
            </Animated.View>
          ))}

          {/* Score */}
          <Animated.View entering={FadeInDown.delay(140).duration(350)}>
            <TouchableOpacity style={s.card} onPress={() => setScoreOpen(v => !v)} activeOpacity={0.85}>
              <LinearGradient colors={[sc + "10", "transparent"]} style={StyleSheet.absoluteFill} />
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                <ProgressRing score={score} size={52} strokeWidth={5} color={sc} />
                <View style={{ flex: 1 }}>
                  <Text style={s.dimLabel}>Local summit match score</Text>
                  <Text style={[s.scoreCaption, { color: sc }]}>{scoreLabel(score)} — {score}% of {tp.name}'s demands replicated locally</Text>
                </View>
                {scoreOpen ? <ChevronUp size={15} color={T.textDim} /> : <ChevronDown size={15} color={T.textDim} />}
              </View>
            </TouchableOpacity>
            {scoreOpen && (
              <Animated.View entering={FadeInDown.duration(220)} style={[s.card, { marginTop: 6 }]}>
                {[
                  { key: "elevation", label: "Elevation gain match", emoji: "▲", value: bd.elevation },
                  { key: "distance", label: "Distance match", emoji: "↔", value: bd.distance ?? bd.gradient },
                  ...(bd.technicalSuitability != null
                    ? [{ key: "technical", label: "Technical suitability", emoji: "⛰", value: bd.technicalSuitability }]
                    : []),
                ].map((dim, idx, arr) => {
                  const val = dim.value ?? 0;
                  const dc = val >= 70 ? T.green : val >= 40 ? T.orange : T.red;
                  return (
                    <View key={dim.key} style={[s.dimRow, idx < arr.length - 1 && s.dimRowBorder]}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 4 }}>
                        <Text style={{ fontSize: 11 }}>{dim.emoji}</Text>
                        <Text style={[s.dimLabel, { flex: 1 }]}>{dim.label}</Text>
                        <Text style={[s.dimPct, { color: dc }]}>{val}%</Text>
                      </View>
                      <View style={s.dimBarTrack}>
                        <View style={[s.dimBarFill, { width: `${val}%` as `${number}%`, backgroundColor: dc }]} />
                      </View>
                    </View>
                  );
                })}
                <Text style={[s.improveCandidateMeta, { marginTop: 8 }]}>
                  Schedule: {tp.estimatedDays} day{tp.estimatedDays === 1 ? "" : "s"}
                  {bd.duration != null ? ` · duration suitability ${bd.duration}%` : ""}
                </Text>
              </Animated.View>
            )}
          </Animated.View>

          {/* Optional server recommendation; the automatic plan is untouched until confirmation. */}
          {(() => {
            const recommendation = results.improveYourMatch;
            const candidate = recommendation?.recommendedSummit;
            const gainTarget = tp.totalElevationGain;
            const distanceTarget = tp.totalDistance;
            const gain = recommendation?.current?.gain ?? currentTotals.gain;
            const distance = recommendation?.current?.distance ?? currentTotals.distance;
            const belowTarget = gain < gainTarget * 0.9 || distance < distanceTarget * 0.9;
            if (!recommendation || !candidate || improvementDismissed || !belowTarget) return null;
            const calculatedProjected = plannedTotals([...hills, candidate]);
            const projected = {
              gain: recommendation.projected?.gain ?? calculatedProjected.gain,
              distance: recommendation.projected?.distance ?? calculatedProjected.distance,
            };
            const ratioPercent = (ratio: number | undefined, total: number, target: number) =>
              ratio == null ? Math.round(total > 0 ? total / Math.max(1, target) * 100 : 0) : Math.round(ratio <= 1 ? ratio * 100 : ratio);
            const gainPct = ratioPercent(recommendation.projected?.gainRatio, projected.gain, gainTarget);
            const distancePct = ratioPercent(recommendation.projected?.distanceRatio, projected.distance, distanceTarget);
            const alternatives = (recommendation.eligibleAlternatives ?? []).filter((alternative, index, all) =>
              all.findIndex(item => summitIdentity(item) === summitIdentity(alternative)) === index);
            const currentGainPct = ratioPercent(recommendation.current?.gainRatio, gain, gainTarget);
            const currentDistancePct = ratioPercent(recommendation.current?.distanceRatio, distance, distanceTarget);
            return (
              <Animated.View entering={FadeInDown.duration(220)} style={s.improveCard}>
                <Text style={s.improveTitle}>Improve your match</Text>
                <Text style={s.improveIntro}>Your current plan is below the normal target range.</Text>
                <View style={s.improveMetrics}>
                  <View style={{ flex: 1 }}>
                    <Text style={s.improveMetricLabel}>Elevation gain</Text>
                    <Text style={s.improveMetricValue}>{gain.toLocaleString()}m / {gainTarget.toLocaleString()}m</Text>
                    <Text style={s.improveRemaining}>{Math.max(0, gainTarget - gain).toLocaleString()}m remaining · {currentGainPct}% achieved</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={s.improveMetricLabel}>Distance</Text>
                    <Text style={s.improveMetricValue}>{distance.toFixed(1)}km / {distanceTarget}km</Text>
                    <Text style={s.improveRemaining}>{Math.max(0, distanceTarget - distance).toFixed(1)}km remaining · {currentDistancePct}% achieved</Text>
                  </View>
                </View>
                <View style={s.improveCandidate}>
                  <Text style={s.improveCandidateLabel}>RECOMMENDED SUMMIT</Text>
                   <Text style={s.improveCandidateName}>{summitLabel(candidate)}</Text>
                   {routeLabel(candidate) ? <Text style={s.improveCandidateMeta}>via {routeLabel(candidate)}</Text> : null}
                  <Text style={s.improveCandidateMeta}>+{hillGain(candidate).toLocaleString()}m gain · +{hillDistance(candidate).toFixed(1)}km · projected {projected.gain.toLocaleString()}m ({gainPct}%), {projected.distance.toFixed(1)}km ({distancePct}%)</Text>
                   <Text style={s.improveCandidateMeta}>{recommendation.scheduleFit?.additionalDayRecommended ? "Needs an additional day" : recommendation.scheduleFit?.assessment ?? (recommendation.scheduleFit?.fitsExistingSchedule === false ? "Does not fit the existing schedule" : "Fits the existing schedule")} · {recommendation.provenance?.dataSource ?? "Route source not provided"} · {recommendation.provenance?.routeDataStatus ?? "status not provided"}{recommendation.provenance?.confidence ? ` · ${recommendation.provenance.confidence} confidence` : ""}</Text>
                   <Text style={s.improveCandidateMeta}>Summit {candidate.summitId ?? candidate.summitIdentityKey ?? "identity unavailable"} · route {candidate.routeId ?? candidate.routeIdentityKey ?? "identity unavailable"}</Text>
                </View>
                <TouchableOpacity onPress={() => void handleAddImprovement(candidate)} style={s.improvePrimary} activeOpacity={0.85}>
                  <Plus size={15} color="#fff" /><Text style={s.improvePrimaryText}>Add recommended summit</Text>
                </TouchableOpacity>
                {alternatives.length > 0 && (
                  <>
                    <TouchableOpacity onPress={() => setAlternativeOpen(v => !v)} style={s.improveSecondary} activeOpacity={0.8}>
                      <Text style={s.improveSecondaryText}>Choose another summit</Text>
                    </TouchableOpacity>
                    {alternativeOpen && alternatives.map(alternative => (
                      <TouchableOpacity key={summitIdentity(alternative)} onPress={() => void handleAddImprovement(alternative)} style={s.alternativeRow}>
                        <Text style={s.alternativeName}>{summitLabel(alternative)}</Text>
                        <Text style={s.alternativeMeta}>{routeLabel(alternative) ? `via ${routeLabel(alternative)} · ` : ""}+{hillGain(alternative).toLocaleString()}m · +{hillDistance(alternative).toFixed(1)}km</Text>
                        <Text style={s.alternativeMeta}>Summit {alternative.summitId ?? alternative.summitIdentityKey ?? "identity unavailable"} · route {alternative.routeId ?? alternative.routeIdentityKey ?? "identity unavailable"} · {alternative.dataSource ?? "provenance unavailable"} · {alternative.confidence ?? recommendation.provenance?.confidence ?? "estimated"} confidence</Text>
                      </TouchableOpacity>
                    ))}
                  </>
                )}
                <TouchableOpacity onPress={() => setImprovementDismissed(true)} style={s.improveSecondary} activeOpacity={0.8}>
                  <Text style={s.improveSecondaryText}>Keep current plan</Text>
                </TouchableOpacity>
              </Animated.View>
            );
          })()}

          {shellMode === "training" && (
            <View style={[s.card, { gap: 7 }]}>
              <Text style={s.sectionTitle}>TRAINING READINESS · PREVIEW</Text>
              {readinessProjection.available ? (
                <>
                  <Text style={s.manualHeadline}>
                    {readinessProjection.before} → {readinessProjection.after}
                    <Text style={{ color: T.green }}>
                      {" "}{readinessProjection.delta >= 0 ? "+" : ""}{readinessProjection.delta}
                    </Text>
                  </Text>
                  <Text style={s.improveCandidateMeta}>
                    Scenario: complete and record {readinessProjection.routeCount} verified outdoor {readinessProjection.routeCount === 1 ? "route" : "routes"}.
                  </Text>
                  <Text style={s.improveCandidateMeta}>{readinessProjection.explanation}</Text>
                </>
              ) : (
                <Text style={s.improveCandidateMeta}>{readinessProjection.reason}</Text>
              )}
            </View>
          )}

          {/* CTA */}
          <Animated.View entering={FadeInDown.delay(180).duration(350)}>
            <TouchableOpacity onPress={() => void handleSetGoal()} style={s.setGoalBtn} activeOpacity={0.85}>
              <CheckCircle size={17} color="#fff" />
              <Text style={s.setGoalBtnText}>Set as my Virtual Goal</Text>
            </TouchableOpacity>
            <Text style={{ fontSize: 11, fontFamily: "Inter_400Regular", color: T.textDim, textAlign: "center", marginTop: 6 }}>
              Your progress tracking will start from zero — log hikes as you complete them.
            </Text>
          </Animated.View>

          {fetchError ? (
            <View style={s.errorBanner}>
              <AlertTriangle size={13} color={T.orange} />
              <Text style={s.errorText}>{fetchError}</Text>
            </View>
          ) : null}
        </ScrollView>
      </LinearGradient>
    );
  }

  // ── Progress view (active goal tracker) ─────────────────────────────────────
  if (view === "progress" && activeExpedition?.targetMountain) {
    const tp = activeExpedition.targetMountain;
    const hills = activeExpedition.virtualHills;
    const score = activeExpedition.simulationScore ?? 0;
    const progress = activeExpedition.virtualHikeProgress;
    const elevPct = tp.totalElevationGain > 0 ? Math.min(1, progress.elevationGained / tp.totalElevationGain) : 0;
    const distPct = tp.totalDistance > 0 ? Math.min(1, progress.distanceCovered / tp.totalDistance) : 0;
    const sc = scoreColor(score);

    return (
      <View style={{ flex: 1, backgroundColor: BASECAMP.ink }}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: topPad, paddingBottom: botPad, paddingHorizontal: 16, gap: 14 }}>
          {/* Back */}
          <TouchableOpacity onPress={() => setView("browse")} style={s.backRow} activeOpacity={0.7}>
            <ArrowLeft size={16} color={BASECAMP.textMuted} />
            <Text style={s.backText}>Browse mountains</Text>
          </TouchableOpacity>

          {/* Goal header */}
          <Animated.View entering={FadeInDown.duration(350)}>
            <View style={[s.card, { gap: 4 }]}>
              <LinearGradient colors={[T.blueDim, "transparent"]} style={StyleSheet.absoluteFill} />
              <Text style={s.progressGoalLabel}>YOU'RE CHASING</Text>
              <Text style={s.progressGoalName}>{activeExpedition.challengeName}</Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 }}>
                <MapPin size={10} color={T.textDim} />
                <Text style={s.progressGoalSub}>Training in {activeExpedition.location}</Text>
              </View>
            </View>
          </Animated.View>

          {/* Progress bars */}
          <Animated.View entering={FadeInDown.delay(40).duration(350)}>
            <View style={s.card}>
              <Text style={s.sectionLabel}>YOUR REAL HIKE PROGRESS</Text>
              <View style={{ gap: 6 }}>
                <View style={s.progRow}>
                  <Text style={s.progBarLabel}>▲ Elevation gained</Text>
                  <Text style={s.progBarValue}>
                    <Text style={{ color: T.green, fontFamily: "Inter_700Bold" }}>{progress.elevationGained.toLocaleString()}m</Text>
                    {"  "}<Text style={{ color: T.textDim }}>of {tp.totalElevationGain.toLocaleString()}m</Text>
                  </Text>
                </View>
                <View style={s.barTrack}>
                  <View style={[s.barFill, { width: `${Math.round(elevPct * 100)}%` as `${number}%`, backgroundColor: T.green }]} />
                </View>
                <Text style={s.progPct}>{Math.round(elevPct * 100)}% of goal elevation</Text>
              </View>
              <View style={{ gap: 6, marginTop: 12 }}>
                <View style={s.progRow}>
                  <Text style={s.progBarLabel}>↔ Distance covered</Text>
                  <Text style={s.progBarValue}>
                    <Text style={{ color: T.orange, fontFamily: "Inter_700Bold" }}>{progress.distanceCovered.toFixed(1)}km</Text>
                    {"  "}<Text style={{ color: T.textDim }}>of {tp.totalDistance}km</Text>
                  </Text>
                </View>
                <View style={s.barTrack}>
                  <View style={[s.barFill, { width: `${Math.round(distPct * 100)}%` as `${number}%`, backgroundColor: T.orange }]} />
                </View>
                <Text style={s.progPct}>{Math.round(distPct * 100)}% of goal distance</Text>
              </View>
              {progress.hikesLogged > 0 && (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 10 }}>
                  <CheckCircle size={13} color={T.green} />
                  <Text style={{ fontSize: 13, fontFamily: "Inter_500Medium", color: T.green }}>
                    {progress.hikesLogged} {progress.hikesLogged === 1 ? "hike" : "hikes"} logged
                  </Text>
                </View>
              )}
              <TouchableOpacity onPress={() => { setLogElev(""); setLogDist(""); setLogSuccess(false); setLogModal(true); }} style={s.logHikeBtn} activeOpacity={0.85}>
                <Plus size={15} color="#fff" />
                <Text style={s.logHikeBtnText}>Log a Completed Hike</Text>
              </TouchableOpacity>
            </View>
          </Animated.View>

          {/* Hills */}
          {hills.length > 0 && (
            <Animated.View entering={FadeInDown.delay(80).duration(350)} style={{ gap: 8 }}>
              <Text style={s.sectionTitle}>{CUSTOM_EXPEDITION_LABELS.equivalent}</Text>
              {hills.slice(0, 2).map((hill, idx) => (
                <View key={hill.name} style={s.hillCard}>
                  <LinearGradient colors={[T.greenDim, "transparent"]} style={StyleSheet.absoluteFill} />
                  {hills.length >= 2 && <Text style={s.hillDay}>{idx === 0 ? "Saturday" : "Sunday"}</Text>}
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                    <View style={s.hillEmoji}><Text style={{ fontSize: 20 }}>{hill.emoji}</Text></View>
                    <View style={{ flex: 1 }}>
                      <Text style={s.hillName}>{hill.name}</Text>
                      <Text style={s.hillMeta}>{hill.surface} · {hill.grade} · {hill.distance}km away</Text>
                    </View>
                  </View>
                  <View style={s.hillStats}>
                    <HillStat value={`${hill.elevation}m`} label="per rep" />
                    <View style={s.hillStatDiv} />
                    <HillStat value={`×${hill.repeats}`} label="reps" />
                    <View style={s.hillStatDiv} />
                    <HillStat value={`${hill.totalElevation}m`} label="total gain" />
                  </View>
                </View>
              ))}
            </Animated.View>
          )}

          {/* Simulation score pill */}
          {score > 0 && (
            <Animated.View entering={FadeInDown.delay(120).duration(350)}>
              <View style={s.card}>
                <LinearGradient colors={[sc + "10", "transparent"]} style={StyleSheet.absoluteFill} />
                <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                  <ProgressRing score={score} size={48} strokeWidth={5} color={sc} />
                  <View style={{ flex: 1 }}>
                    <Text style={s.sectionLabel}>{CUSTOM_EXPEDITION_LABELS.matchScore}</Text>
                    <Text style={[s.scoreCaption, { color: sc }]}>{scoreLabel(score)} — {score}% match</Text>
                  </View>
                </View>
              </View>
            </Animated.View>
          )}

          {/* Change goal */}
          <Animated.View entering={FadeInDown.delay(160).duration(350)}>
            <TouchableOpacity onPress={() => setView("browse")} style={s.changeGoalBtn} activeOpacity={0.8}>
              <RefreshCw size={13} color={T.textMuted} />
              <Text style={s.changeGoalText}>Browse different mountains</Text>
            </TouchableOpacity>
          </Animated.View>
        </ScrollView>

        {/* Log hike modal */}
        <Modal visible={logModal} transparent animationType="slide" onRequestClose={() => setLogModal(false)}>
          <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
            <TouchableOpacity style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.55)" }} activeOpacity={1} onPress={() => !logSaving && setLogModal(false)} />
            <View style={s.modalSheet}>
              <LinearGradient colors={["#0F1D30", "#0A1628"]} style={StyleSheet.absoluteFill} />
              {logSuccess ? (
                <View style={{ alignItems: "center", paddingVertical: 28, gap: 10 }}>
                  <CheckCircle size={40} color={T.green} />
                  <Text style={{ fontSize: 17, fontFamily: "Inter_700Bold", color: T.white }}>Hike logged!</Text>
                  <Text style={{ fontSize: 13, color: T.textMuted, fontFamily: "Inter_400Regular" }}>Progress updated.</Text>
                </View>
              ) : (
                <>
                  <Text style={s.modalTitle}>Log a Completed Hike</Text>
                  <Text style={[s.modalSub, { marginBottom: 16 }]}>Record elevation and distance from a real outdoor hike toward your {activeExpedition.challengeName} goal.</Text>
                  <Text style={s.inputLabel}>Elevation Gain (metres) *</Text>
                  <TextInput style={s.input} value={logElev} onChangeText={setLogElev} keyboardType="numeric" placeholder="e.g. 650" placeholderTextColor={T.textDim} />
                  <Text style={[s.inputLabel, { marginTop: 12 }]}>Distance (km)</Text>
                  <TextInput style={s.input} value={logDist} onChangeText={setLogDist} keyboardType="numeric" placeholder="e.g. 12.5" placeholderTextColor={T.textDim} />
                  <TouchableOpacity onPress={() => void handleLogHike()} disabled={logSaving || !logElev || parseFloat(logElev) <= 0} style={[s.logHikeBtn, { marginTop: 18 }, (!logElev || parseFloat(logElev) <= 0) && { opacity: 0.4 }]} activeOpacity={0.85}>
                    {logSaving ? <ActivityIndicator color="#fff" size="small" /> : <Text style={s.logHikeBtnText}>Save Hike</Text>}
                  </TouchableOpacity>
                  <TouchableOpacity onPress={() => setLogModal(false)} style={{ marginTop: 8, alignItems: "center", paddingVertical: 10 }}>
                    <Text style={{ fontSize: 13, color: T.textMuted, fontFamily: "Inter_400Regular" }}>Cancel</Text>
                  </TouchableOpacity>
                </>
              )}
            </View>
          </KeyboardAvoidingView>
        </Modal>
      </View>
    );
  }

  // ── Browse view (default) ────────────────────────────────────────────────────

  /** Derive per-bundle progress from the active expedition. */
  function bundleProgress(bundle: VirtualBundle) {
    const isActive =
      activeExpedition?.challengeName?.toLowerCase() === bundle.goalMountain.toLowerCase();

    if (!isActive || !activeExpedition?.targetMountain) {
      return { progressPct: 0, elevationGained: 0, equivalentHills: bundle.exampleHills };
    }
    const gained = activeExpedition.virtualHikeProgress.elevationGained;
    const goal   = activeExpedition.targetMountain.totalElevationGain || bundle.totalElevationGain;
    const pct    = goal > 0 ? Math.min(100, Math.round((gained / goal) * 100)) : 0;
    const hills  = activeExpedition.virtualHills.map(h => h.name) ?? bundle.exampleHills;
    return { progressPct: pct, elevationGained: gained, equivalentHills: hills };
  }

  const filteredBundles = VIRTUAL_BUNDLES.filter(b => bundleMatchesRegion(b, selectedRegion));
  const filteredFeatured = featuredList.filter(ch => challengeMatchesRegion(ch.regions, selectedRegion));

  return (
    <View style={{ flex: 1, backgroundColor: BASECAMP.ink }}>
      {routeChooser}
      {mountainChooser}
      <ExpoImage
        source={require("../assets/images/hero-base-camp.png")}
        style={{ position: "absolute", top: 0, left: 0, right: 0, height: 260, opacity: 0.8 }}
        contentFit="cover"
      />
      <LinearGradient
        colors={[BASECAMP.ink + "00", BASECAMP.ink + "80", BASECAMP.ink]}
        style={{ position: "absolute", top: 0, left: 0, right: 0, height: 260 }}
      />
      <ScrollView ref={browseScrollRef} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingTop: topPad, paddingBottom: botPad }}>

        {/* ── Library hero ──────────────────────────────────────────────────
            The approved Expeditions presentation: what an expedition IS,
            stated once, over the objective artwork. The count is the real
            number of bundles this build ships, not a marketing figure. */}
        <Animated.View entering={FadeIn.duration(400)} style={{ paddingHorizontal: BASECAMP.gutter, marginBottom: 14 }}>
          <SREyebrow tone={EXPLORE.accent}>EXPEDITIONS</SREyebrow>
          <Text style={s.libraryTitle} numberOfLines={2}>Take on a real objective</Text>
          <Text style={s.librarySub}>
            Climb a legendary mountain using the real hills and routes around you.
            Every stage you complete moves you higher.
          </Text>
          <View style={s.libraryChips}>
            <SRStatusPill
              label={catalogueLoading ? "Loading expeditions" : `${featuredList.length} expeditions`}
              tone={EXPLORE.accent}
            />
            <SRStatusPill label="Custom builder" tone={BASECAMP.textMuted} />
          </View>
        </Animated.View>

        {/* ── Create a custom expedition ────────────────────────────────────
            Keep the entry point and its expanded form together at the top,
            before the browse filters and the expedition catalogue. */}
        <Animated.View entering={FadeInDown.delay(40).duration(400)} style={{ paddingHorizontal: 16, marginBottom: 22 }}>
          <TouchableOpacity
            style={s.createRouteCard}
            activeOpacity={0.85}
            onPress={() => setCustomSearchOpen(v => !v)}
            accessibilityRole="button"
            accessibilityLabel="Create Custom Expedition"
          >
            <ExpoImage
              source={require("../assets/images/hero-base-camp.png")}
              style={[StyleSheet.absoluteFill, { opacity: 0.26 }]}
              contentFit="cover"
            />
            <LinearGradient colors={["rgba(22,125,247,0.25)", "rgba(5,9,11,0.82)", "rgba(5,9,11,0.95)"]} style={StyleSheet.absoluteFill} start={{x: 0, y: 0}} end={{x: 1, y: 1}} />
            <View style={s.createRouteIconWrap}>
              <Plus size={21} color="#fff" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.createRouteTitle}>Create Custom Expedition</Text>
              <Text style={s.createRouteSub}>Pick any verified mountain and route, then build your own stage plan from the hill catalogue.</Text>
            </View>
            <ChevronRight size={16} color={EXPLORE.accent} />
          </TouchableOpacity>

          {/* Expandable custom search stays next to its entry point. */}
          {customSearchOpen && (
            <View style={[s.searchCard, { marginTop: 10 }]}>
              <LinearGradient colors={[T.blueDim, "transparent"]} style={StyleSheet.absoluteFill} />
              <View style={s.searchRow}>
                <Mountain size={14} color={T.blue} />
                <TextInput
                  style={[s.searchInput, { flex: 1 }]}
                  value={searchMountain}
                  onChangeText={updateSearchMountain}
                  onFocus={() => setShowMountainSuggestions(true)}
                  onBlur={() => setTimeout(() => setShowMountainSuggestions(false), 180)}
                  placeholder="Goal mountain (e.g. Mont Blanc)"
                  placeholderTextColor={T.textDim}
                  returnKeyType="next"
                  autoCorrect={false}
                />
              </View>
              {showMountainSuggestions && matchingMountains.length > 0 && (
                <View style={s.mountainSuggestions}>
                  {matchingMountains.map((name, index) => (
                    <TouchableOpacity
                      key={name}
                      activeOpacity={0.72}
                      onPress={() => selectSearchMountain(name)}
                      style={[
                        s.mountainSuggestionRow,
                        index < matchingMountains.length - 1 && s.mountainSuggestionBorder,
                      ]}
                    >
                      <Mountain size={13} color={T.blue} />
                      <Text style={s.mountainSuggestionText}>{name}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}
              <View style={[s.searchRow, { marginTop: 10 }]}>
                <MapPin size={14} color={T.green} />
                <TextInput
                  style={[s.searchInput, { flex: 1 }]}
                  value={searchRegion}
                  onChangeText={setSearchRegion}
                  placeholder="Your hiking region (e.g. Lake District)"
                  placeholderTextColor={T.textDim}
                  returnKeyType="search"
                  onSubmitEditing={submitCustomSearch}
                />
              </View>
              <View style={{ marginTop: 12 }}>
                <Text style={[s.inputLabel, { marginBottom: 6 }]}>Search radius</Text>
                <View style={s.chipRow}>
                  {[15, 30, 50, 80].map(r => (
                    <TouchableOpacity
                      key={r}
                      onPress={() => setSearchRadius(r)}
                      style={[s.chip, searchRadius === r && s.chipActive]}
                      activeOpacity={0.75}
                    >
                      <Text style={[s.chipText, searchRadius === r && s.chipTextActive]}>{r}km</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
              <ExpeditionDayCount value={customDays} onChange={setCustomDays} />
              {searchMountain.trim().length >= 2 && searchRegion.trim().length >= 2 && setupResolved && (
                <View style={{ flexDirection: "row", gap: 10, marginTop: 14 }}>
                  <TouchableOpacity testID="find-equivalent-summits" onPress={() => chooseCreationMode("automatic")} style={[s.choiceCard, { borderColor: T.green + "55" }]}>
                    <Text style={s.choiceTitle}>Find Equivalent Summits</Text>
                    <Text style={s.choiceCopy}>Use the unchanged deterministic planner and trusted route data.</Text>
                  </TouchableOpacity>
                  <TouchableOpacity testID="choose-your-own-summits" onPress={() => chooseCreationMode("manual")} style={[s.choiceCard, { borderColor: T.blue + "55" }]}>
                    <Text style={s.choiceTitle}>Choose Your Own Summits</Text>
                    <Text style={s.choiceCopy}>Build your route list and watch DNA update as you choose.</Text>
                  </TouchableOpacity>
                </View>
              )}
              <>
                <TouchableOpacity
                  onPress={submitCustomSearch}
                  accessibilityRole="button"
                  accessibilityLabel="Search for expedition mountain and routes"
                  testID="custom-expedition-search"
                  disabled={loading || customDays == null || searchMountain.trim().length < 2 || searchRegion.trim().length < 2}
                  style={[s.searchBtn, (loading || customDays == null || searchMountain.trim().length < 2 || searchRegion.trim().length < 2) && { opacity: 0.45 }]}
                  activeOpacity={0.85}>
                  <Search size={15} color="#fff" /><Text style={s.searchBtnText}>Search</Text>
                </TouchableOpacity>
                {(searchMountain.trim().length < 2 || searchRegion.trim().length < 2 || customDays == null) && (
                  <Text style={s.improveCandidateMeta}>Enter a goal mountain, your hiking region and the number of walking days to search.</Text>
                )}
              </>
            </View>
          )}
        </Animated.View>

        {/* ── Region filter pills ─────────────────────────────────────────── */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: 16, gap: 8, paddingBottom: 2 }}
          style={{ marginBottom: 16 }}
        >
          {FILTER_REGIONS.map(fr => {
            const active = selectedRegion === fr.name;
            return (
              <TouchableOpacity
                key={fr.name}
                onPress={() => setSelectedRegion(fr.name)}
                activeOpacity={0.8}
                style={[s.regionPill, active && s.regionPillActive]}
              >
                {fr.name === "All Regions"
                  ? <Globe size={11} color={active ? "#fff" : T.textMuted} />
                  : <Mountain size={11} color={active ? "#fff" : T.textMuted} />
                }
                <Text style={[s.regionPillText, active && s.regionPillTextActive]}>{fr.name}</Text>
              </TouchableOpacity>
            );
          })}

      </ScrollView>

        {/* ── Your expedition ──────────────────────────────────────────────
            The one already under way gets its own surface at the top: this
            screen's job for that expedition is to hand you back to Basecamp,
            not to sell it to you again. */}
        {isExpeditionActive && activeExpedition?.targetMountain && (() => {
          const gained = activeExpedition.virtualHikeProgress.elevationGained;
          const goal = activeExpedition.targetMountain.totalElevationGain || 1;
          const pct = Math.min(100, Math.round((gained / goal) * 100));
          return (
            <Animated.View entering={FadeInDown.duration(350)} style={{ paddingHorizontal: BASECAMP.gutter, marginBottom: 16 }}>
              <SRSectionHeader title="YOUR EXPEDITION" />
              <SRPanel
                radius={8.5}
                onPress={() => router.push("/(expedition)/base-camp" as any)}
                accessibilityLabel={`Continue ${activeExpedition.challengeName ?? "your expedition"}`}
                accessibilityHint="Opens Expedition Basecamp"
                style={{ marginTop: 9, overflow: "hidden" }}
              >
                <View style={{ height: 108, position: "relative", backgroundColor: BASECAMP.panelSub }}>
                  {activeCardArtwork?.key === cardArtworkKey && activeCardArtwork.uri && (
                    <ExpoImage
                      key={activeCardArtwork.uri}
                      source={{ uri: activeCardArtwork.uri }}
                      style={StyleSheet.absoluteFill}
                      contentFit="cover"
                    />
                  )}
                  <LinearGradient colors={["#0a111900", "#0a111999", "#0a1119"]} style={StyleSheet.absoluteFill} />
                  <View style={{ position: "absolute", left: 13, right: 13, bottom: 10 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", backgroundColor: EXPLORE.accent + "26", paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, borderWidth: 1, borderColor: EXPLORE.accent + "4D" }}>
                      <Play size={10} color={EXPLORE.accent} fill={EXPLORE.accent} />
                      <Text style={{ fontSize: 9.5, fontFamily: "Inter_700Bold", color: EXPLORE.accent, letterSpacing: 0.5, textTransform: "uppercase" }}>In progress</Text>
                    </View>
                    <Text style={{ marginTop: 6, ...TYPE.title, fontSize: 18, lineHeight: 21, color: "#fff" }} numberOfLines={1}>
                      {activeExpedition.challengeName ?? activeExpedition.targetMountain.name}
                    </Text>
                  </View>
                </View>
                <View style={{ paddingHorizontal: 13, paddingTop: 11, paddingBottom: 12 }}>
                  <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 10 }}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={{ fontSize: 11, color: BASECAMP.textMuted }} numberOfLines={1}>
                        {activeExpedition.virtualHikeProgress.hikesLogged} hike{activeExpedition.virtualHikeProgress.hikesLogged !== 1 && "s"} complete
                      </Text>
                      <Text style={{ marginTop: 2, fontSize: 13, fontFamily: "Inter_700Bold", color: BASECAMP.text }} numberOfLines={1}>
                        Training in {activeExpedition.location}
                      </Text>
                    </View>
                    <View style={{ alignItems: "flex-end", flexShrink: 0 }}>
                      <Text style={{ fontSize: 19, fontFamily: "Inter_800ExtraBold", color: EXPLORE.accent }}>{pct}%</Text>
                      <Text style={{ marginTop: 3, fontSize: 9.5, color: BASECAMP.textDim, fontFamily: "Inter_500Medium" }}>{gained.toLocaleString()} / {goal.toLocaleString()} m</Text>
                    </View>
                  </View>
                  <View style={{ marginTop: 10, height: 6, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.08)", overflow: "hidden" }}>
                    <View style={{ height: "100%", borderRadius: 3, backgroundColor: EXPLORE.accent, width: `${pct}%` as any }} />
                  </View>
                  <View style={{ marginTop: 12, width: "100%", height: 42, borderRadius: 6, backgroundColor: EXPLORE.accent, alignItems: "center", justifyContent: "center", flexDirection: "row", gap: 7 }}>
                    <Play size={13} color="#fff" fill="#fff" />
                    <Text style={{ fontSize: 13, fontFamily: "Inter_700Bold", color: "#fff" }}>Continue Expedition</Text>
                  </View>
                </View>
              </SRPanel>
            </Animated.View>
          );
        })()}

        {/* ── Error banner ─────────────────────────────────────────────────── */}
        {fetchError && (
          <View style={[s.errorBanner, { marginHorizontal: 16, marginBottom: 12 }]}>
            <AlertTriangle size={13} color={T.orange} />
            <Text style={s.errorText}>{fetchError}</Text>
          </View>
        )}

        {/* ── Browse by Region ────────────────────────────────────────────── */}
        {selectedRegion === "All Regions" && (
          <Animated.View entering={FadeInDown.delay(80).duration(400)} style={{ marginBottom: 26 }}>
            <View style={{ paddingHorizontal: 16, marginBottom: 12, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <Text style={s.sectionHeading}>Browse by Region</Text>
              <TouchableOpacity activeOpacity={0.75}>
                <Text style={s.viewAllText}>View all</Text>
              </TouchableOpacity>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: 16, gap: 10 }}
            >
              {BROWSE_REGIONS.map(r => {
                const featCh = featuredList.find(f => f.challengeId === r.challengeId && f.approved);
                const regionImgUri = approvedExpeditionArtwork(featCh, "thumbnail", API_BASE)
                  ?? `${API_BASE}/mountain-image?name=${encodeURIComponent(r.slug)}&width=240&height=160`;
                return (
                <TouchableOpacity
                  key={r.name}
                  style={s.browseRegionCard}
                  activeOpacity={0.85}
                  onPress={() => setSelectedRegion(r.name)}
                >
                  <ExpoImage
                    source={{ uri: regionImgUri ?? `${API_BASE}/mountain-image?name=${encodeURIComponent(r.slug)}&width=240&height=160` }}
                    style={StyleSheet.absoluteFill}
                    contentFit="cover"
                  />
                  <LinearGradient
                    colors={["transparent", "rgba(0,0,0,0.82)"]}
                    locations={[0.3, 1]}
                    style={StyleSheet.absoluteFill}
                  />
                  <View style={{ position: "absolute", bottom: 10, left: 10, right: 10 }}>
                    <Text style={{ fontSize: 13, fontFamily: "Inter_700Bold", color: "#fff" }}>{r.name}</Text>
                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 3 }}>
                      <Text style={{ fontSize: 10, fontFamily: "Inter_400Regular", color: "rgba(255,255,255,0.55)" }}>
                        {r.expeditions} expeditions
                      </Text>
                      <ChevronRight size={10} color="rgba(255,255,255,0.4)" />
                    </View>
                  </View>
                </TouchableOpacity>
                );
              })}
            </ScrollView>
          </Animated.View>
        )}

        {catalogueLoading && <ActivityIndicator style={{ marginBottom: 16 }} color={EXPLORE.accent} accessibilityLabel="Loading expeditions" />}
        {catalogueError && (
          <View style={{ paddingHorizontal: 16, marginBottom: 16 }}>
            <Text style={{ color: BASECAMP.textMuted }}>{catalogueError}</Text>
            <TouchableOpacity onPress={() => setCatalogueReload(value => value + 1)} accessibilityRole="button">
              <Text style={s.viewAllText}>Retry loading expeditions</Text>
            </TouchableOpacity>
          </View>
        )}
        {!catalogueLoading && !catalogueError && filteredFeatured.length === 0 && (
          <View style={{ paddingHorizontal: 16, marginBottom: 16 }}>
            <Text style={{ color: BASECAMP.textMuted }}>No active expeditions {selectedRegion === "All Regions" ? "are available yet." : "match this region."}</Text>
            {selectedRegion !== "All Regions" && <TouchableOpacity onPress={() => setSelectedRegion("All Regions")} accessibilityRole="button">
              <Text style={s.viewAllText}>View all regions</Text>
            </TouchableOpacity>}
          </View>
        )}
        {/* ── Active expedition catalogue ─────────────────────────────────── */}
        {filteredFeatured.length > 0 && (
          <Animated.View entering={FadeInDown.delay(120).duration(400)} style={{ marginBottom: 26 }}>
            <View style={{ paddingHorizontal: 16, marginBottom: 12, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <Text style={s.sectionHeading}>Expeditions</Text>
              <TouchableOpacity activeOpacity={0.75} onPress={() => setSelectedRegion("All Regions")} accessibilityRole="button" accessibilityLabel="View all active expeditions">
                <Text style={s.viewAllText}>View all</Text>
              </TouchableOpacity>
            </View>
            <View style={{ paddingHorizontal: 16, gap: 10 }}>
              <Text style={s.popularSub}>New · Summit stages marks the revised collection. Your existing plans keep their original stages and progress.</Text>
              {filteredFeatured.map(ch => (
                <TouchableOpacity
                  key={ch.challengeId}
                  style={s.popularCard}
                  activeOpacity={0.82}
                  onPress={() => setSelectedFeaturedId(ch.challengeId)}
                >
                  <LinearGradient colors={["rgba(255,255,255,0.025)", "transparent"]} style={StyleSheet.absoluteFill} />
                  {/* Thumbnail */}
                  <View style={s.popularThumb}>
                    <ExpoImage
                      source={{
                        uri: approvedExpeditionArtwork(ch, "thumbnail", API_BASE)
                          || mountainImageUri(ch.targetMountainName, { width: 160, height: 160 })!,
                      }}
                      style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, borderRadius: 6 }}
                      contentFit="cover"
                    />
                    {ch.featured && (
                      <View style={s.featuredBadge}>
                        <Text style={s.featuredBadgeText}>Featured</Text>
                      </View>
                    )}
                  </View>
                  {/* Content */}
                  <View style={{ flex: 1 }}>
                    <ExpeditionEditionBadge challengeId={ch.challengeId} />
                    <Text style={s.popularTitle} numberOfLines={1}>{ch.challengeName}</Text>
                    <Text style={s.popularSub} numberOfLines={1}>
                      {ch.targetMountainName}{ch.regions ? ` · ${ch.regions.split(",")[0].trim()}` : ""}
                    </Text>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 6 }}>
                      {ch.recommendedDays > 0 && (
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
                          <Clock size={10} color={T.textMuted} />
                          <Text style={s.popularMeta}>{ch.recommendedDays} Day{ch.recommendedDays !== 1 ? "s" : ""}</Text>
                        </View>
                      )}
                      {ch.difficulty && (
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
                          <Mountain size={10} color={T.textMuted} />
                          <Text style={s.popularMeta}>{ch.difficulty}</Text>
                        </View>
                      )}
                    </View>
                  </View>
                  {/* Score ring */}
                  {ch.adventureScore != null && (
                    <View style={s.scoreBadgeWrap}>
                      <ProgressRing
                        score={ch.adventureScore}
                        size={46}
                        strokeWidth={3}
                        color={scoreColor(ch.adventureScore)}
                        hideScore
                      />
                      <Text style={[s.scoreBadgeText, { color: scoreColor(ch.adventureScore) }]}>{ch.adventureScore}%</Text>
                    </View>
                  )}
                  <ChevronRight size={14} color="rgba(255,255,255,0.18)" />
                </TouchableOpacity>
              ))}
            </View>
          </Animated.View>
        )}

        {/* ── All Expeditions (bundles) ────────────────────────────────────── */}
        {filteredBundles.length > 0 && (
          <Animated.View entering={FadeInDown.delay(160).duration(400)} style={{ marginBottom: 10 }}>
            <View style={{ paddingHorizontal: 16, marginBottom: 12 }}>
              <Text style={s.sectionHeading}>
                {selectedRegion === "All Regions" ? "All Expeditions" : `${selectedRegion} Expeditions`}
              </Text>
            </View>
            <View style={{ paddingHorizontal: 16 }}>
              {filteredBundles.map((bundle, idx) => {
                const locked = !isSubscribed;
                const prog = bundleProgress(bundle);
                return (
                  <Animated.View key={bundle.id} entering={FadeInDown.delay(80 + idx * 30).duration(400)}>
                    <VirtualMountainCard
                      bundle={bundle}
                      locked={locked}
                      onPress={() => handleBundleTap(bundle)}
                      progressPct={prog.progressPct}
                      elevationGained={prog.elevationGained}
                      equivalentHills={prog.equivalentHills}
                    />
                  </Animated.View>
                );
              })}
            </View>
          </Animated.View>
        )}

        {/* ── Legend bar ───────────────────────────────────────────────────── */}
        <View style={{ paddingHorizontal: 16, paddingTop: 4, paddingBottom: 8 }}>
          <View style={s.legendBar}>
            <View style={{ flex: 1, gap: 6 }}>
              <Text style={s.legendTitle}>DIFFICULTY GUIDE</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {[
                  { label: "Easy",     color: T.green },
                  { label: "Moderate", color: T.blue },
                  { label: "Hard",     color: T.orange },
                  { label: "Expert",   color: T.red },
                ].map(({ label, color }) => (
                  <View key={label} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                    <View style={{ width: 7, height: 7, borderRadius: 3.5, backgroundColor: color }} />
                    <Text style={s.legendItem}>{label}</Text>
                  </View>
                ))}
              </View>
            </View>
            <View style={{ width: 1, alignSelf: "stretch", backgroundColor: "rgba(255,255,255,0.07)" }} />
            <View style={{ gap: 6 }}>
              <Text style={s.legendTitle}>ROUTE TYPES</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                {[
                  { label: "Trek",      color: "#FF9030" },
                  { label: "Alpine",    color: "#3ECF75" },
                  { label: "Technical", color: "#9B7FD4" },
                  { label: "Classic",   color: "#20CFCF" },
                ].map(({ label, color }) => (
                  <View key={label} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                    <View style={{ width: 7, height: 7, borderRadius: 2, backgroundColor: color }} />
                    <Text style={s.legendItem}>{label}</Text>
                  </View>
                ))}
              </View>
            </View>
          </View>
        </View>

      </ScrollView>

      {/* Upsell modal */}
      <Modal visible={upsellVisible} transparent animationType="fade" onRequestClose={() => setUpsellVisible(false)}>
        <TouchableOpacity style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "flex-end" }} activeOpacity={1} onPress={() => setUpsellVisible(false)}>
          <View style={s.upsellSheet}>
            <LinearGradient colors={["#0F1D30", "#0A1628"]} style={StyleSheet.absoluteFill} />
            <View style={{ width: 40, height: 4, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.2)", alignSelf: "center", marginBottom: 20 }} />
            <View style={s.upsellIconWrap}>
              <Lock size={24} color={T.orange} />
            </View>
            <Text style={s.upsellTitle}>Unlock all mountains</Text>
            <Text style={s.upsellSub}>
              Premium gives you access to every bundle — Everest, Matterhorn, Aconcagua, and more — plus unlimited custom searches.
            </Text>
            <View style={s.upsellBullets}>
              {["9 additional mountain bundles", "Unlimited custom search", "Any mountain, any region"].map(t => (
                <View key={t} style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <CheckCircle size={13} color={T.green} />
                  <Text style={{ fontSize: 13, fontFamily: "Inter_400Regular", color: T.textMuted }}>{t}</Text>
                </View>
              ))}
            </View>
            <TouchableOpacity onPress={() => { setUpsellVisible(false); router.push("/paywall"); }} style={s.upsellBtn} activeOpacity={0.85}>
              <Star size={15} color="#fff" />
              <Text style={s.upsellBtnText}>Unlock Premium</Text>
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setUpsellVisible(false)} style={{ marginTop: 10, alignItems: "center", paddingVertical: 10 }}>
              <Text style={{ fontSize: 13, color: T.textMuted, fontFamily: "Inter_400Regular" }}>Maybe later</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </Modal>

      <ChallengeDetailSheet
        challengeId={selectedFeaturedId}
        onClose={() => setSelectedFeaturedId(null)}
        readinessInput={readinessInput}
        readinessEnabled={shellMode === "training"}
        onStart={(challenge) => {
          setSelectedFeaturedId(null);
          // Commit directly to the challenge's pre-built stages —
          // no need to search for new hills since they are already defined.
          const region = challenge.regions?.split(/[,/]/)[0]?.trim()
            ?? activeExpedition?.location
            ?? "United Kingdom";
          const hills: NearbyHill[] = challenge.stages.map(signatureStageToNearbyHill);
          const stageTotals = signatureChallengeTarget(challenge.stages);
          if (!stageTotals) {
            Alert.alert("Challenge unavailable", "The local stages need complete ascent and distance figures before this expedition can start.");
            return;
          }
          void startExpedition({
            challengeId:        challenge.challengeId,
            challengeName:      challenge.challengeName,
            targetMountainName: challenge.targetMountainName,
            targetMountain: {
              name:               challenge.targetMountainName,
              country:            region,
              summitElevation:    0,
              totalElevationGain: stageTotals.ascentM,
              totalDistance:      stageTotals.distanceKm,
              estimatedDays:      challenge.selfPaced ? 0 : Math.min(2, Math.max(1, challenge.recommendedDays)),
              difficulty:         (challenge.difficulty as TargetMountain["difficulty"]) ?? "Hard",
              altitudeExposure:   "None" as const,
            },
            virtualHills:    hills,
            simulationScore: challenge.dnaMatchScore ?? undefined,
            location:        region,
            maxRadius:       searchRadius,
            fitnessLevel:    activeExpedition?.fitnessLevel ?? "Average",
          }).then(() => router.replace("/(expedition)/base-camp" as any));
        }}
      />
    </View>
  );
}

// BundleCard removed — replaced by VirtualMountainCard component

// ── Mini components ────────────────────────────────────────────────────────────

function StatCell({ value, label, accent }: { value: string; label: string; accent: string }) {
  return (
    <View style={{ alignItems: "center", flex: 1 }}>
      <Text style={{ fontSize: 14, fontFamily: "Inter_700Bold", color: accent }}>{value}</Text>
      <Text style={{ fontSize: 10, fontFamily: "Inter_400Regular", color: T.textDim, marginTop: 1 }}>{label}</Text>
    </View>
  );
}

function HillStat({ value, label }: { value: string; label: string }) {
  return (
    <View style={{ alignItems: "center", flex: 1 }}>
      <Text style={{ fontSize: 12, fontFamily: "Inter_700Bold", color: T.white }}>{value}</Text>
      <Text style={{ fontSize: 10, fontFamily: "Inter_400Regular", color: T.textDim, marginTop: 1 }}>{label}</Text>
    </View>
  );
}

// ── Styles ─────────────────────────────────────────────────────────────────────

const s = StyleSheet.create({
  libraryTitle: { marginTop: 6, ...TYPE.hero, fontSize: 29, lineHeight: 33, letterSpacing: -0.6, color: BASECAMP.text },
  librarySub: { marginTop: 6, ...TYPE.small, fontSize: 12.5, lineHeight: 17, color: BASECAMP.textMuted, maxWidth: 300 },
  libraryChips: { marginTop: 11, flexDirection: "row", flexWrap: "wrap", gap: 6 },

  continueBody: { padding: 13 },
  continueTop: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  continueName: { ...TYPE.title, fontSize: 18, lineHeight: 22, color: BASECAMP.text },
  continueSub: { marginTop: 2, ...TYPE.caption, fontSize: 11, color: BASECAMP.textDim },
  continueLogged: { marginTop: 4, flexDirection: "row", alignItems: "center", gap: 4 },
  continueLoggedText: { fontSize: 11, fontFamily: "Inter_600SemiBold", color: EXPLORE.verified },
  continueScore: { alignItems: "center", flexShrink: 0 },
  continueScoreValue: { fontSize: 20, lineHeight: 24, fontFamily: "Inter_700Bold" },
  continueScoreLabel: { fontSize: 9, fontFamily: "Inter_600SemiBold", color: BASECAMP.textDim, letterSpacing: 0.6 },
  continueCta: {
    marginTop: 12, minHeight: 42, borderRadius: 6,
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7,
    backgroundColor: EXPLORE.accent,
  },
  continueCtaText: { ...TYPE.bodyBold, fontSize: 13, color: EXPLORE.accentInk },

  choiceCard: { ...SURFACE.panel, flex: 1, minHeight: 132, borderRadius: 7, padding: 13, gap: 7 },
  choiceTitle: { ...TYPE.title, fontSize: 13, lineHeight: 17, color: BASECAMP.text },
  choiceCopy: { ...TYPE.small, flex: 1, fontSize: 11, lineHeight: 16, color: BASECAMP.textMuted },
  choiceActive: { ...TYPE.smallBold, fontSize: 10, color: EXPLORE.accent },
  manualHeadline: { ...TYPE.metricLg, color: EXPLORE.accent },
  manualRouteRow: { ...SURFACE.panelSub, flexDirection: "row", alignItems: "center", gap: 10, marginTop: 10, padding: 10, borderRadius: 5 },
  manualRouteChosen: { borderColor: EXPLORE.accent + "66", backgroundColor: EXPLORE.accent + "11" },
  manualRouteName: { ...TYPE.smallBold, fontSize: 13, color: BASECAMP.text },
  manualAdd: { ...TYPE.smallBold, fontSize: 11, color: EXPLORE.accent },
  // Header
  heroTitle: { ...TYPE.title, color: BASECAMP.text, marginTop: 4 },
  heroSub: { ...TYPE.small, fontSize: 12, lineHeight: 17, color: BASECAMP.textMuted, marginTop: 3 },

  // Page header buttons
  headerIconBtn: {
    ...SURFACE.glass,
    width: 34, height: 34, borderRadius: RADIUS.pill,
    alignItems: "center", justifyContent: "center",
  },

  // Legend bar
  legendBar: {
    ...SURFACE.panelSub,
    borderRadius: 8,
    padding: 16,
    flexDirection: "row",
    gap: 16,
    alignItems: "flex-start",
  },
  legendTitle: {
    ...TYPE.eyebrow, color: BASECAMP.textDim,
  },
  legendItem: {
    ...TYPE.small, fontSize: 11, color: BASECAMP.textMuted,
  },

  // Active goal banner
  activeGoalBanner: {
    backgroundColor: "transparent", borderRadius: 8,
    borderWidth: 1, borderColor: T.blue + "40",
    padding: 16, flexDirection: "row", alignItems: "center", gap: 12, overflow: "hidden",
  },
  activeGoalLabel: { fontSize: 11, fontFamily: "Inter_600SemiBold", color: T.blue, marginBottom: 2 },
  activeGoalName: { fontSize: 18, fontFamily: "Inter_700Bold", color: T.white },
  activeGoalSub: { fontSize: 13, fontFamily: "Inter_400Regular", color: T.textMuted, marginTop: 1 },

  // Section labels
  sectionTitle: { ...TYPE.eyebrow, color: BASECAMP.textDim },
  sectionLabel: { ...TYPE.eyebrow, color: BASECAMP.textDim, marginBottom: 10 },

  // Search card
  searchCard: {
    ...SURFACE.panelSub,
    padding: 14, overflow: "hidden",
  },
  searchRow: { flexDirection: "row", alignItems: "center", gap: 8, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.06)", paddingBottom: 10 },
  searchInput: { ...TYPE.body, color: BASECAMP.text },
  mountainSuggestions: {
    backgroundColor: BASECAMP.panelSub,
    borderWidth: 1,
    borderColor: EXPLORE.accent + "40",
    borderRadius: 6,
    marginTop: 6,
    overflow: "hidden",
  },
  mountainSuggestionRow: {
    minHeight: 42,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    paddingHorizontal: 12,
  },
  mountainSuggestionBorder: {
    borderBottomWidth: 1,
    borderBottomColor: "rgba(255,255,255,0.07)",
  },
  mountainSuggestionText: {
    flex: 1,
    fontSize: 13,
    fontFamily: "Inter_500Medium",
    color: T.white,
  },
  searchBtn: {
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8,
    backgroundColor: EXPLORE.accent, borderRadius: 6,
    paddingVertical: 12, marginTop: 12,
  },
  searchBtnText: { ...TYPE.title, fontSize: 14, color: "#fff" },

  // Bundle card
  bundleCard: {
    backgroundColor: "#0F1D30", borderRadius: 7,
    borderWidth: 1, borderColor: "rgba(255,255,255,0.07)",
    padding: 14, marginBottom: 10, overflow: "hidden",
  },
  bundleEmoji: { width: 52, height: 52, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  bundleMountainName: { fontSize: 15, fontFamily: "Inter_700Bold", color: T.white },
  bundleRegion: { fontSize: 11, fontFamily: "Inter_400Regular", color: T.textMuted },
  bundleTagline: { fontSize: 12, fontFamily: "Inter_400Regular", color: T.textDim, marginTop: 3, lineHeight: 16 },
  bundleHills: { fontSize: 11, fontFamily: "Inter_500Medium", color: T.green, marginTop: 2 },
  bundleSummit: { fontSize: 13, fontFamily: "Inter_700Bold", color: T.blue },
  bundleSummitLabel: { fontSize: 9, fontFamily: "Inter_400Regular", color: T.textDim },
  lockBadge: { width: 26, height: 26, borderRadius: 8, backgroundColor: T.orangeDim, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: T.orange + "40" },

  // Cards
  card: {
    ...SURFACE.panelSub,
    borderRadius: 8,
    padding: 16, overflow: "hidden",
  },
  badge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 7, borderWidth: 1 },
  badgeText: { fontSize: 10, fontFamily: "Inter_600SemiBold" },
  statsRow: {
    flexDirection: "row", alignItems: "center",
    backgroundColor: "#142236", borderRadius: 5,
    paddingVertical: 10, paddingHorizontal: 6, marginTop: 10,
  },
  statDiv: { width: 1, height: 28, backgroundColor: "rgba(255,255,255,0.07)" },
  notesText: { fontSize: 12, fontFamily: "Inter_400Regular", color: T.textMuted, lineHeight: 18, marginTop: 6 },

  // Mountain header
  mountainIconWrap: { width: 40, height: 40, borderRadius: 11, backgroundColor: T.blueDim, alignItems: "center", justifyContent: "center" },
  mountainTitle: { ...TYPE.title, fontSize: 17, color: BASECAMP.text },
  mountainSub: { ...TYPE.small, fontSize: 12, color: BASECAMP.textMuted },

  // Signature browse cards (horizontal scroll on Mountains browse)
  sigBrowseCard: {
    width: 190, height: 178, backgroundColor: "#120D20", borderRadius: 7,
    borderWidth: 1, borderColor: "rgba(139,92,246,0.22)",
    overflow: "hidden",
  },
  sigBrowseBadge: {
    backgroundColor: "rgba(139,92,246,0.28)", borderRadius: 5,
    paddingHorizontal: 6, paddingVertical: 2,
    borderWidth: 1, borderColor: "rgba(139,92,246,0.45)",
  },
  sigBrowseBadgeText: { fontSize: 7, fontFamily: "Inter_700Bold", color: "#C4AAEE", letterSpacing: 1 },
  sigBrowseTitle: { fontSize: 13, fontFamily: "Inter_700Bold", color: "#fff", lineHeight: 17 },
  sigBrowseMtn: { fontSize: 10, fontFamily: "Inter_400Regular", color: T.textDim, flex: 1 },

  // Signature challenge card
  sigCard: {
    backgroundColor: "transparent", borderRadius: 8,
    borderWidth: 1, borderColor: "rgba(139,92,246,0.25)",
    padding: 16, gap: 0, overflow: "hidden",
  },
  sigBadge: {
    flexDirection: "row", alignItems: "center", gap: 4,
    backgroundColor: "rgba(139,92,246,0.10)", borderRadius: 8,
    paddingHorizontal: 8, paddingVertical: 4,
    borderWidth: 1, borderColor: "rgba(139,92,246,0.25)",
    alignSelf: "flex-start",
  },
  sigBadgeText: { fontSize: 11, fontFamily: "Inter_600SemiBold", color: T.purple },
  sigTitle: { fontSize: 18, fontFamily: "Inter_700Bold", color: T.white, marginBottom: 4, marginTop: 4 },
  sigRoute: { fontSize: 13, fontFamily: "Inter_500Medium", color: T.purple, marginBottom: 6 },
  sigSummary: { fontSize: 13, fontFamily: "Inter_400Regular", color: T.textMuted, lineHeight: 19, marginBottom: 12 },
  sigStage: {
    backgroundColor: "rgba(255,255,255,0.02)", borderRadius: 6,
    padding: 12, marginBottom: 8, marginTop: 4,
    borderWidth: 1, borderColor: "rgba(255,255,255,0.05)",
  },
  sigDayBubble: {
    width: 36, height: 36, borderRadius: 18,
    backgroundColor: T.purple + "15",
    alignItems: "center", justifyContent: "center",
    borderWidth: 1, borderColor: T.purple + "30",
  },
  sigDayBubbleText: { fontSize: 13, fontFamily: "Inter_600SemiBold", color: T.purple },
  sigStageName: { fontSize: 14, fontFamily: "Inter_600SemiBold", color: T.white },
  sigStageMeta: { fontSize: 12, fontFamily: "Inter_400Regular", color: T.textMuted, marginTop: 2 },
  sigStatPill: { fontSize: 12, fontFamily: "Inter_500Medium", color: T.textDim, backgroundColor: "rgba(255,255,255,0.04)", paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  sigLimitations: {
    backgroundColor: T.orange + "0F", borderRadius: 6, padding: 12, marginTop: 12,
    borderWidth: 1, borderColor: T.orange + "20",
  },
  sigLimitationText: { fontSize: 12, fontFamily: "Inter_400Regular", color: T.textDim, lineHeight: 17, marginTop: 2 },

  // Hills
  hillCard: {
    ...SURFACE.panel,
    borderRadius: 8, padding: 16, gap: 10, overflow: "hidden",
  },
  hillDay: { ...TYPE.smallBold, fontSize: 11, color: EXPLORE.accent },
  hillEmoji: { width: 42, height: 42, borderRadius: RADIUS.pill, backgroundColor: EXPLORE.accentDim, alignItems: "center", justifyContent: "center" },
  hillName: { ...TYPE.title, fontSize: 14, lineHeight: 18, color: BASECAMP.text },
  hillMeta: { ...TYPE.small, fontSize: 11, color: BASECAMP.textMuted, marginTop: 1 },
  hillStats: { ...SURFACE.panelSub, flexDirection: "row", alignItems: "center", borderRadius: 4.5, paddingVertical: 8, paddingHorizontal: 6 },
  hillStatDiv: { width: 1, height: 20, backgroundColor: "rgba(255,255,255,0.07)" },
  routeType: { ...TYPE.small, fontSize: 11, color: BASECAMP.textDim },

  // Score
  scoreCaption: { ...TYPE.small, fontSize: 12, lineHeight: 17, marginTop: 2, color: BASECAMP.textMuted },
  dimRow: { paddingVertical: 8 },
  dimRowBorder: { borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.07)" },
  dimLabel: { ...TYPE.smallBold, fontSize: 12, color: BASECAMP.text },
  dimPct: { ...TYPE.smallBold, fontSize: 12 },
  dimBarTrack: { height: 4, backgroundColor: BASECAMP.panelSub, borderRadius: 3, overflow: "hidden" },
  dimBarFill: { height: 4, borderRadius: 3 },
  improveCard: {
    ...SURFACE.panel, borderRadius: 8,
    borderColor: EXPLORE.accent + "55", padding: 15, gap: 10,
  },
  improveTitle: { ...TYPE.title, fontSize: 17, color: BASECAMP.text },
  improveIntro: { ...TYPE.small, fontSize: 12, color: BASECAMP.textMuted },
  improveMetrics: { flexDirection: "row", gap: 10 },
  improveMetricLabel: { ...TYPE.smallBold, fontSize: 11, color: BASECAMP.textDim },
  improveMetricValue: { ...TYPE.title, fontSize: 16, color: BASECAMP.text, marginTop: 4 },
  improveRemaining: { ...TYPE.small, fontSize: 11, color: BASECAMP.textMuted, marginTop: 2 },
  improveCandidate: { ...SURFACE.panelSub, borderRadius: 6, padding: 12, gap: 4 },
  improveCandidateLabel: { fontSize: 11, fontFamily: "Inter_600SemiBold", color: T.green },
  improveCandidateName: { fontSize: 16, fontFamily: "Inter_700Bold", color: T.white },
  improveCandidateMeta: { ...TYPE.small, fontSize: 12, color: BASECAMP.textMuted, lineHeight: 18 },
  improvePrimary: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: EXPLORE.accent, borderRadius: 6, paddingVertical: 12 },
  improvePrimaryText: { ...TYPE.title, fontSize: 14, color: "#fff" },
  improveSecondary: { alignItems: "center", paddingVertical: 10 },
  improveSecondaryText: { fontSize: 13, fontFamily: "Inter_600SemiBold", color: T.blue },
  alternativeRow: { ...SURFACE.panelSub, flexDirection: "row", justifyContent: "space-between", alignItems: "center", borderRadius: 6, padding: 12, marginTop: -4 },
  alternativeName: { ...TYPE.smallBold, fontSize: 13, color: BASECAMP.text, flex: 1 },
  alternativeMeta: { ...TYPE.small, fontSize: 11, color: BASECAMP.textMuted },

  // CTA
  setGoalBtn: {
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8,
    backgroundColor: EXPLORE.accent, borderRadius: 7, paddingVertical: 14,
  },
  setGoalBtnText: { ...TYPE.title, fontSize: 15, color: "#fff" },

  // Progress view
  progressGoalLabel: { ...TYPE.eyebrow, color: EXPLORE.accent },
  progressGoalName: { ...TYPE.hero, fontSize: 24, lineHeight: 28, color: BASECAMP.text, marginTop: 4 },
  progressGoalSub: { ...TYPE.small, fontSize: 12, color: BASECAMP.textMuted, marginTop: 1 },
  progRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  progBarLabel: { ...TYPE.smallBold, fontSize: 12, color: BASECAMP.text },
  progBarValue: { ...TYPE.small, fontSize: 12 },
  barTrack: { height: 7, backgroundColor: BASECAMP.panelSub, borderRadius: 4, overflow: "hidden" },
  barFill: { height: 7, borderRadius: 4 },
  progPct: { ...TYPE.small, fontSize: 11, color: BASECAMP.textDim },
  logHikeBtn: {
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7,
    backgroundColor: EXPLORE.accent, borderRadius: 6, paddingVertical: 11, marginTop: 14,
  },
  logHikeBtnText: { ...TYPE.smallBold, fontSize: 13, color: "#fff" },
  changeGoalBtn: {
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7,
    paddingVertical: 12, borderRadius: 6,
    backgroundColor: BASECAMP.panelSub, borderWidth: 1, borderColor: "rgba(255,255,255,0.07)",
  },
  changeGoalText: { ...TYPE.smallBold, fontSize: 13, color: BASECAMP.textMuted },

  // Customise panel
  customisePill: {
    flexDirection: "row", alignItems: "center", gap: 4,
    backgroundColor: T.blueDim, borderRadius: 4,
    paddingHorizontal: 8, paddingVertical: 4,
    borderWidth: 1, borderColor: T.blue + "40",
  },
  customisePillText: { fontSize: 11, fontFamily: "Inter_600SemiBold", color: T.blue },
  customisePanel: {
    backgroundColor: "#0A1628", borderRadius: 7,
    borderWidth: 1, borderColor: "rgba(255,255,255,0.07)",
    padding: 14, marginTop: 6, gap: 0,
  },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    ...SURFACE.panelSub,
    paddingHorizontal: 13, paddingVertical: 7, borderRadius: 5,
  },
  chipActive: { backgroundColor: EXPLORE.accent + "22", borderColor: EXPLORE.accent + "50" },
  chipText: { ...TYPE.smallBold, fontSize: 12, color: BASECAMP.textMuted },
  chipTextActive: { color: EXPLORE.accent },
  regenerateBtn: {
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8,
    backgroundColor: T.blue, borderRadius: 6, paddingVertical: 11, marginTop: 14,
  },
  regenerateBtnText: { fontSize: 13, fontFamily: "Inter_700Bold", color: "#fff" },

  // Navigation
  backRow: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: 4 },
  backText: { ...TYPE.smallBold, fontSize: 13, color: BASECAMP.textMuted },

  // Error
  errorBanner: {
    flexDirection: "row", alignItems: "center", gap: 8,
    backgroundColor: T.orange + "12", borderRadius: 5, padding: 12,
    borderWidth: 1, borderColor: T.orange + "30",
  },
  errorText: { fontSize: 12, fontFamily: "Inter_400Regular", color: T.textMuted, flex: 1 },

  // Modal
  modalSheet: {
    backgroundColor: BASECAMP.ink,
    borderTopLeftRadius: 11, borderTopRightRadius: 11,
    borderTopWidth: 1, borderColor: "rgba(255,255,255,0.08)",
    padding: 24, paddingBottom: 40, overflow: "hidden",
  },
  modalTitle: { ...TYPE.title, fontSize: 17, color: BASECAMP.text, marginBottom: 4 },
  modalSub: { ...TYPE.small, fontSize: 13, color: BASECAMP.textMuted, lineHeight: 18 },
  inputLabel: { ...TYPE.smallBold, fontSize: 12, color: BASECAMP.textMuted, marginBottom: 6 },
  input: {
    backgroundColor: BASECAMP.panelSub, borderRadius: 10,
    borderWidth: 1, borderColor: "rgba(255,255,255,0.08)",
    color: T.white, fontFamily: "Inter_400Regular", fontSize: 15,
    paddingHorizontal: 13, paddingVertical: 11,
  },

  // Upsell
  upsellSheet: {
    backgroundColor: "#0F1D30",
    borderTopLeftRadius: 12, borderTopRightRadius: 12,
    borderTopWidth: 1, borderColor: "rgba(255,255,255,0.08)",
    padding: 24, paddingBottom: 44, overflow: "hidden",
  },
  upsellIconWrap: { width: 60, height: 60, borderRadius: 18, backgroundColor: T.orangeDim, alignItems: "center", justifyContent: "center", alignSelf: "center", marginBottom: 14 },
  upsellTitle: { ...TYPE.title, fontSize: 20, color: BASECAMP.text, textAlign: "center", marginBottom: 8 },
  upsellSub: { ...TYPE.small, fontSize: 13, color: BASECAMP.textMuted, textAlign: "center", lineHeight: 19, marginBottom: 16 },
  upsellBullets: { gap: 8, marginBottom: 20 },
  upsellBtn: {
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8,
    backgroundColor: EXPLORE.accent, borderRadius: 7, paddingVertical: 14,
  },
  upsellBtnText: { ...TYPE.title, fontSize: 15, color: "#fff" },

  // Region filter pills
  regionPill: {
    ...SURFACE.panelSub,
    flexDirection: "row", alignItems: "center", gap: 5,
    paddingHorizontal: 12, paddingVertical: 7, borderRadius: RADIUS.sm / 2,
  },
  regionPillActive: {
    backgroundColor: EXPLORE.accent,
    borderColor: EXPLORE.accent,
  },
  regionPillText: {
    ...TYPE.smallBold, fontSize: 11.5, color: BASECAMP.textMuted,
  },
  regionPillTextActive: {
    color: BASECAMP.text,
  },

  // Section headings (larger than sectionTitle)
  sectionHeading: {
    ...TYPE.title, fontSize: 15, letterSpacing: -0.1, color: BASECAMP.text,
  },
  viewAllText: {
    ...TYPE.smallBold, fontSize: 13, color: EXPLORE.accent,
  },

  // Create Custom Route card
  createRouteCard: {
    flexDirection: "row", alignItems: "center", gap: 12,
    backgroundColor: "#0D1B2E", borderRadius: 8,
    borderWidth: 1, borderColor: "rgba(29,78,148,0.4)",
    padding: 14, overflow: "hidden",
  },
  createRouteIconWrap: {
    width: 42, height: 42, borderRadius: 12,
    backgroundColor: T.blue,
    alignItems: "center", justifyContent: "center",
  },
  createRouteTitle: {
    fontSize: 15, fontFamily: "Inter_700Bold", color: T.white,
  },
  createRouteSub: {
    fontSize: 12, fontFamily: "Inter_400Regular", color: T.textMuted,
    lineHeight: 17, marginTop: 2,
  },

  // Browse by Region cards
  browseRegionCard: {
    width: 160, height: 130, borderRadius: 7,
    overflow: "hidden", backgroundColor: BASECAMP.ink,
  },

  // Popular Expedition list cards
  popularCard: {
    ...SURFACE.panel,
    flexDirection: "row", alignItems: "center", gap: 12,
    borderRadius: 8.5, padding: 10, overflow: "hidden",
  },
  popularThumb: {
    width: 68, height: 68, borderRadius: RADIUS.md / 2,
    backgroundColor: BASECAMP.ink, overflow: "hidden",
  },
  popularTitle: {
    ...TYPE.title, fontSize: 16, lineHeight: 20, color: BASECAMP.text,
  },
  popularSub: {
    ...TYPE.small, fontSize: 12, lineHeight: 16, color: BASECAMP.textMuted, marginTop: 2,
  },
  popularMeta: {
    ...TYPE.smallBold, fontSize: 11, color: BASECAMP.textMuted,
  },
  featuredBadge: {
    position: "absolute", bottom: 4, left: 4,
    backgroundColor: T.purple + "CC", borderRadius: 4,
    paddingHorizontal: 5, paddingVertical: 2,
  },
  featuredBadgeText: {
    fontSize: 7, fontFamily: "Inter_700Bold", color: "#fff", letterSpacing: 0.5,
  },
  scoreBadgeWrap: {
    width: 46, height: 46, alignItems: "center", justifyContent: "center",
    position: "relative",
  },
  scoreBadgeText: {
    position: "absolute",
    fontSize: 10, fontFamily: "Inter_700Bold",
  },
});
