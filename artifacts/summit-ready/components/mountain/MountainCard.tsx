/**
 * MountainCard — the photographic mountain card from Explore's Featured rail,
 * extracted so Mountain Legacy renders the real card, not a lookalike.
 *
 * Route facts are passed in as children by route-aware callers. Summit-only
 * callers (Legacy) pass elevationM and get a summit height fact instead; the
 * card never invents route values.
 */
import React, { useEffect, useState, type ReactNode } from "react";
import {
  Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Check, Mountain as MountainIcon, TrendingUp } from "lucide-react-native";
import { BASECAMP, EXPLORE, LEGACY_PROFILE } from "@/constants/tokens";
import { MountainArtworkImage as Image } from "@/components/MountainArtworkImage";

export interface MountainCardProps {
  name: string;
  subtitle?: string;
  elevationM?: number | null;
  imageUri?: string;
  visits?: number;
  onPress: () => void;
  testID?: string;
  style?: StyleProp<ViewStyle>;
  children?: ReactNode;
  routeContext?: boolean;
  /** Optional content above the title (e.g. terrain chip). */
  eyebrow?: ReactNode;
  /** Overrides the composed accessibility label. Status is still appended. */
  accessibilityLabel?: string;
}

function positiveVisits(visits: unknown): number {
  return typeof visits === "number" && Number.isFinite(visits) && visits > 0 ? Math.floor(visits) : 0;
}

export function summitStatusLabel(visits: number, routeContext?: boolean): string {
  const n = positiveVisits(visits);
  if (!n) return "";
  const times = n === 1 ? "once" : `${n} times`;
  return routeContext
    ? `Summit visited ${times}. This does not mean this route was completed.`
    : `Summit collected. Visited ${times}.`;
}

export function SummitStatus({ visits, routeContext }: { visits: number; routeContext?: boolean }) {
  const n = positiveVisits(visits);
  if (!n) return null;
  const text = routeContext ? "Summit visited" : "Collected";
  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={summitStatusLabel(n, routeContext)}
      testID="summit-status"
      style={styles.status}
    >
      <View style={styles.check}>
        <Check size={9} color={BASECAMP.ink} strokeWidth={3.2} />
      </View>
      <Text style={styles.statusText} numberOfLines={1}>
        {text}{n > 1 ? ` · ${n}×` : ""}
      </Text>
    </View>
  );
}

export function CardFallback() {
  return (
    <LinearGradient
      colors={LEGACY_PROFILE.gradient}
      style={[StyleSheet.absoluteFill, styles.fallback]}
      accessibilityLabel="Mountain artwork not available"
      testID="mountain-artwork-fallback"
    >
      <MountainIcon size={24} color={BASECAMP.textDim} strokeWidth={1.5} />
      <Text style={{ color: BASECAMP.textMuted, fontFamily: "Inter_600SemiBold", fontSize: 10 }}>SUMMIT READY</Text>
    </LinearGradient>
  );
}

/** Shared image plane for compact selectable catalogue rows. */
export function MountainThumbnail({ name, imageUri }: { name: string; imageUri?: string }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [imageUri]);
  return <View style={{ width: 44, height: 52, borderRadius: 7, overflow: "hidden" }}
    accessible={false}>
    {imageUri && !failed ? <Image source={{ uri: imageUri }} style={StyleSheet.absoluteFill}
      onError={() => setFailed(true)} accessibilityLabel={`${name} mountain artwork`} /> : <CardFallback />}
  </View>;
}

export function MountainCard({
  name, subtitle, elevationM, imageUri, visits, onPress, testID, style, children,
  routeContext, eyebrow, accessibilityLabel,
}: MountainCardProps) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [imageUri]);
  const hasElevation = typeof elevationM === "number" && Number.isFinite(elevationM);
  const status = summitStatusLabel(visits ?? 0, routeContext);
  const base = accessibilityLabel
    ?? [name, subtitle, hasElevation ? `${Math.round(elevationM as number)} metre summit` : ""]
      .filter(Boolean).join(", ") + ".";
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={status ? `${base} ${status}` : base}
      testID={testID}
      style={[styles.card, style]}
    >
      {!imageUri || failed
        ? <CardFallback />
        : <Image source={{ uri: imageUri }} style={StyleSheet.absoluteFill}
            onError={() => setFailed(true)} accessible={false} />}
      <LinearGradient
        colors={["rgba(5,9,11,0)", "rgba(5,9,11,0)", "rgba(5,9,11,0.88)", "#05090B"]}
        locations={[0, 0.4, 0.85, 1]}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      />
      {positiveVisits(visits) ? (
        <View style={styles.statusSlot} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          <SummitStatus visits={visits as number} routeContext={routeContext} />
        </View>
      ) : null}
      <View style={[styles.body, { backgroundColor: LEGACY_PROFILE.photoLabelSurface, padding: 6, borderRadius: 6 }]}>
        {eyebrow}
        <Text style={styles.name} numberOfLines={2}>{name}</Text>
        {subtitle ? <Text style={styles.meta} numberOfLines={1}>{subtitle}</Text> : null}
        {children ?? (hasElevation ? (
          <View style={styles.tags}>
            <View style={styles.tagPill}>
              <TrendingUp size={10} color={BASECAMP.textDim} />
              <Text style={styles.tagPillText}>{Math.round(elevationM as number).toLocaleString()} m summit</Text>
            </View>
          </View>
        ) : null)}
      </View>
    </Pressable>
  );
}

export const mountainCardStyles = StyleSheet.create({
  tags: { marginTop: 6, flexDirection: "row", flexWrap: "wrap", gap: 5 },
  tagPill: {
    flexDirection: "row", alignItems: "center", gap: 5,
    paddingHorizontal: 6, paddingVertical: 3, borderRadius: 6,
    backgroundColor: "rgba(255,255,255,0.05)", borderWidth: 1, borderColor: "rgba(255,255,255,0.05)",
  },
  tagPillText: { fontSize: 12, lineHeight: 16, fontFamily: "Inter_500Medium", color: BASECAMP.textMuted },
});

const styles = StyleSheet.create({
  ...mountainCardStyles,
  card: {
    width: 204, height: 188, borderRadius: 9, overflow: "hidden",
    borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "#12202A",
  },
  fallback: { alignItems: "center", justifyContent: "center" },
  body: { position: "absolute", left: 12, right: 12, bottom: 11 },
  name: { fontSize: 16, lineHeight: 19, fontFamily: "Inter_700Bold", letterSpacing: -0.2, color: BASECAMP.text },
  meta: { marginTop: 2, fontSize: 11, lineHeight: 14, fontFamily: "Inter_400Regular", color: BASECAMP.textMuted },
  statusSlot: { position: "absolute", top: 10, left: 10, right: 10, flexDirection: "row" },
  status: {
    flexDirection: "row", alignItems: "center", gap: 5, alignSelf: "flex-start",
    paddingLeft: 3, paddingRight: 7, paddingVertical: 3, borderRadius: 999,
    backgroundColor: "rgba(5,9,11,0.82)", borderWidth: 1, borderColor: EXPLORE.verifiedLine,
  },
  check: {
    width: 14, height: 14, borderRadius: 7, backgroundColor: EXPLORE.verified,
    alignItems: "center", justifyContent: "center",
  },
  statusText: { fontSize: 10, lineHeight: 12, fontFamily: "Inter_600SemiBold", color: BASECAMP.text },
});
