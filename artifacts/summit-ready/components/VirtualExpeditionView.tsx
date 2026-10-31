/**
 * VirtualExpeditionView
 *
 * Shown on the Plan tab when summitGoal.mode === "virtual".
 * Fetches POST /api/virtual-expedition on first load (or on manual refresh),
 * caches the result onto summitGoal via patchGoal, then renders:
 *   - Target mountain card (name, country, notes)
 *   - Recommended hill(s) — single or Sat/Sun weekend pairing
 *   - Overall Physical Simulation Score with threshold label
 *   - Per-dimension breakdown with altitude context note
 *   - Manual "Refresh recommendation" action
 */

import { useAuth } from "@clerk/expo";
import { Mountain, RefreshCw, MapPin, Info, AlertTriangle } from "lucide-react-native";
import { LinearGradient } from "expo-linear-gradient";
import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";

import type { NearbyHill, SimulationScoreBreakdown, SummitGoal, TargetMountain } from "@/context/AppContext";
import { T } from "@/constants/theme";
import {
  VerifiedRouteChooser,
  type VerifiedTargetRouteChoice,
} from "@/components/VerifiedRouteChooser";
import {
  VerifiedMountainChooser,
  type VerifiedMountainChoice,
} from "@/components/VerifiedMountainChooser";
import {
  buildExpeditionStageRouteIntelligence,
  buildTrainingRouteIntelligence,
} from "@/utils/routeConsumerAdapters";
import { fetchCanonicalRouteRecord, hydrateCanonicalRouteRecords } from "@/utils/canonicalRouteApi";
import type { CanonicalRouteRecord } from "@/utils/routeIntelligence";

const API_BASE = process.env.EXPO_PUBLIC_DOMAIN
  ? `https://${process.env.EXPO_PUBLIC_DOMAIN}/api`
  : "/api";

// ── Score helpers ──────────────────────────────────────────────────────────────

function scoreLabel(score: number): string {
  if (score >= 80) return "Excellent";
  if (score >= 60) return "Good";
  if (score >= 40) return "Partial";
  return "Weak";
}

function scoreColor(score: number): string {
  if (score >= 80) return T.green;
  if (score >= 60) return T.blue;
  if (score >= 40) return T.orange;
  return T.red;
}

function scoreDimColor(score: number): string {
  if (score >= 70) return T.green;
  if (score >= 40) return T.orange;
  return T.red;
}

// ── Dimension metadata ────────────────────────────────────────────────────────

const DIMENSIONS: { key: keyof SimulationScoreBreakdown; label: string; emoji: string }[] = [
  { key: "elevation",       label: "Elevation gain",      emoji: "▲" },
  { key: "duration",        label: "Duration & distance", emoji: "⏱" },
  { key: "altitude",        label: "Altitude",            emoji: "⛰" },
  { key: "consecutiveDays", label: "Consecutive days",    emoji: "📅" },
];

// ── API response types ────────────────────────────────────────────────────────

interface VirtualExpeditionResponse {
  targetProfile: TargetMountain & { notes?: string | null };
  recommendedHills: NearbyHill[];
  simulationScore: number;
  scoreBreakdown: SimulationScoreBreakdown;
  provenance?: SummitGoal["virtualExpeditionProvenance"];
  canonicalRouteRecords?: import("@/utils/routeIntelligence").CanonicalRouteRecord[];
}

interface PendingVirtualExpeditionRequest {
  targetMountain: string;
  userLocation: string;
  radius: number;
  requireVerifiedRouteSelection: true;
  targetRouteIdentityKey?: string;
  targetRouteId?: string;
  targetCountry?: string;
  targetRegion?: string;
}

// ── Props ─────────────────────────────────────────────────────────────────────

interface VirtualExpeditionViewProps {
  summitGoal: SummitGoal;
  patchGoal: (updates: Partial<SummitGoal>) => Promise<void>;
  insets: { top: number; bottom: number };
}

// ── Component ─────────────────────────────────────────────────────────────────

