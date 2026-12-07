import { useAuth } from "@clerk/expo";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Compass, Plus, MapPin, TrendingUp, Activity, Loader } from "lucide-react-native";
import type { LucideIcon } from "lucide-react-native";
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

  const features: { icon: LucideIcon; text: string }[] = [
    { icon: MapPin,    text: "Explore & record real hikes and your past summits" },
    { icon: Activity,  text: "Virtual expeditions powered by your local hikes" },
    { icon: TrendingUp, text: "Train for a real mountain with a structured plan" },
  ];

  return (
    <LinearGradient colors={T.bgGrad} style={{ flex: 1 }}>
      <View style={[styles.mountainDeco, { pointerEvents: "none" }]}>
        <LinearGradient colors={["transparent", T.green + "08"]} style={styles.mountainGlow} />
      </View>

      <ScrollView
        style={{ flex: 1, minHeight: 0 }}
        contentContainerStyle={[
          styles.inner,
          {
            paddingTop: Platform.OS === "web" ? 60 : insets.top + 24,
            paddingBottom: Platform.OS === "web" ? 50 : insets.bottom + 32,
          },
        ]}
      >
        {/* Logo */}
        <Animated.View entering={FadeInDown.delay(80).duration(700)} style={styles.hero}>
          <TouchableOpacity onPress={handleLogoPress} activeOpacity={1}>
            <Image
              source={require("@/assets/images/logo.gif")}
              style={styles.logo}
              resizeMode="contain"
            />
          </TouchableOpacity>
          <Text style={styles.tagline}>
            Your mountains. Your next adventure.
          </Text>
        </Animated.View>

        {/* CTA — sits directly below logo so it's always above the fold */}
        <Animated.View entering={FadeInUp.delay(200).duration(600)} style={styles.cta}>
          {/* Get started opens the six-screen onboarding, which explains the
              product before asking for an account. Sign in still goes
              straight to the existing auth flow. */}
          <TouchableOpacity
            style={styles.ctaBtn}
            onPress={() => router.push("/add-summits" as any)}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel="Add a summit I've climbed. Free, no account needed to choose."
          >
            <LinearGradient
              colors={[BASECAMP.accent, "#15C486"]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.ctaBtnGrad}
            >
              <Plus size={19} color={BASECAMP.accentInk} />
              <Text style={styles.ctaBtnText}>Add a summit I've climbed</Text>
            </LinearGradient>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => router.push({ pathname: "/onboarding", params: { start: "intent" } } as any)}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Choose where to start"
            style={styles.chooseBtn}
          >
            <Compass size={18} color={BASECAMP.accent} />
            <Text style={styles.chooseBtnText}>Choose where to start</Text>
          </TouchableOpacity>
          <Text style={styles.signInLink}>Free. No dates, location or account needed to choose.</Text>
          <TouchableOpacity
            onPress={() => router.push("/(auth)/sign-in" as any)}
            activeOpacity={0.7}
            style={styles.signInBtn}
            accessibilityRole="button"
            accessibilityLabel="Sign in"
          >
            <Text style={styles.signInBtnText}>Sign in</Text>
          </TouchableOpacity>
        </Animated.View>

        {/* Feature highlights below CTA */}
        <Animated.View entering={FadeInUp.delay(380).duration(600)} style={styles.features}>
          {features.map((item, i) => {
            const FIcon = item.icon;
            return (
              <View key={i} style={styles.featureRow}>
                <View style={styles.featureIconWrap}>
                  <FIcon size={16} color={T.green} />
                </View>
                <Text style={styles.featureText}>{item.text}</Text>
              </View>
            );
          })}
        </Animated.View>
      </ScrollView>

      {__DEV__ && (
        <DevToolsModal
          visible={devModalVisible}
          onClose={() => setDevModalVisible(false)}
        />
      )}
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  mountainDeco: { position: "absolute", bottom: 0, left: 0, right: 0, height: 300, overflow: "hidden" },
  mountainGlow: { flex: 1 },
  inner: { flexGrow: 1, paddingHorizontal: 28, gap: 20, justifyContent: "space-evenly" },
  hero: { alignItems: "center", gap: 12 },
  logo: { width: 390, height: 156 },
  tagline: {
    fontSize: 17, fontFamily: "Inter_400Regular", color: T.textMuted,
    textAlign: "center", lineHeight: 26,
  },
  features: { gap: 10 },
  featureRow: {
    flexDirection: "row", alignItems: "center", gap: 14,
    backgroundColor: "rgba(255,255,255,0.04)", borderRadius: 8,
    borderWidth: 1, borderColor: T.border, paddingVertical: 14, paddingHorizontal: 16,
  },
  featureIconWrap: {
    width: 36, height: 36, borderRadius: 10, backgroundColor: T.greenDim,
    alignItems: "center", justifyContent: "center",
  },
  featureText: { flex: 1, fontSize: 14, fontFamily: "Inter_400Regular", color: T.text, lineHeight: 20 },
  cta: { alignItems: "center", gap: 12 },
  ctaBtn: {
    width: "100%", borderRadius: 9, overflow: "hidden",
    shadowColor: BASECAMP.accent, shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.45, shadowRadius: 16, elevation: 10,
  },
  ctaBtnGrad: { height: 58, width: "100%", flexDirection: "row", alignItems: "center", justifyContent: "center" },
  ctaBtnText: { fontSize: 17, fontFamily: "Inter_700Bold", color: BASECAMP.accentInk, marginLeft: 10, flexShrink: 0 },
  chooseBtn: {
    width: "100%", minHeight: 54, borderRadius: 9, borderWidth: 1, borderColor: BASECAMP.accentLine,
    backgroundColor: BASECAMP.accentDim, flexDirection: "row", gap: 10, alignItems: "center", justifyContent: "center",
  },
  chooseBtnText: { fontSize: 16, fontFamily: "Inter_600SemiBold", color: T.text },
  signInLink: { fontSize: 13, fontFamily: "Inter_400Regular", color: T.textMuted, textAlign: "center" },
  signInBtn: {
    width: "100%", height: 50, borderRadius: 9, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)",
    backgroundColor: "rgba(255,255,255,0.05)", alignItems: "center", justifyContent: "center",
  },
  signInBtnText: { fontSize: 16, fontFamily: "Inter_600SemiBold", color: T.text },
});
