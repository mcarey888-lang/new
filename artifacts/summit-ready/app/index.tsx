import { useAuth } from "@clerk/expo";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { ArrowRight, Loader } from "lucide-react-native";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import React, { useEffect, useRef, useState } from "react";
import { Image, Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import Animated, { FadeIn, FadeInDown, FadeInUp } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useApp } from "@/context/AppContext";
import { T } from "@/constants/theme";
import { BASECAMP, TYPE } from "@/constants/tokens";
import { DevToolsModal } from "@/components/DevToolsModal";
import OnboardingScreen from "./onboarding";
import { DEV_PROFILES, loadDevProfile } from "@/utils/devProfiles";
import { discardActiveHike, readActiveHike } from "@/utils/activeHikeSession";
import {
  restorePendingAfterActiveHike,
  restorePendingOnboardingIntent,
  shouldResetLandingRedirectForUser,
  shouldStartSignedInLandingRedirect,
} from "@/utils/onboardingContinuation";

const DEV_TAPS_REQUIRED = 5;
const DEV_TAP_WINDOW_MS = 2000;

export default function LandingScreen() {
  const insets = useSafeAreaInsets();
  const { isLoading, reloadApp, shellMode, activeExpeditionId, setShellMode } = useApp();
  const { isSignedIn, isLoaded: authLoaded, userId } = useAuth();
  const previewOnboarding = __DEV__ && Platform.OS === "web" &&
    typeof window !== "undefined" &&
    new URLSearchParams(window.location.search).get("preview") === "onboarding";

  const [devModalVisible, setDevModalVisible] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  const tapCount = useRef(0);
  const tapTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const landingRedirectStarted = useRef(false);
  const landingRedirectUserId = useRef<string | null>(null);

  useEffect(() => {
    if (!__DEV__) return;
    if (Platform.OS !== "web") return;
    const params = new URLSearchParams(window.location.search);
    if (previewOnboarding) return;
    const demoId = params.get("demo");
    if (!demoId) return;
    const profile = DEV_PROFILES.find((p) => p.id === demoId);
    if (!profile) return;
    setDemoLoading(true);
    loadDevProfile(profile)
      .then(() => reloadApp())
      .then(() => router.replace("/(tabs)/dashboard"))
      .catch(() => setDemoLoading(false));
  }, []);

  function handleLogoPress() {
    if (!__DEV__) return;
    tapCount.current += 1;
    if (tapTimer.current) clearTimeout(tapTimer.current);

    if (tapCount.current >= DEV_TAPS_REQUIRED) {
      tapCount.current = 0;
      setDevModalVisible(true);
      return;
    }

    tapTimer.current = setTimeout(() => {
      tapCount.current = 0;
    }, DEV_TAP_WINDOW_MS);
  }

  useEffect(() => {
    if (authLoaded && isSignedIn !== true) {
      landingRedirectStarted.current = false;
      landingRedirectUserId.current = null;
    } else if (shouldResetLandingRedirectForUser(
      isSignedIn, userId, landingRedirectUserId.current,
    )) {
      landingRedirectStarted.current = false;
    }
    if (previewOnboarding) return;
    if (!shouldStartSignedInLandingRedirect(
      authLoaded, isSignedIn, isLoading, landingRedirectStarted.current,
    )) return;
    landingRedirectStarted.current = true;
    landingRedirectUserId.current = userId ?? null;
    // Check whether the user was mid-hike when the app was killed.
    // If so, route back to the tracking screen instead of the dashboard.
    (async () => {
      try {
        const destination = await restorePendingAfterActiveHike(async () => {
          if (!userId) return false;
          const session = await readActiveHike<any>(userId);
          if (!session) return false;
          const ageMs = Date.now() - (session.savedAt ?? 0);
          if (ageMs < 24 * 60 * 60 * 1000) {
            // Recover this authenticated owner's checkpoint before considering
            // onboarding; the pending intent remains available for later.
            router.replace({
              pathname: "/hike-tracking",
              params: {
                restore: "1",
                ...(session.hillMeta?.sessionKey    && { hillSessionKey:        session.hillMeta.sessionKey }),
                ...(session.hillMeta?.hillName      && { hillName:              session.hillMeta.hillName }),
                ...(session.hillMeta?.targetReps    != null && { targetReps:         String(session.hillMeta.targetReps) }),
                ...(session.hillMeta?.estimatedGainPerRep != null && { estimatedGainPerRep: String(session.hillMeta.estimatedGainPerRep) }),
                ...(session.hillMeta?.estimatedTotalGain  != null && { estimatedTotalGain:  String(session.hillMeta.estimatedTotalGain) }),
              },
            } as any);
            return true;
          }
          // Stale session (> 24 h old) — discard and continue normal routing.
          await discardActiveHike(session);
          return false;
        }, () => restorePendingOnboardingIntent(AsyncStorage, {
          setShellMode,
          navigateToDestination: route => router.replace(route as any),
        }));
        if (destination === "active-hike" || destination.status === "restored") {
          return;
        }
      } catch { /* ignore — fall through to dashboard */ }
      // Restore the shell the user was last in.
      // Use the already-loaded shellMode from AppContext rather than re-reading
      // AsyncStorage — by the time isLoading=false the context value is correct,
      // and a direct storage read can race against the per-user key written by
      // AppContext, causing the pill and the routed screen to disagree.
      if (shellMode === "expedition") {
        router.replace(
          activeExpeditionId
            ? "/(expedition)/base-camp"
            : "/(expedition)/mountains" as any,
        );
        return;
      }
      router.replace("/(tabs)/dashboard");
    })();
  }, [authLoaded, isSignedIn, isLoading, shellMode, activeExpeditionId, userId, setShellMode]);

  if (previewOnboarding) return <OnboardingScreen />;

  if (isLoading || demoLoading) {
    return (
      <View style={{ flex: 1, backgroundColor: T.bg, alignItems: "center", justifyContent: "center" }}>
        <Loader size={28} color={T.green} />
      </View>
    );
  }

  return (
    <View style={styles.screen} testID="welcome-screen">
      {/* Full-bleed approved mountain hero with dark navy scrim */}
      <View style={styles.backdrop} pointerEvents="none">
        <Image
          source={require("@/assets/images/hero-base-camp.png")}
          style={styles.backdropImage}
          resizeMode="cover"
          accessible={false}
        />
        <LinearGradient
          colors={["rgba(9,19,30,0.48)", "rgba(9,19,30,0.72)", "#09131E"]}
          locations={[0, 0.54, 0.92]}
          style={StyleSheet.absoluteFill}
        />
      </View>

      <ScrollView
        style={{ flex: 1, minHeight: 0 }}
        contentContainerStyle={[
          styles.inner,
          {
            paddingTop: Platform.OS === "web" ? 67 : insets.top + 28,
            paddingBottom: Platform.OS === "web" ? 34 : insets.bottom + 24,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* Existing SummitReady logo */}
        <Animated.View entering={FadeInDown.delay(60).duration(500)} style={styles.logoSection}>
          <TouchableOpacity onPress={handleLogoPress} activeOpacity={1} accessibilityRole="image" accessibilityLabel="SummitReady">
            <Image
              source={require("@/assets/images/logo.gif")}
              style={styles.logo}
              resizeMode="contain"
            />
          </TouchableOpacity>
        </Animated.View>

        <View style={styles.spacer} />

        {/* Headline + single emerald CTA + compact Sign in */}
        <Animated.View entering={FadeInUp.delay(140).duration(550)} style={styles.bottomBlock}>
          <Text style={styles.headline} accessibilityRole="header" maxFontSizeMultiplier={1.35}>
            Your next adventure starts here.
          </Text>
          <Text style={styles.subtitle}>
            Explore mountains. Challenge yourself. Make every climb count.
          </Text>

          <TouchableOpacity
            style={styles.ctaBtn}
            onPress={() => router.push({ pathname: "/onboarding", params: { start: "intent" } } as any)}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Get started"
            testID="welcome-get-started"
          >
            <LinearGradient
              colors={[BASECAMP.accent, "#15C486"]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.ctaBtnGrad}
            >
              <Text style={styles.ctaBtnText}>Get started</Text>
              <ArrowRight size={18} color={BASECAMP.accentInk} strokeWidth={2.5} />
            </LinearGradient>
          </TouchableOpacity>

          <Text style={styles.freeNote}>Free to get started</Text>

          <View style={styles.signInRow}>
            <Text style={styles.signInPrompt}>Already have an account? </Text>
            <TouchableOpacity
              onPress={() => router.push("/(auth)/sign-in" as any)}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="Sign in"
              testID="welcome-sign-in"
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Text style={styles.signInLinkText}>Sign in</Text>
            </TouchableOpacity>
          </View>
        </Animated.View>
      </ScrollView>

      {__DEV__ && (
        <DevToolsModal
          visible={devModalVisible}
          onClose={() => setDevModalVisible(false)}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: "#09131E", overflow: "hidden" },
  backdrop: { ...StyleSheet.absoluteFillObject, overflow: "hidden" },
  backdropImage: { position: "absolute", top: 0, left: 0, width: "100%", height: "100%" },
  inner: { flexGrow: 1, paddingHorizontal: 24, justifyContent: "space-between" },
  logoSection: { alignItems: "center", paddingTop: 8 },
  logo: { width: 220, height: 88 },
  spacer: { flex: 1, minHeight: 80 },
  bottomBlock: { gap: 14, paddingBottom: 8 },
  headline: {
    ...TYPE.hero,
    fontSize: 34,
    lineHeight: 40,
    letterSpacing: -0.8,
    color: "#FFFFFF",
    textAlign: "center",
  },
  subtitle: {
    fontSize: 15,
    lineHeight: 22,
    fontFamily: "Inter_400Regular",
    color: "rgba(255,255,255,0.78)",
    textAlign: "center",
    marginBottom: 8,
  },
  ctaBtn: {
    width: "100%",
    borderRadius: 14,
    overflow: "hidden",
    shadowColor: BASECAMP.accent,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.35,
    shadowRadius: 16,
    elevation: 8,
  },
  ctaBtnGrad: {
    height: 56,
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  ctaBtnText: {
    fontSize: 17,
    fontFamily: "Inter_700Bold",
    color: BASECAMP.accentInk,
  },
  freeNote: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    color: "rgba(255,255,255,0.62)",
    textAlign: "center",
  },
  signInRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingTop: 4,
    minHeight: 44,
  },
  signInPrompt: {
    fontSize: 14,
    fontFamily: "Inter_400Regular",
    color: "rgba(255,255,255,0.72)",
  },
  signInLinkText: {
    fontSize: 14,
    fontFamily: "Inter_700Bold",
    color: BASECAMP.accent,
  },
});