export function VirtualExpeditionView({ summitGoal, patchGoal, insets }: VirtualExpeditionViewProps) {
  const { getToken } = useAuth();
  const hasCachedData =
    !!summitGoal.simulationScore &&
    !!summitGoal.targetMountain &&
    !!summitGoal.simulationScoreBreakdown;

  // Start in loading state when there is no cached data so the spinner renders
  // immediately on the first frame, before useEffect fires the fetch.
  const [loading, setLoading] = useState(!hasCachedData);
  const [error, setError] = useState<string | null>(null);
  const [routeChoices, setRouteChoices] = useState<VerifiedTargetRouteChoice[]>([]);
  const [routeChooserOpen, setRouteChooserOpen] = useState<boolean>(false);
  const [pendingRequest, setPendingRequest] = useState<PendingVirtualExpeditionRequest | null>(null);
  const [mountainChoices, setMountainChoices] = useState<VerifiedMountainChoice[]>([]);
  const [mountainChooserOpen, setMountainChooserOpen] = useState<boolean>(false);
  const [canonicalRecords, setCanonicalRecords] = useState<CanonicalRouteRecord[]>([]);

  useEffect(() => {
    if (!hasCachedData || canonicalRecords.length > 0) return;
    const references = [
      {
        routeId: summitGoal.virtualExpeditionProvenance?.selectedTargetRouteId,
        mountainId: summitGoal.virtualExpeditionProvenance?.targetMountainId,
      },
      ...(summitGoal.virtualHills ?? []).map(hill => ({
        routeId: hill.routeIdentityKey?.startsWith("sde:route:") ? hill.routeIdentityKey : null,
        mountainId: hill.summitIdentityKey?.startsWith("sde:mountain:") ? hill.summitIdentityKey : null,
      })),
    ];
    void hydrateCanonicalRouteRecords(references).then(setCanonicalRecords);
  }, [hasCachedData, canonicalRecords.length, summitGoal.virtualHills, summitGoal.virtualExpeditionProvenance]);

  async function fetchExpedition(
    force = false,
    retryRequest?: PendingVirtualExpeditionRequest,
  ) {
    if (!force && hasCachedData) return;
    setLoading(true);
    setError(null);
    try {
      const selectedRouteKey = summitGoal.virtualExpeditionProvenance
        ?.selectedTargetRouteIdentityKey ?? undefined;
      const selectedRouteId = summitGoal.virtualExpeditionProvenance
        ?.selectedTargetRouteId ?? undefined;
      const requestBody: PendingVirtualExpeditionRequest = retryRequest ?? {
        targetMountain: summitGoal.mountainName,
        userLocation: summitGoal.location,
        radius: summitGoal.maxRadius ?? 30,
        requireVerifiedRouteSelection: true,
        ...(selectedRouteKey ? { targetRouteIdentityKey: selectedRouteKey } : {}),
        ...(selectedRouteId ? { targetRouteId: selectedRouteId } : {}),
      };
      const token = await getToken({ skipCache: true });
      if (!token) throw new Error("Your sign-in has expired. Please sign in again before building an expedition.");
      const res = await fetch(`${API_BASE}/virtual-expedition`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(requestBody),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({})) as {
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
          setPendingRequest(requestBody);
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
          setPendingRequest(requestBody);
          setRouteChooserOpen(true);
          return;
        }
        if (res.status === 401) throw new Error("Your sign-in has expired. Please sign in again before building an expedition.");
        throw new Error(body.error ?? `Server error ${res.status}`);
      }
      const data: VirtualExpeditionResponse = await res.json();
      setRouteChooserOpen(false);
      setRouteChoices([]);
      setPendingRequest(null);
      setMountainChooserOpen(false);
      setMountainChoices([]);
      await patchGoal({
        targetMountain: data.targetProfile,
        simulationScore: data.simulationScore,
        simulationScoreBreakdown: data.scoreBreakdown,
        virtualHills: data.recommendedHills,
        ...(data.provenance
          ? { virtualExpeditionProvenance: data.provenance }
          : {}),
      });
      const lookups = [
        data.provenance?.selectedTargetRouteId && data.provenance?.targetMountainId
          ? {
              routeId: data.provenance.selectedTargetRouteId,
              mountainId: data.provenance.targetMountainId,
            }
          : null,
        ...data.recommendedHills.map(hill =>
          hill.routeIdentityKey?.startsWith("sde:route:") &&
          hill.summitIdentityKey?.startsWith("sde:mountain:")
            ? { routeId: hill.routeIdentityKey, mountainId: hill.summitIdentityKey }
            : null,
        ),
      ].filter((lookup): lookup is { routeId: string; mountainId: string } => Boolean(lookup));
      const fetchedRecords = await Promise.all(
        lookups.map(lookup => fetchCanonicalRouteRecord(lookup.routeId, lookup.mountainId)),
      );
      setCanonicalRecords(
        fetchedRecords
          .map(result => result.record)
          .filter((record): record is CanonicalRouteRecord => Boolean(record)),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't load expedition data. Check your connection.");
    } finally {
      setLoading(false);
    }
  }

  // Auto-fetch on first render if no cached data
  useEffect(() => { void fetchExpedition(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const topPad = Platform.OS === "web" ? 56 : insets.top + 16;
  const botPad = Platform.OS === "web" ? 120 : insets.bottom + 120;

  const routeChooser = (
    <VerifiedRouteChooser
      visible={routeChooserOpen}
      routes={routeChoices}
      onClose={() => {
        if (hasCachedData) setRouteChooserOpen(false);
      }}
      onSelect={(route) => {
        if (!pendingRequest) return;
        setRouteChooserOpen(false);
        void fetchExpedition(true, {
          ...pendingRequest,
          targetRouteIdentityKey: route.identityKey,
          ...(route.routeId ? { targetRouteId: route.routeId } : {}),
        });
      }}
    />
  );
  const mountainChooser = (
    <VerifiedMountainChooser
      visible={mountainChooserOpen}
      candidates={mountainChoices}
      onClose={() => {
        setMountainChooserOpen(false);
        setPendingRequest(null);
        if (!hasCachedData) setError("Mountain selection cancelled.");
      }}
      onSelect={(candidate) => {
        if (!pendingRequest) return;
        setMountainChooserOpen(false);
        void fetchExpedition(true, {
          ...pendingRequest,
          targetCountry: candidate.country,
          ...(candidate.region ? { targetRegion: candidate.region } : {}),
        });
      }}
    />
  );

  if ((routeChooserOpen || mountainChooserOpen) && !hasCachedData) {
    return (
      <LinearGradient colors={T.bgGrad} style={{ flex: 1 }}>
        {routeChooser}
        {mountainChooser}
      </LinearGradient>
    );
  }

  // ── Loading state ────────────────────────────────────────────────────────────
  if (loading && !hasCachedData) {
    return (
      <LinearGradient colors={T.bgGrad} style={{ flex: 1 }}>
        {routeChooser}
        {mountainChooser}
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 16 }}>
          <View style={{ width: 56, height: 56, borderRadius: 18, backgroundColor: T.blueDim, alignItems: "center", justifyContent: "center" }}>
            <Mountain size={26} color={T.blue} />
          </View>
          <ActivityIndicator color={T.blue} size="small" />
          <Text style={{ fontSize: 14, fontFamily: "Inter_400Regular", color: T.textMuted }}>
            Building your expedition plan…
          </Text>
        </View>
      </LinearGradient>
    );
  }

  // ── Error state (no cached data) ─────────────────────────────────────────────
  if (error && !hasCachedData) {
    return (
      <LinearGradient colors={T.bgGrad} style={{ flex: 1 }}>
        {routeChooser}
        {mountainChooser}
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 16, paddingHorizontal: 32 }}>
          <View style={{ width: 56, height: 56, borderRadius: 18, backgroundColor: T.redDim, alignItems: "center", justifyContent: "center" }}>
            <AlertTriangle size={26} color={T.red} />
          </View>
          <Text style={{ fontSize: 16, fontFamily: "Inter_700Bold", color: T.white, textAlign: "center" }}>
            Couldn't load expedition
          </Text>
          <Text style={{ fontSize: 13, fontFamily: "Inter_400Regular", color: T.textMuted, textAlign: "center", lineHeight: 19 }}>
            {error}
          </Text>
          <TouchableOpacity
            onPress={() => void fetchExpedition(true)}
            style={{ paddingHorizontal: 22, paddingVertical: 12, borderRadius: 12 / 2, backgroundColor: T.blue }}
          >
            <Text style={{ fontSize: 14, fontFamily: "Inter_700Bold", color: "#fff" }}>Try again</Text>
          </TouchableOpacity>
        </View>
      </LinearGradient>
    );
  }

  // ── Main render (has cached data) ────────────────────────────────────────────
  const target = summitGoal.targetMountain!;
  const score = summitGoal.simulationScore!;
  const breakdown = summitGoal.simulationScoreBreakdown!;
  const hills = summitGoal.virtualHills ?? [];
  const isWeekend = hills.length >= 2;
  const sc = scoreColor(score);

  // Altitude context: show explanatory note when altitude score is low and the
  // target is meaningfully higher than what local hills can replicate.
  const maxLocalASL = hills.reduce<number>((m, h) => Math.max(m, h.summitElevationASL ?? 0), 0);
  const showAltitudeNote = breakdown.altitude < 50 && target.summitElevation > 1500;
  const targetRouteIdentityKey =
    summitGoal.virtualExpeditionProvenance?.selectedTargetRouteId
      ?? summitGoal.virtualExpeditionProvenance?.selectedTargetRouteIdentityKey
      ?? null;
  const targetRouteName =
    summitGoal.virtualExpeditionProvenance?.selectedTargetRouteName ?? null;
  const targetRouteIntelligence = buildTrainingRouteIntelligence(
    targetRouteIdentityKey,
    canonicalRecords,
  );

  return (
    <LinearGradient colors={T.bgGrad} style={{ flex: 1 }}>
      {routeChooser}
      {mountainChooser}
      <ScrollView
        contentContainerStyle={{ paddingTop: topPad, paddingBottom: botPad, paddingHorizontal: 16, gap: 14 }}
        showsVerticalScrollIndicator={false}
      >
        {/* ── Screen heading ──────────────────────────────────────────── */}
        <Animated.View entering={FadeInDown.delay(0).duration(400)}>
          <Text style={s.screenTitle}>Virtual Expedition</Text>
          <Text style={s.screenSub}>
            Simulating {summitGoal.mountainName} from {summitGoal.location}
          </Text>
        </Animated.View>

        {/* ── Target mountain card ─────────────────────────────────────── */}
        <Animated.View entering={FadeInDown.delay(40).duration(400)}>
          <View style={s.card}>
            <LinearGradient colors={[T.blueDim, "transparent"]} style={StyleSheet.absoluteFill} />
            <View style={s.cardHeader}>
              <View style={s.cardIconWrap}>
                <Mountain size={18} color={T.blue} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.cardTitle}>{target.name}</Text>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 5, marginTop: 2 }}>
                  <MapPin size={11} color={T.textDim} />
                  <Text style={s.cardSub}>{target.country}</Text>
                </View>
              </View>
              <View style={[s.diffBadge, { backgroundColor: diffColor(target.difficulty) + "22", borderColor: diffColor(target.difficulty) + "50" }]}>
                <Text style={[s.diffText, { color: diffColor(target.difficulty) }]}>{target.difficulty}</Text>
              </View>
            </View>

            {/* Stats row */}
            <View style={s.statsRow}>
              <StatChip label="Summit" value={`${target.summitElevation}m`} />
              <View style={s.statDivider} />
              <StatChip label="Gain" value={`${target.totalElevationGain}m`} />
              <View style={s.statDivider} />
              <StatChip label="Distance" value={`${target.totalDistance}km`} />
              <View style={s.statDivider} />
              <StatChip label="Days" value={`${target.estimatedDays}`} />
            </View>

            <View style={s.routeReference}>
              <Text style={s.routeReferenceLabel}>TARGET ROUTE REFERENCE</Text>
              <Text style={s.routeReferenceValue}>
                {targetRouteName ?? targetRouteIdentityKey ?? "No canonical route selected"}
              </Text>
              <Text style={s.routeReferenceHint}>
                {targetRouteIdentityKey
                  ? targetRouteIntelligence.matches.availability === "unavailable"
                    ? "Mountain DNA unavailable until verified target and local route records are available."
                    : "Mountain DNA recommendations are based on verified route facts."
                  : "Choose a verified target route to compare local recommendations without name matching."}
              </Text>
            </View>

            {/* Route notes */}
            {target.notes ? (
              <Text style={s.notes}>{target.notes}</Text>
            ) : null}
          </View>
        </Animated.View>

        {/* ── Recommended hill(s) ──────────────────────────────────────── */}
        <Animated.View entering={FadeInDown.delay(80).duration(400)}>
          <Text style={s.sectionLabel}>YOUR SIMULATION HILLS</Text>
          {isWeekend ? (
            <View style={{ gap: 8 }}>
              {hills.slice(0, 2).map((hill, idx) => (
                <HillCard
                  key={hill.routeIdentityKey ?? `${hill.name}-${idx}`}
                  hill={hill}
                  canonicalRecords={canonicalRecords}
                  targetRouteId={targetRouteIdentityKey}
                  dayLabel={idx === 0 ? "Saturday" : "Sunday"}
                />
              ))}
            </View>
          ) : (
            hills.slice(0, 1).map(hill => (
                <HillCard key={hill.routeIdentityKey ?? hill.name} hill={hill} canonicalRecords={canonicalRecords} targetRouteId={targetRouteIdentityKey} />
            ))
          )}
        </Animated.View>

        {/* ── Overall simulation score ─────────────────────────────────── */}
        <Animated.View entering={FadeInDown.delay(120).duration(400)}>
          <View style={[s.card, { alignItems: "center", paddingVertical: 24 }]}>
            <LinearGradient
              colors={[sc + "18", "transparent"]}
              style={StyleSheet.absoluteFill}
            />
            <Text style={s.sectionLabel}>PHYSICAL SIMULATION SCORE</Text>
            <Text style={[s.scoreBig, { color: sc }]}>{score}</Text>
            <View style={[s.scoreLabelBadge, { backgroundColor: sc + "22", borderColor: sc + "40" }]}>
              <Text style={[s.scoreLabelText, { color: sc }]}>{scoreLabel(score)}</Text>
            </View>
            <Text style={s.scoreCaption}>
              {score >= 80
                ? `Your training on local hills closely matches what ${target.name} demands.`
                : score >= 60
                ? `You're covering the key demands well. Keep building elevation and distance.`
                : score >= 40
                ? `Good foundation. Focus on increasing weekly elevation and back-to-back sessions.`
                : `Your local hills have real limitations for this target — see the breakdown below.`}
            </Text>
          </View>
        </Animated.View>

        {/* ── Per-dimension breakdown ──────────────────────────────────── */}
        <Animated.View entering={FadeInDown.delay(160).duration(400)}>
          <Text style={s.sectionLabel}>SCORE BREAKDOWN</Text>
          <View style={s.card}>
            {DIMENSIONS.map((dim, idx) => {
              const val = breakdown[dim.key] as number;
              const dc = scoreDimColor(val);
              const isAltitude = dim.key === "altitude";
              return (
                <View
                  key={dim.key}
                  style={[s.dimRow, idx < DIMENSIONS.length - 1 && s.dimRowBorder]}
                >
                  <View style={{ flex: 1, gap: 6 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                      <Text style={s.dimEmoji}>{dim.emoji}</Text>
                      <Text style={s.dimLabel}>{dim.label}</Text>
                      <Text style={[s.dimPct, { color: dc }]}>{val}%</Text>
                    </View>
                    {/* Bar */}
                    <View style={s.dimBarTrack}>
                      <View style={[s.dimBarFill, { width: `${val}%` as any, backgroundColor: dc }]} />
                    </View>
                    {/* Altitude context note */}
                    {isAltitude && showAltitudeNote && (
                      <View style={s.altNote}>
                        <Info size={11} color={T.orange} style={{ marginTop: 1 }} />
                        <Text style={s.altNoteText}>
                          {maxLocalASL > 0
                            ? `Your local hills reach ~${maxLocalASL}m ASL — ${target.name} summits at ${target.summitElevation}m. Altitude preparation can't be replicated by local hills alone. Consider altitude tents or a pre-trip acclimatisation week.`
                            : `${target.name} summits at ${target.summitElevation}m. Local training hills can't replicate high-altitude conditions. Consider altitude acclimatisation before your expedition.`}
                        </Text>
                      </View>
                    )}
                  </View>
                </View>
              );
            })}
          </View>
        </Animated.View>

        {/* ── Refresh action ───────────────────────────────────────────── */}
        <Animated.View entering={FadeInDown.delay(200).duration(400)}>
          <TouchableOpacity
            onPress={() => void fetchExpedition(true)}
            activeOpacity={0.75}
            disabled={loading}
            style={s.refreshBtn}
          >
            {loading
              ? <ActivityIndicator color={T.textMuted} size="small" />
              : <RefreshCw size={14} color={T.textMuted} />
            }
            <Text style={s.refreshText}>
              {loading ? "Refreshing…" : "Refresh recommendation"}
            </Text>
          </TouchableOpacity>
          <Text style={s.refreshHint}>
            Use this if you change location or want a new hill suggestion.
          </Text>
        </Animated.View>

        {/* ── Inline error banner (shown if refresh fails but cached data exists) */}
        {error && hasCachedData && (
          <View style={s.errorBanner}>
            <AlertTriangle size={13} color={T.orange} />
            <Text style={s.errorBannerText}>{error}</Text>
          </View>
        )}
      </ScrollView>
    </LinearGradient>
  );
}

