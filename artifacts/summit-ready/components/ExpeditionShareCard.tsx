// ExpeditionShareCard.tsx
// Static, capture-ready 360x640 (grows for long content) achievement card.
// No animation, no buttons. Reports onReady once every local image has
// loaded, onError on any image failure.

import { LinearGradient } from "expo-linear-gradient";
import React, { forwardRef, useCallback, useRef } from "react";
import { Image, StyleSheet, Text, View, type LayoutChangeEvent } from "react-native";
import { T } from "@/constants/theme";

const BG = require("../assets/images/completion-share-background.jpg");
const LOGO = require("../assets/images/icon.png");
const IMAGE_COUNT = 2;

export interface ExpeditionShareCardProps {
  expeditionName: string;
  totalElevationM: number;
  totalDistanceKm: number;
  summitNames: string[];
  downloadUrl: string;
  onReady?: () => void;
  onError?: () => void;
  onLayout?: (event: LayoutChangeEvent) => void;
}

const CARD_W = 360;
const CARD_H = 640;

function displayUrl(url: string) {
  return url.replace(/^https?:\/\//i, "").replace(/\/$/, "");
}

export const ExpeditionShareCard = forwardRef<View, ExpeditionShareCardProps>(
  function ExpeditionShareCard(
    { expeditionName, totalElevationM, totalDistanceKm, summitNames, downloadUrl, onReady, onError, onLayout },
    ref,
  ) {
    const onReadyRef = useRef(onReady);
    const onErrorRef = useRef(onError);
    onReadyRef.current = onReady;
    onErrorRef.current = onError;

    const loaded = useRef(new Set<string>());
    const settled = useRef(false);

    const handleLoad = useCallback((key: string) => {
      if (settled.current) return;
      loaded.current.add(key);
      if (loaded.current.size >= IMAGE_COUNT) {
        settled.current = true;
        onReadyRef.current?.();
      }
    }, []);

    const handleError = useCallback(() => {
      if (settled.current) return;
      settled.current = true;
      onErrorRef.current?.();
    }, []);

    const elevation = Math.max(0, Math.round(totalElevationM || 0)).toLocaleString();
    const distance = Math.max(0, totalDistanceKm || 0).toFixed(1);
    const count = summitNames.length;

    return (
      <View ref={ref} collapsable={false} style={styles.root} onLayout={onLayout}>
        <Image
          source={BG}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
          onLoad={() => handleLoad("bg")}
          onError={handleError}
          fadeDuration={0}
        />
        <LinearGradient
          colors={["rgba(6,13,27,0.55)", "rgba(6,13,27,0.15)", "rgba(6,13,27,0.82)", "rgba(6,13,27,0.97)"]}
          locations={[0, 0.28, 0.6, 1]}
          style={StyleSheet.absoluteFill}
        />
        <View style={styles.frame} pointerEvents="none" />

        <View style={styles.header}>
          <Image
            source={LOGO}
            style={styles.logo}
            onLoad={() => handleLoad("logo")}
            onError={handleError}
            fadeDuration={0}
          />
          <View>
            <Text style={styles.wordmark}>
              SUMMIT<Text style={styles.wordmarkLight}>READY</Text>
            </Text>
            <Text style={styles.headerSub}>EXPEDITION LOG</Text>
          </View>
        </View>

        <View style={styles.spacer} />

        <View style={styles.body}>
          <Text style={styles.badge}>EXPEDITION COMPLETE</Text>
          <Text style={styles.title}>{expeditionName}</Text>

          <View style={styles.hero}>
            <Text style={styles.heroValue} adjustsFontSizeToFit numberOfLines={1}>
              {elevation}
              <Text style={styles.heroUnit}>m</Text>
            </Text>
            <Text style={styles.heroLabel}>TOTAL ELEVATION CLIMBED</Text>
          </View>

          <View style={styles.statRow}>
            <View style={styles.stat}>
              <Text style={styles.statValue}>{distance}km</Text>
              <Text style={styles.statLabel}>Distance covered</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.stat}>
              <Text style={styles.statValue}>{count}</Text>
              <Text style={styles.statLabel}>{count === 1 ? "Summit climbed" : "Summits climbed"}</Text>
            </View>
          </View>

          {count > 0 && (
            <View style={styles.summits}>
              <Text style={styles.summitsHeading}>MOUNTAINS CLIMBED</Text>
              <View style={styles.chips}>
                {summitNames.map((name, i) => (
                  <View key={`${name}-${i}`} style={styles.chip}>
                    <View style={styles.chipDot} />
                    <Text style={styles.chipText}>{name}</Text>
                  </View>
                ))}
              </View>
            </View>
          )}

          <View style={styles.footer}>
            <View style={styles.footerRule} />
            <Text style={styles.footerLabel}>TRAIN FOR YOUR SUMMIT</Text>
            <Text style={styles.footerUrl}>{displayUrl(downloadUrl)}</Text>
          </View>
        </View>
      </View>
    );
  },
);

