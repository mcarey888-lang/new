/** Optional after NEW signup. Uses the existing private Legacy store/picker;
 * never grants GPS, virtual expedition or competitive credit. */
import React, { useEffect, useRef, useState } from "react";
import { Platform, ScrollView, Text, View } from "react-native";
import { router } from "expo-router";
import { useAuth } from "@clerk/expo";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Mountain } from "lucide-react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { BASECAMP, SP, TYPE } from "@/constants/tokens";
import { Header, LButton, SkeletonBlock, useLegacyTheme } from "@/components/legacy/LegacyParts";
import { useMountainLegacy } from "@/hooks/useMountainLegacy";
import { prepareUsageAction, useScreenView, useUsageVisit } from "@/lib/analytics";
import { finishWelcomeJourney } from "@/utils/onboardingContinuation";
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
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useScreenView("welcome-mountains");
  useUsageVisit("history_invitation_viewed");
  const finish = async (beginner: boolean) => {
    if (inFlight.current || !signedIn || !alive.current) return;
    inFlight.current = true;
    setBusy(true); setError(null);
    const complete = prepareUsageAction("history_skipped");
    try {
      await finishWelcomeJourney(AsyncStorage, { setShellMode, current: () => alive.current && signedIn,
        navigateToDestination: route => router.replace(route as never) }, beginner);
      if (alive.current && signedIn) void complete();
    // Root consumes the bounded pending onboarding intent; it never opens a
    // compulsory paywall. Existing sessions use their usual destination.
    } catch { inFlight.current = false; if (alive.current) { setError("Your starting point could not be opened. Please try again."); setBusy(false); } }
  };
  return <ScrollView style={{ flex: 1, backgroundColor: t.bg }}
    contentContainerStyle={{ paddingHorizontal: SP.lg, paddingTop: Platform.OS === "web" ? 67 : insets.top + 12, paddingBottom: insets.bottom + 40, gap: SP.lg }}>
    <Header title="Welcome to SummitReady" onBack={() => { if (signedIn) void finish(false); else router.replace("/"); }} />
    <Mountain size={36} color={BASECAMP.accent} accessible={false} />
    <Text accessibilityRole="header" style={{ ...TYPE.title, color: t.text }}>Which mountains have you climbed?</Text>
    <Text style={{ ...TYPE.body, color: t.textMuted }}>
      Your adventure didn't start today. Add past summits to your private mountain collection—or start with your first.
    </Text>
    {!loaded ? <SkeletonBlock height={70} /> : !signedIn ? <>
      <Text style={{ ...TYPE.body, color: t.textMuted }}>Sign in to keep your collection private to your account.</Text>
      <LButton label="Sign in" onPress={() => router.replace("/(auth)/sign-in")} />
    </> : <>
      {legacy.ready && legacy.stats.peaks.length > 0 && <View style={{ backgroundColor: t.panel, padding: SP.lg, borderRadius: 16, gap: SP.sm }}>
        <Text style={{ ...TYPE.heading, color: t.text }}>{legacy.stats.peaks.length} unique summits in your collection</Text>
        <Text style={{ ...TYPE.body, color: t.textMuted }}>Based on your saved personal history, not a verified GPS rank.</Text>
      </View>}
      <LButton disabled={busy} label="Add my past summits" onPress={() => router.replace({ pathname: "/mountain-legacy", params: { action: "quick", welcome: "1" } })} />
      <LButton variant="secondary" label="Skip for now" disabled={busy} onPress={() => void finish(false)} />
      <LButton variant="secondary" label="I'm new to mountains · explore first" disabled={busy} onPress={() => void finish(true)} />
      {!!error && <Text accessibilityRole="alert" style={{ ...TYPE.body, color: t.text }}>{error}</Text>}
      <Text style={{ ...TYPE.body, color: t.textMuted }}>Free and optional. Search and select several mountains at once; dates and ascent can stay unknown. Personal milestones are separate from GPS-only rankings and virtual expedition progress. Your chosen starting point comes next.</Text>
    </>}
  </ScrollView>;
}