// ── Sub-components ─────────────────────────────────────────────────────────────

function StatChip({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ alignItems: "center", flex: 1 }}>
      <Text style={{ fontSize: 15, fontFamily: "Inter_700Bold", color: T.white }}>{value}</Text>
      <Text style={{ fontSize: 10, fontFamily: "Inter_400Regular", color: T.textDim, marginTop: 1, textTransform: "uppercase", letterSpacing: 0.5 }}>{label}</Text>
    </View>
  );
}

function HillCard({
  hill,
  canonicalRecords,
  targetRouteId,
  dayLabel,
}: {
  hill: NearbyHill;
  canonicalRecords: readonly CanonicalRouteRecord[];
  targetRouteId?: string | null;
  dayLabel?: string;
}) {
  const intelligence = buildExpeditionStageRouteIntelligence(hill, canonicalRecords, targetRouteId);
  const reference = intelligence.reference;
  return (
    <View style={s.hillCard}>
      <LinearGradient colors={[T.greenDim, "transparent"]} style={StyleSheet.absoluteFill} />
      {dayLabel && (
        <Text style={s.hillDay}>{dayLabel}</Text>
      )}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View style={s.hillIconWrap}>
          <Text style={{ fontSize: 20 }}>{hill.emoji}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={s.hillName}>{hill.name}</Text>
          <Text style={s.hillSub}>{hill.surface} · {hill.grade} · {hill.distance}km away</Text>
          <Text style={[
            s.routeTrust,
            reference.status === "verified" && { color: T.green },
            reference.status === "degraded" && { color: T.orange },
          ]}>
            {reference.label}
          </Text>
           <Text style={s.routeTrust}>
             {intelligence.dna.availability === "unavailable"
               ? "Mountain DNA unavailable until both routes are verified"
               : "Mountain DNA analogue available"}
           </Text>
           {intelligence.dna.matches[0]?.whyMatched.length ? (
             <Text style={s.routeTrust}>
               Why this route: {intelligence.dna.matches[0].whyMatched.join(" · ")}
             </Text>
           ) : null}
        </View>
      </View>
      <View style={s.hillStats}>
        <HillStat value={`${hill.elevation}m`} label="per rep" />
        <View style={s.hillStatDivider} />
        <HillStat value={`×${hill.repeats}`} label="reps" />
        <View style={s.hillStatDivider} />
        <HillStat value={`${hill.totalElevation}m`} label="total gain" />
        {hill.summitElevationASL ? (
          <>
            <View style={s.hillStatDivider} />
            <HillStat value={`${hill.summitElevationASL}m`} label="summit ASL" />
          </>
        ) : null}
      </View>
    </View>
  );
}