export default ExpeditionShareCard;

const styles = StyleSheet.create({
  root: {
    width: CARD_W,
    minHeight: CARD_H,
    backgroundColor: T.bg,
    overflow: "hidden",
  },
  frame: {
    ...StyleSheet.absoluteFillObject,
    margin: 10,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    borderRadius: 4,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 26,
    paddingTop: 30,
    gap: 10,
  },
  logo: { width: 40, height: 40, borderRadius: 9, borderWidth: 1, borderColor: "rgba(255,255,255,0.14)" },
  wordmark: { color: T.white, fontSize: 15, fontWeight: "800", letterSpacing: 2.4 },
  wordmarkLight: { fontWeight: "400", color: "rgba(255,255,255,0.85)" },
  headerSub: { color: T.textMuted, fontSize: 9, fontWeight: "600", letterSpacing: 2, marginTop: 2 },
  spacer: { flexGrow: 1, minHeight: 120 },
  body: { paddingHorizontal: 26, paddingBottom: 26, alignItems: "center" },
  badge: {
    fontSize: 10,
    fontWeight: "700",
    color: T.green,
    letterSpacing: 2,
    borderWidth: 1,
    borderColor: T.green,
    borderRadius: 20,
    paddingHorizontal: 12,
    paddingVertical: 4,
    marginBottom: 14,
    overflow: "hidden",
  },
  title: {
    fontSize: 26,
    lineHeight: 31,
    fontWeight: "800",
    color: T.white,
    textAlign: "center",
    letterSpacing: -0.5,
    marginBottom: 16,
  },
  hero: { alignItems: "center", marginBottom: 16, width: "100%" },
  heroValue: { fontSize: 54, lineHeight: 60, fontWeight: "800", color: T.white, letterSpacing: -2 },
  heroUnit: { fontSize: 26, fontWeight: "700", color: T.green, letterSpacing: 0 },
  heroLabel: { fontSize: 10, color: T.textMuted, letterSpacing: 1.8, fontWeight: "600", marginTop: 2 },
  statRow: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    marginBottom: 14,
  },
  stat: { flex: 1, alignItems: "center", paddingHorizontal: 4 },
  statValue: { color: T.white, fontSize: 21, fontWeight: "800", textAlign: "center" },
  statLabel: { color: "rgba(255,255,255,0.55)", fontSize: 11, marginTop: 3, textAlign: "center" },
  statDivider: { width: 1, height: 34, backgroundColor: "rgba(255,255,255,0.18)" },
  summits: {
    width: "100%",
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: "rgba(61,211,127,0.28)",
    backgroundColor: "rgba(5,18,14,0.62)",
    alignItems: "center",
    marginBottom: 16,
  },
  summitsHeading: { color: T.green, fontSize: 9, fontWeight: "700", letterSpacing: 1.5, marginBottom: 8 },
  chips: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 6 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    maxWidth: "100%",
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.07)",
  },
  chipDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: T.green, marginRight: 6 },
  chipText: { color: T.text, fontSize: 12, fontWeight: "600", flexShrink: 1 },
  footer: { alignItems: "center", width: "100%" },
  footerRule: { width: 36, height: 2, backgroundColor: T.green, borderRadius: 1, marginBottom: 10 },
  footerLabel: { color: T.textMuted, fontSize: 9, letterSpacing: 2, fontWeight: "600" },
  footerUrl: { color: T.white, fontSize: 13, fontWeight: "700", marginTop: 3, textAlign: "center" },
});
