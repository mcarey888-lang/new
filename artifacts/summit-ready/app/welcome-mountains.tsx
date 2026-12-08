/** Optional Quick Add after NEW signup.
 *  Opens directly into the real Mountain Legacy catalogue picker with starter
 *  suggestions (Ben Nevis, Snowdon, Scafell Pike, Tryfan).
 *  Never forces historical entry, never invents elevation, and never grants
 *  GPS, virtual expedition, or competitive credit. */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { useAuth } from "@clerk/expo";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Crypto from "expo-crypto";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { normalisePeakId, type LegacyPeak } from "@workspace/mountain-legacy";
import { BASECAMP, SP, TYPE } from "@/constants/tokens";
import { Header, LButton, SkeletonBlock, useLegacyTheme } from "@/components/legacy/LegacyParts";
import { SummitSearch } from "@/components/legacy/SummitSearch";
import { useMountainLegacy } from "@/hooks/useMountainLegacy";
import { prepareUsageAction, useScreenView, useUsageVisit } from "@/lib/analytics";
import { finishWelcomeJourney } from "@/utils/onboardingContinuation";
import { newMountainVisit } from "@/utils/legacyMountainIntegration";
import { useApp } from "@/context/AppContext";

export default function WelcomeMountainsScreen() {
  const { isLoaded, isSignedIn, userId } = useAuth();
  return <WelcomeMountainsOwner key={userId ?? "signed-out"} loaded={isLoaded} signedIn={isSignedIn === true} />;
}