function HillStat({ value, label }: { value: string; label: string }) {
  return (
    <View style={{ alignItems: "center", flex: 1 }}>
      <Text style={{ fontSize: 14, fontFamily: "Inter_700Bold", color: T.white }}>{value}</Text>
      <Text style={{ fontSize: 10, fontFamily: "Inter_400Regular", color: T.textDim, marginTop: 1 }}>{label}</Text>
    </View>
  );
}

// ── Difficulty colour helper ───────────────────────────────────────────────────

function diffColor(diff: string): string {
  if (diff === "Easy")    return T.green;
  if (diff === "Moderate") return T.blue;
  if (diff === "Hard")    return T.orange;
  return "#FF4444"; // Alpine
}

// ── Styles ─────────────────────────────────────────────────────────────────────

const s = StyleSheet.create({
  screenTitle: {
    fontSize: 24, fontFamily: "Inter_700Bold", color: T.white, marginBottom: 4,
  },
  screenSub: {
    fontSize: 13, fontFamily: "Inter_400Regular", color: T.textMuted, lineHeight: 18,
  },
  sectionLabel: {
    fontSize: 10, fontFamily: "Inter_700Bold", color: T.textDim,
    letterSpacing: 1.3, textTransform: "uppercase", marginBottom: 8,
  },
  card: {
    backgroundColor: T.card, borderRadius: 16 / 2,
    borderWidth: 1, borderColor: T.border,
    padding: 16, overflow: "hidden",
  },
  cardHeader: {
    flexDirection: "row", alignItems: "center", gap: 10, marginBottom: 12,
  },
  cardIconWrap: {
    width: 38, height: 38, borderRadius: 11,
    backgroundColor: T.blueDim, alignItems: "center", justifyContent: "center",
  },
  cardTitle: {
    fontSize: 16, fontFamily: "Inter_700Bold", color: T.white,
  },
  cardSub: {
    fontSize: 12, fontFamily: "Inter_400Regular", color: T.textMuted,
  },
  diffBadge: {
    paddingHorizontal: 9, paddingVertical: 4, borderRadius: 8, borderWidth: 1,
  },
  diffText: {
    fontSize: 11, fontFamily: "Inter_600SemiBold",
  },
  statsRow: {
    flexDirection: "row", alignItems: "center",
    backgroundColor: T.surface, borderRadius: 12 / 2,
    paddingVertical: 12, paddingHorizontal: 6,
    marginBottom: 12,
  },
  statDivider: {
    width: 1, height: 30, backgroundColor: T.border,
  },
  notes: {
    fontSize: 13, fontFamily: "Inter_400Regular", color: T.textMuted, lineHeight: 19,
  },
  routeReference: {
    marginTop: 2,
    padding: 11,
    borderRadius: 10 / 2,
    backgroundColor: T.surface,
    borderWidth: 1,
    borderColor: T.border,
  },
  routeReferenceLabel: {
    fontSize: 9,
    fontFamily: "Inter_700Bold",
    color: T.textDim,
    letterSpacing: 1,
  },
  routeReferenceValue: {
    marginTop: 4,
    fontSize: 12,
    fontFamily: "Inter_600SemiBold",
    color: T.text,
  },
  routeReferenceHint: {
    marginTop: 3,
    fontSize: 11,
    lineHeight: 16,
    fontFamily: "Inter_400Regular",
    color: T.textMuted,
  },

  // Hill card
  hillCard: {
    backgroundColor: T.card, borderRadius: 14 / 2,
    borderWidth: 1, borderColor: T.border,
    padding: 14, gap: 10, overflow: "hidden",
  },
  hillDay: {
    fontSize: 10, fontFamily: "Inter_700Bold", color: T.green,
    textTransform: "uppercase", letterSpacing: 1, marginBottom: -4,
  },
  hillIconWrap: {
    width: 44, height: 44, borderRadius: 13,
    backgroundColor: T.greenDim,
    alignItems: "center", justifyContent: "center",
  },
  hillName: {
    fontSize: 15, fontFamily: "Inter_700Bold", color: T.white,
  },
  hillSub: {
    fontSize: 12, fontFamily: "Inter_400Regular", color: T.textMuted, marginTop: 1,
  },
  routeTrust: {
    marginTop: 3,
    fontSize: 10,
    fontFamily: "Inter_600SemiBold",
    color: T.textDim,
  },
  hillStats: {
    flexDirection: "row", alignItems: "center",
    backgroundColor: T.surface, borderRadius: 10 / 2,
    paddingVertical: 10, paddingHorizontal: 6,
  },
  hillStatDivider: { width: 1, height: 26, backgroundColor: T.border },

  // Score
  scoreBig: {
    fontSize: 64, fontFamily: "Inter_700Bold", lineHeight: 70, marginTop: 8,
  },
  scoreLabelBadge: {
    paddingHorizontal: 14, paddingVertical: 5, borderRadius: 10,
    borderWidth: 1, marginTop: 8, marginBottom: 10,
  },
  scoreLabelText: {
    fontSize: 14, fontFamily: "Inter_700Bold",
  },
  scoreCaption: {
    fontSize: 13, fontFamily: "Inter_400Regular", color: T.textMuted,
    textAlign: "center", lineHeight: 19, paddingHorizontal: 8,
  },

  // Dimensions
  dimRow: {
    paddingVertical: 12,
  },
  dimRowBorder: {
    borderBottomWidth: 1, borderBottomColor: T.border,
  },
  dimEmoji: {
    fontSize: 13,
  },
  dimLabel: {
    fontSize: 13, fontFamily: "Inter_500Medium", color: T.text, flex: 1,
  },
  dimPct: {
    fontSize: 13, fontFamily: "Inter_700Bold",
  },
  dimBarTrack: {
    height: 5, backgroundColor: T.surface, borderRadius: 3, overflow: "hidden",
  },
  dimBarFill: {
    height: 5, borderRadius: 3,
  },
  altNote: {
    flexDirection: "row", gap: 6, alignItems: "flex-start",
    backgroundColor: T.orange + "10", borderRadius: 8 / 2,
    padding: 9, marginTop: 4,
    borderWidth: 1, borderColor: T.orange + "25",
  },
  altNoteText: {
    fontSize: 12, fontFamily: "Inter_400Regular", color: T.textMuted,
    lineHeight: 17, flex: 1,
  },

  // Refresh
  refreshBtn: {
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8,
    paddingVertical: 13, borderRadius: 14 / 2,
    backgroundColor: T.surface, borderWidth: 1, borderColor: T.border,
  },
  refreshText: {
    fontSize: 14, fontFamily: "Inter_500Medium", color: T.textMuted,
  },
  refreshHint: {
    fontSize: 11, fontFamily: "Inter_400Regular", color: T.textDim,
    textAlign: "center", marginTop: 6,
  },
  errorBanner: {
    flexDirection: "row", alignItems: "center", gap: 8,
    backgroundColor: T.orange + "12", borderRadius: 10 / 2, padding: 12,
    borderWidth: 1, borderColor: T.orange + "30",
  },
  errorBannerText: {
    fontSize: 12, fontFamily: "Inter_400Regular", color: T.textMuted, flex: 1,
  },
});
