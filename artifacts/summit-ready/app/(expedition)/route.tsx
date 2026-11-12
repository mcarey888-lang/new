/**
 * Route — expedition route sections screen.
 * Matches reference design: mountain photo hero with summit stats,
 * Route Overview / Local Adventure tabs, and a scrollable sections list
 * built from the AI expedition plan or virtual hills as a fallback.
 */

import {
  Mountain, MapPin, ChevronRight, TrendingUp, Clock, Flag,
  Layers, Navigation, CheckCircle, AlertTriangle,
} from "lucide-react-native";
import { ExpoMountainArtworkImage as ExpoImage } from "@/components/MountainArtworkImage";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import React, { useState } from "react";
import {
  Platform, ScrollView, StyleSheet, Text,
  TouchableOpacity, View,
} from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useApp } from "@/context/AppContext";
import { T } from "@/constants/theme";
import { logUsageMilestone, useScreenView } from "@/lib/analytics";
import type { NearbyHill } from "@/context/AppContext";
import { englishPlaceName } from "@/utils/placeNames";
import { hasApprovedMountainImage, mountainImageUri } from "@/utils/mountainImage";

const API_BASE = process.env.EXPO_PUBLIC_DOMAIN
  ? `https://${process.env.EXPO_PUBLIC_DOMAIN}/api`
  : "/api";

const PILL_OFFSET = 52;

type TabKey = "route" | "local";

// ── Helpers ────────────────────────────────────────────────────────────────────

const ROUTE_TYPE_COLOR: Record<string, string> = {
  trek:      T.orange,
  alpine:    T.green,
  technical: "#9B7FD4",
  classic:   "#20CFCF",
};

function routeTypeColor(hill: NearbyHill): string {
  const g = hill.grade?.toLowerCase() ?? "";
  if (g.includes("alpine")) return ROUTE_TYPE_COLOR.alpine;
  if (g.includes("hard"))   return ROUTE_TYPE_COLOR.technical;
  if (g.includes("easy"))   return ROUTE_TYPE_COLOR.trek;
  return ROUTE_TYPE_COLOR.classic;
}

function fmtMetres(m: number) {
  if (m >= 1000) return `${(m / 1000).toFixed(1)}km`;
  return `${m}m`;
}

function mountainArtworkSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^(mount|jebel|jbel|djebel)-/, "")
    .replace(/^-+|-+$/g, "");
}

// ── Sub-components ─────────────────────────────────────────────────────────────

function StatChip({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ alignItems: "center", flex: 1 }}>
      <Text style={{ fontSize: 15, fontFamily: "Inter_700Bold", color: T.white }}>{value}</Text>
      <Text style={{ fontSize: 10, fontFamily: "Inter_400Regular", color: T.textDim, marginTop: 1 }}>{label}</Text>
    </View>
  );
}

function SectionRow({
  index, name, sub, why, warning, color, isLast, onPress,
}: {
  index: number;
  name: string;
  sub: string;
  why?: string;
  warning?: string;
  color: string;
  isLast: boolean;
  onPress: () => void;
}) {
  return (
    <Animated.View entering={FadeInDown.delay(index * 50).duration(350)}>
      <TouchableOpacity
        onPress={onPress}
        activeOpacity={0.72}
        accessibilityRole="button"
        accessibilityLabel={`View details for ${name}`}
        style={[s.sectionRow, isLast && { borderBottomWidth: 0 }]}
      >
        {/* Timeline dot + line */}
        <View style={{ alignItems: "center", width: 28 }}>
          <View style={[s.timelineDot, { backgroundColor: color + "22", borderColor: color + "60" }]}>
            <Text style={{ fontSize: 10, fontFamily: "Inter_700Bold", color }}>{index + 1}</Text>
          </View>
          {!isLast && <View style={s.timelineLine} />}
        </View>

        {/* Content */}
        <View style={{ flex: 1, paddingBottom: 18 }}>
          <Text style={s.rowName}>{name}</Text>
          <Text style={s.rowSub}>{sub}</Text>
          {why && (
            <Text style={s.rowWhy} numberOfLines={2}>{why}</Text>
          )}
          {warning && (
            <View style={s.warningRow}>
              <AlertTriangle size={13} color={T.orange} />
              <Text style={s.warningText}>{warning}</Text>
            </View>
          )}
        </View>

        <ChevronRight size={14} color={T.textDim} style={{ marginTop: 2 }} />
      </TouchableOpacity>
    </Animated.View>
  );
}