function WelcomeMountainsOwner({ loaded, signedIn }: { loaded: boolean; signedIn: boolean }) {
  const t = useLegacyTheme();
  const insets = useSafeAreaInsets();
  const legacy = useMountainLegacy();
  const { setShellMode } = useApp();
  const [selected, setSelected] = useState<LegacyPeak[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useScreenView("welcome-mountains");
  useUsageVisit("history_invitation_viewed");

  const collectedIds = useMemo(
    () => new Set(legacy.stats.peaks.map(p => normalisePeakId(p.id))),
    [legacy.stats.peaks],
  );

  const togglePeak = (peak: LegacyPeak) => {
    setError(null);
    const nid = normalisePeakId(peak.id);
    setSelected(prev => {
      const exists = prev.some(p => normalisePeakId(p.id) === nid);
      if (exists) return prev.filter(p => normalisePeakId(p.id) !== nid);
      return [...prev, peak];
    });
  };

  const finish = async (beginner: boolean) => {
    if (inFlight.current || !signedIn || !alive.current) return;
    inFlight.current = true;
    setBusy(true); setError(null);
    const complete = prepareUsageAction("history_skipped");
    try {
      await finishWelcomeJourney(AsyncStorage, {
        setShellMode,
        current: () => alive.current && signedIn,
        navigateToDestination: route => router.replace(route as never),
      }, beginner);
      if (alive.current && signedIn) void complete();
    } catch {
      inFlight.current = false;
      if (alive.current) {
        setError("Your starting point could not be opened. Please try again.");
        setBusy(false);
      }
    }
  };

  const saveAndContinue = async () => {
    if (inFlight.current || !signedIn || !alive.current || selected.length === 0) return;
    inFlight.current = true;
    setBusy(true); setError(null);
    const complete = prepareUsageAction("history_completed");
    try {
      // Prevent duplicates against already-collected summits in this account.
      const freshPeaks = selected.filter(p => !collectedIds.has(normalisePeakId(p.id)));
      if (freshPeaks.length > 0 && typeof legacy.saveMany === "function") {
        const now = new Date().toISOString();
        const outings = freshPeaks.map(p => newMountainVisit(p, Crypto.randomUUID(), now));
        await legacy.saveMany(outings);
      }
      if (!alive.current || !signedIn) return;
      await finishWelcomeJourney(AsyncStorage, {
        setShellMode,
        current: () => alive.current && signedIn,
        navigateToDestination: route => router.replace(route as never),
      }, false);
      if (alive.current && signedIn) void complete();
    } catch {
      inFlight.current = false;
      if (alive.current) {
        setError("Your summits could not be saved right now. Please try again or skip for now.");
        setBusy(false);
      }
    }
  };

  const topPad = Platform.OS === "web" ? 67 : insets.top + 12;
  const bottomPad = Platform.OS === "web" ? 34 : Math.max(insets.bottom + 12, 20);
  const count = selected.length;

  return (
    <View style={[s.screen, { backgroundColor: "#09131E" }]}>
      <View style={[s.headerWrap, { paddingTop: topPad }]}>
        <Header
          title="Mountain Legacy"
          onBack={() => { if (signedIn) void finish(false); else router.replace("/"); }}
        />
      </View>

      <ScrollView
        style={{ flex: 1, minHeight: 0 }}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={s.body}
        showsVerticalScrollIndicator={false}
      >
        <Text accessibilityRole="header" style={s.title}>Which mountains have you climbed?</Text>
        <Text style={s.subtitle}>Start building your Mountain Legacy.</Text>

        {!loaded ? (
          <SkeletonBlock height={90} />
        ) : !signedIn ? (
          <View style={{ gap: SP.md }}>
            <Text style={s.muted}>Sign in to keep your collection private to your account.</Text>
            <LButton label="Sign in" onPress={() => router.replace("/(auth)/sign-in")} />
          </View>
        ) : (
          <>
            {legacy.ready && legacy.stats.peaks.length > 0 && (
              <View style={[s.existingCard, { backgroundColor: t.panel }]}>
                <Text style={s.existingTitle}>
                  {legacy.stats.peaks.length} unique {legacy.stats.peaks.length === 1 ? "summit" : "summits"} in your collection
                </Text>
                <Text style={s.existingNote}>
                  Based on your saved personal history, not a verified GPS rank.
                </Text>
              </View>
            )}

            <SummitSearch
              compact
              showStarterSuggestions
              selected={selected}
              onToggle={togglePeak}
              collectedIds={collectedIds}
              disabled={busy}
              testID="welcome-quick-add-search"
            />

            {!!error && <Text accessibilityRole="alert" style={s.errorText}>{error}</Text>}
          </>
        )}
      </ScrollView>

      {loaded && signedIn && (
        <View style={[s.stickyBar, { paddingBottom: bottomPad }]}>
          <LButton
            label={
              busy
                ? "Saving…"
                : count > 0
                  ? `Add ${count} ${count === 1 ? "summit" : "summits"} & continue`
                  : "Select summits above"
            }
            disabled={busy || count === 0}
            onPress={() => void saveAndContinue()}
            testID="welcome-quick-add-save"
          />
          <LButton
            variant="secondary"
            label="Skip for now"
            disabled={busy}
            onPress={() => void finish(false)}
            testID="welcome-quick-add-skip"
          />
          <Text style={s.anytime}>You can add more anytime.</Text>
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  screen: { flex: 1 },
  headerWrap: { paddingHorizontal: SP.lg, paddingBottom: 4 },
  body: { paddingHorizontal: SP.lg, paddingTop: 6, paddingBottom: 32, gap: SP.md },
  title: {
    ...TYPE.title,
    fontSize: 28,
    lineHeight: 33,
    letterSpacing: -0.5,
    color: "#FFFFFF",
  },
  subtitle: {
    ...TYPE.body,
    fontSize: 15,
    color: "rgba(255,255,255,0.72)",
    marginBottom: 4,
  },
  muted: { ...TYPE.body, color: "rgba(255,255,255,0.68)" },
  existingCard: {
    padding: 14,
    borderRadius: 14,
    gap: 4,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
  },
  existingTitle: { ...TYPE.bodyBold, color: "#FFFFFF" },
  existingNote: { ...TYPE.caption, color: "rgba(255,255,255,0.62)" },
  errorText: { ...TYPE.body, color: "#FF9030" },
  stickyBar: {
    paddingHorizontal: SP.lg,
    paddingTop: 12,
    gap: 8,
    backgroundColor: "rgba(9,19,30,0.96)",
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.08)",
  },
  anytime: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    color: "rgba(255,255,255,0.52)",
    textAlign: "center",
    marginTop: 2,
  },
});