// ── Screen ─────────────────────────────────────────────────────────────────────

export default function RouteScreen() {
  useScreenView("expedition_route");
  const insets = useSafeAreaInsets();
  const { activeExpedition, activeExpeditionId } = useApp();
  const [activeTab,    setActiveTab]    = useState<TabKey>("route");
  const [artworkError,  setArtworkError]  = useState(false);
  const [fallbackError, setFallbackError] = useState(false);
  const [challengeHeroUri, setChallengeHeroUri] = useState<string | null>(null);
  React.useEffect(() => {
    if (activeExpeditionId) void logUsageMilestone("route_viewed", { surface: "expedition" });
  }, [activeExpeditionId]);

  const target  = activeExpedition?.targetMountain;
  const hills   = activeExpedition?.virtualHills ?? [];
  const plan    = activeExpedition?.expeditionPlan as { title?: string; concept?: string; days?: any[] } | null | undefined;
  const mountainName =
    activeExpedition?.targetMountainName
    ?? target?.name
    ?? activeExpedition?.challengeName;
  const topInset = Platform.OS === "web" ? 20 : insets.top;

  // Prefer approved library artwork for either the exact challenge or its
  // target mountain. Custom expeditions do not have a challenge ID.
  React.useEffect(() => {
    const cid = activeExpedition?.challengeId;
    setChallengeHeroUri(null);
    setArtworkError(false);
    setFallbackError(false);

    const controller = new AbortController();
    void (async () => {
      try {
        let candidates: any[] = [];

        if (cid) {
          const response = await fetch(
            `${API_BASE}/sx/challenges/${encodeURIComponent(cid)}`,
            { signal: controller.signal },
          );
          if (response.ok) {
            const data = await response.json();
            candidates = [data.challenge ?? data];
          }
        }

        if (!candidates.some(ch => ch?.approved && (ch.heroImage || ch.cardImage)) && mountainName) {
          const slug = mountainArtworkSlug(mountainName);
          const response = await fetch(
            `${API_BASE}/sx/challenges/for-mountain/${encodeURIComponent(slug)}`,
            { signal: controller.signal },
          );
          if (response.ok) {
            const data = await response.json();
            candidates = [...candidates, ...(data.challenges ?? [])];
          }
        }

        const approved = candidates.find(ch => ch?.approved && (ch.heroImage || ch.cardImage));
        const path = approved?.heroImage ?? approved?.cardImage ?? null;
        if (path) {
          const base = API_BASE.replace(/\/api$/, "");
          setChallengeHeroUri(base + path);
        }
      } catch {
        // The canonical mountain-photo endpoint remains the fallback.
      }
    })();

    return () => controller.abort();
  }, [activeExpedition?.challengeId, mountainName]);

  const useApprovedMountainPhoto = hasApprovedMountainImage(mountainName);
  const heroUri = !mountainName
    ? null
    : useApprovedMountainPhoto
      ? fallbackError ? null : mountainImageUri(mountainName, { width: 800, height: 400 })
      : (challengeHeroUri && !artworkError)
      ? challengeHeroUri
      : fallbackError
        ? null
        : mountainImageUri(mountainName, { width: 800, height: 400 });

  // Build section list — prefer AI expedition plan, fall back to virtual hills
  const routeSections = (() => {
    if (activeTab === "route" && plan?.days && plan.days.length > 0) {
      const sections: Array<{ name: string; sub: string; why?: string; warning?: string; color: string; hill?: NearbyHill }> = [];
      plan.days.forEach((day: any) => {
        (day.routes ?? []).forEach((r: any) => {
          const routeName = englishPlaceName(String(r.name ?? "Route section"));
          const hill = hills.find(h => englishPlaceName(h.name).toLowerCase() === routeName.toLowerCase());
          sections.push({
            name:  routeName,
            sub:   day.label ? `${day.label} · ${day.focus ?? ""}` : day.focus ?? "",
            why:   r.why,
            warning: hill?.safetyWarning,
            color: T.green,
            hill,
          });
        });
      });
      return sections;
    }
    // Local adventure or no plan — use virtual hills
    return hills.map((h, i) => ({
      name:  englishPlaceName(h.name),
      sub:   `${h.elevation}m gain · ${h.distance}km · ×${h.repeats} reps`,
      why:   undefined,
      warning: h.safetyWarning,
      color: routeTypeColor(h),
      hill: h,
    }));
  })();

  const totalSections = routeSections.length;
  const totalDistKm   = hills.reduce((s, h) => s + h.distance * h.repeats, 0).toFixed(1);
  const totalGain     = hills.reduce((s, h) => s + h.elevation * h.repeats, 0);
  const estimatedDays = target?.estimatedDays ?? 1;

  // ── Empty state ─────────────────────────────────────────────────────────────
  if (!mountainName || !target) {
    return (
      <LinearGradient colors={T.bgGrad} style={{ flex: 1 }}>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", gap: 18, padding: 32, marginTop: PILL_OFFSET }}>
          <View style={{ width: 66, height: 66, borderRadius: 18, backgroundColor: T.blueDim, alignItems: "center", justifyContent: "center" }}>
            <Navigation size={30} color={T.blue} />
          </View>
          <Text style={{ fontSize: 20, fontFamily: "Inter_700Bold", color: T.white, textAlign: "center" }}>
            No route yet
          </Text>
          <Text style={{ fontSize: 14, fontFamily: "Inter_400Regular", color: T.textMuted, textAlign: "center", lineHeight: 21 }}>
            Choose a virtual mountain to see your equivalent training route.
          </Text>
          <TouchableOpacity
            onPress={() => router.push("/(expedition)/mountains" as any)}
            style={{ paddingHorizontal: 24, paddingVertical: 12, borderRadius: 7, backgroundColor: T.blue }}
          >
            <Text style={{ color: "#fff", fontFamily: "Inter_700Bold", fontSize: 14 }}>Browse Mountains</Text>
          </TouchableOpacity>
        </View>
      </LinearGradient>
    );
  }

  return (
    <LinearGradient colors={T.bgGrad} style={{ flex: 1 }}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: Platform.OS === "web" ? 120 : insets.bottom + 120 }}
      >
        {/* ── Mountain hero ───────────────────────────────────────────────── */}
        <View style={s.heroWrap}>
          {heroUri ? (
            <ExpoImage
              source={{ uri: heroUri }}
              style={StyleSheet.absoluteFill}
              contentFit="cover"
              onError={() => {
                if (useApprovedMountainPhoto) {
                  setFallbackError(true);
                } else if (challengeHeroUri && !artworkError) {
                  setArtworkError(true);
                } else {
                  setFallbackError(true);
                }
              }}
            />
          ) : (
            <LinearGradient colors={["#0E2240", "#071428", T.bg]} style={StyleSheet.absoluteFill} />
          )}
          <LinearGradient
            colors={["rgba(0,0,0,0.50)", "transparent"]}
            style={[StyleSheet.absoluteFill, { height: "50%" }]}
          />
          <LinearGradient
            colors={["transparent", "rgba(6,10,20,0.92)", T.bg]}
            style={[StyleSheet.absoluteFill, { top: "45%" }]}
          />

          {/* Top nav */}
          <View style={[s.heroTopRow, { paddingTop: topInset + PILL_OFFSET + 6 }]}>
            <Text style={s.heroTitle}>{mountainName}</Text>
          </View>

        </View>

        {/* ── Tabs ────────────────────────────────────────────────────────── */}
        <View style={s.tabRow}>
          {([
            { key: "route", label: "Route Overview"   },
            { key: "local", label: "Local Adventure"  },
          ] as const).map(tab => (
            <TouchableOpacity
              key={tab.key}
              onPress={() => setActiveTab(tab.key)}
              style={[s.tab, activeTab === tab.key && s.tabActive]}
              activeOpacity={0.75}
            >
              <Text style={[s.tabText, activeTab === tab.key && s.tabTextActive]}>{tab.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* ── Stats row ───────────────────────────────────────────────────── */}
        <View style={s.statsCard}>
          <StatChip label="Summit" value={`${target.summitElevation.toLocaleString()}m`} />
          <View style={s.statDiv} />
          <StatChip label="Sections" value={`${totalSections}`} />
          <View style={s.statDiv} />
          <StatChip label="Total Dist." value={`${totalDistKm}km`} />
          <View style={s.statDiv} />
          <StatChip label="Duration" value={`${estimatedDays}–${estimatedDays + 1} days`} />
        </View>

        {/* ── Expedition concept ───────────────────────────────────────────── */}
        {activeTab === "route" && plan?.concept && (
          <Animated.View entering={FadeInDown.delay(60).duration(350)} style={s.conceptCard}>
            <LinearGradient colors={["rgba(255,255,255,0.04)", "transparent"]} style={StyleSheet.absoluteFill} />
            {plan.title && <Text style={s.conceptTitle}>{plan.title}</Text>}
            <Text style={s.conceptText}>{plan.concept}</Text>
          </Animated.View>
        )}

        {/* ── Section label ────────────────────────────────────────────────── */}
        <View style={{ marginHorizontal: 14, marginTop: 12, marginBottom: 6 }}>
          <Text style={{ fontSize: 10, fontFamily: "Inter_700Bold", color: T.textDim, letterSpacing: 1.2 }}>
            {activeTab === "route" ? "ROUTE SECTIONS" : "LOCAL TRAINING HILLS"}  ·  {totalSections}
          </Text>
        </View>

        {/* ── Sections list ───────────────────────────────────────────────── */}
        <View style={s.sectionsCard}>
          {routeSections.length === 0 ? (
            <View style={{ alignItems: "center", paddingVertical: 24, gap: 8 }}>
              <Layers size={24} color={T.textDim} />
              <Text style={{ fontSize: 14, fontFamily: "Inter_600SemiBold", color: T.textMuted, textAlign: "center" }}>
                No route sections yet
              </Text>
              <Text style={{ fontSize: 12, fontFamily: "Inter_400Regular", color: T.textDim, textAlign: "center" }}>
                Regenerate your expedition to see route sections.
              </Text>
            </View>
          ) : (
            routeSections.map((sec, i) => (
              <SectionRow
                key={i}
                index={i}
                name={sec.name}
                sub={sec.sub}
                why={sec.why}
                warning={sec.warning}
                color={sec.color}
                isLast={i === routeSections.length - 1}
                onPress={() => {
                  const hill = sec.hill ?? hills[i];
                  if (!hill) return;
                  void logUsageMilestone("route_selected", { surface: "expedition" });
                  router.push({
                    pathname: "/hill-detail",
                    params: {
                      name: hill.name,
                      location: activeExpedition?.location ?? "",
                      lat: hill.lat?.toString() ?? "",
                      lng: hill.lng?.toString() ?? "",
                      elevation: hill.elevation.toString(),
                      distance: hill.distance.toString(),
                      routeDistance: (hill.routeDistance ?? hill.distance).toString(),
                      estimatedTime: hill.estimatedTime ?? "",
                      routeType: hill.routeType ?? "",
                      grade: hill.grade ?? "",
                      surface: hill.surface ?? "",
                      emoji: hill.emoji ?? "⛰️",
                      expeditionMode: "true",
                      expeditionId: activeExpeditionId ?? "",
                      routeIdentityKey: hill.routeIdentityKey ?? "",
                      summitIdentityKey: hill.summitIdentityKey ?? "",
                      objectiveType: hill.objectiveType ?? "",
                    },
                  });
                }}
              />
            ))
          )}
        </View>

        {/* ── Footer stats ─────────────────────────────────────────────────── */}
        <View style={s.footerStats}>
          <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
            <TrendingUp size={13} color={T.textDim} />
            <Text style={s.footerStatText}>Highest point</Text>
            <Text style={s.footerStatValue}>{target.summitElevation.toLocaleString()}m</Text>
          </View>
          <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
            <Flag size={13} color={T.textDim} />
            <Text style={s.footerStatText}>Total ascent</Text>
            <Text style={s.footerStatValue}>{totalGain.toLocaleString()}m</Text>
          </View>
        </View>
      </ScrollView>
    </LinearGradient>
  );
}

// ── Styles ─────────────────────────────────────────────────────────────────────

const s = StyleSheet.create({
  heroWrap: { height: 280, overflow: "hidden" },
  heroTopRow: { paddingHorizontal: 16, paddingBottom: 8 },
  heroTitle: { fontSize: 24, fontFamily: "Inter_700Bold", color: "#fff" },

  tabRow: {
    flexDirection: "row", marginHorizontal: 14, marginTop: -8, marginBottom: 14,
    backgroundColor: "rgba(255,255,255,0.06)",
    borderRadius: 6, padding: 3,
    borderWidth: 1, borderColor: "rgba(255,255,255,0.08)",
  },
  tab: { flex: 1, paddingVertical: 8, borderRadius: 5, alignItems: "center" },
  tabActive: { backgroundColor: T.blue },
  tabText: { fontSize: 12, fontFamily: "Inter_600SemiBold", color: T.textDim },
  tabTextActive: { color: "#fff" },

  statsCard: {
    flexDirection: "row", alignItems: "center",
    marginHorizontal: 14, marginBottom: 12, padding: 14,
    borderRadius: 8, backgroundColor: "rgba(255,255,255,0.05)",
    borderWidth: 1, borderColor: "rgba(255,255,255,0.07)",
  },
  statDiv: { width: 1, height: 30, backgroundColor: "rgba(255,255,255,0.07)" },

  conceptCard: {
    marginHorizontal: 14, marginBottom: 8, padding: 14,
    borderRadius: 8, overflow: "hidden",
    borderWidth: 1, borderColor: T.blue + "20",
  },
  conceptTitle: { fontSize: 14, fontFamily: "Inter_700Bold", color: T.blue, marginBottom: 4 },
  conceptText:  { fontSize: 12, fontFamily: "Inter_400Regular", color: T.textMuted, lineHeight: 18 },

  sectionsCard: {
    marginHorizontal: 14, marginBottom: 12, padding: 14,
    borderRadius: 8, backgroundColor: "rgba(255,255,255,0.04)",
    borderWidth: 1, borderColor: "rgba(255,255,255,0.07)",
  },

  sectionRow: {
    flexDirection: "row", gap: 12, alignItems: "flex-start",
    borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.05)",
    paddingTop: 4,
  },
  timelineDot: {
    width: 24, height: 24, borderRadius: 12,
    alignItems: "center", justifyContent: "center",
    borderWidth: 1.5, flexShrink: 0,
  },
  timelineLine: { width: 1.5, flex: 1, backgroundColor: "rgba(255,255,255,0.08)", marginTop: 3 },
  rowName: { fontSize: 13, fontFamily: "Inter_700Bold", color: T.white },
  rowSub:  { fontSize: 11, fontFamily: "Inter_400Regular", color: T.textMuted, marginTop: 2 },
  rowWhy:  { fontSize: 11, fontFamily: "Inter_400Regular", color: T.textDim, marginTop: 3, fontStyle: "italic", lineHeight: 15 },
  warningRow: {
    flexDirection: "row", alignItems: "flex-start", gap: 6, marginTop: 7,
    padding: 8, borderRadius: 4.5, backgroundColor: T.orange + "14",
    borderWidth: 1, borderColor: T.orange + "35",
  },
  warningText: {
    flex: 1, fontSize: 10, lineHeight: 14,
    fontFamily: "Inter_600SemiBold", color: T.orange,
  },

  footerStats: {
    marginHorizontal: 14, marginBottom: 8, padding: 12,
    borderRadius: 7, backgroundColor: "rgba(255,255,255,0.03)",
    borderWidth: 1, borderColor: "rgba(255,255,255,0.06)",
    flexDirection: "row", justifyContent: "space-around",
  },
  footerStatText:  { fontSize: 11, fontFamily: "Inter_500Medium", color: T.textMuted },
  footerStatValue: { fontSize: 11, fontFamily: "Inter_700Bold", color: T.white },
});
