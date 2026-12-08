/**
 * Simplified Onboarding — Welcome & Goal Selection.
 *
 * Uses dark navy (#09131E) surfaces, existing SummitReady logo, approved
 * mountain photography, and bright emerald primary actions.
 *
 * Core onboarding flow is capped at 4 screens total:
 *   1. Welcome
 *   2. Goal selection ("What's your next adventure?")
 *   3. Create account (free, no payment details required)
 *   4. Optional Quick Add ("Which mountains have you climbed?")
 */
import React, { useRef, useState } from "react";
import { Alert, Image, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import Animated, { FadeIn, FadeInDown, useReducedMotion } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { router, useLocalSearchParams } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useAuth } from "@clerk/expo";
import { ArrowRight, Check, ChevronLeft, Compass, Flag, Mountain } from "lucide-react-native";

import { useApp } from "@/context/AppContext";
import { BASECAMP, HIT, SP, TYPE } from "@/constants/tokens";
import { logUsageMilestone, prepareUsageAction, useScreenView, useUsageVisit } from "@/lib/analytics";
import {
  INTENT_FOOTNOTE,
  ONBOARDING_INTENTS,
  ONBOARDING_STEPS,
  onboardingBackTarget,
  onboardingProgress,
  type OnboardingIntent,
} from "@/utils/onboardingSteps";
import { continueFromOnboarding } from "@/utils/onboardingContinuation";

const WELCOME_HERO = require("@/assets/images/hero-base-camp.png");
const INTENT_HERO = require("@/assets/images/track-mountain-hiker.png");
const LOGO = require("@/assets/images/logo.gif");

/** Remembers that the flow has been seen. Local only — no schema, no sync. */
export const ONBOARDING_SEEN_KEY = "summitready:onboarding-seen";

function intentIcon(id: OnboardingIntent["id"], selected: boolean) {
  const color = selected ? BASECAMP.accentInk : BASECAMP.accent;
  if (id === "training") return <Mountain size={20} color={color} />;
  if (id === "expedition") return <Flag size={19} color={color} />;
  return <Compass size={20} color={color} />;
}

export default function OnboardingScreen() {
  useScreenView("onboarding");
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion() ?? false;
  const { setShellMode } = useApp();
  const { isSignedIn } = useAuth();

  const { start } = useLocalSearchParams<{ start?: string }>();
  const INTENT_INDEX = ONBOARDING_STEPS.findIndex(s => s.id === "intent");
  const [index, setIndex] = useState(start === "intent" && INTENT_INDEX >= 0 ? INTENT_INDEX : 0);
  const [intent, setIntent] = useState<OnboardingIntent["id"] | null>(null);

  const step = ONBOARDING_STEPS[index] ?? ONBOARDING_STEPS[0];
  const progress = onboardingProgress(step.id);
  const first = step.id === "welcome";
  const atIntent = step.id === "intent";
  const ctaLabel = step.cta ?? (atIntent ? "Continue" : "Get started");
  const finishing = useRef(false);

  useUsageVisit("onboarding_step_viewed", { step: step.id });

  function back() {
    const target = onboardingBackTarget(step.id, start === "intent");
    if (target === "entry") {
      if (router.canGoBack()) router.back();
      else router.replace("/");
      return;
    }
    if (target === "welcome") {
      setIndex(0);
      return;
    }
    setIndex(i => Math.max(0, i - 1));
  }

  async function finish(action: "finish" | "skip" = "finish") {
    if (finishing.current) return;
    finishing.current = true;
    const completeUsage = prepareUsageAction(
      action === "skip" ? "onboarding_skipped" : "onboarding_completed",
      { step: step.id },
    );
    await AsyncStorage.setItem(ONBOARDING_SEEN_KEY, "1").catch(() => {});
    try {
      await continueFromOnboarding(action, isSignedIn === true, intent, {
        storage: AsyncStorage,
        setShellMode,
        navigateToAuth: route =>
          router.replace({
            pathname: route as any,
            params: intent ? { startingPoint: intent } : {},
          }),
        navigateToDestination: route => router.replace(route as any),
      });
      void completeUsage();
    } catch {
      finishing.current = false;
      Alert.alert("Unable to continue", "Please try again. Your selected starting point could not be saved.");
    }
  }

  function next() {
    if (atIntent) {
      void finish("finish");
      return;
    }
    if (INTENT_INDEX >= 0) setIndex(INTENT_INDEX);
  }

  const topPad = Platform.OS === "web" ? 67 : insets.top + 12;
  const bottomPad = Platform.OS === "web" ? 34 : insets.bottom + 14;
  const Section = reducedMotion ? View : Animated.View;
  const enter = (delay: number) => (reducedMotion ? undefined : FadeInDown.delay(delay).duration(340));

  return (
    <View style={styles.screen} testID="onboarding-screen">
      {/* Full-bleed approved mountain hero with dark navy #09131E scrim */}
      <View style={styles.backdrop} pointerEvents="none" testID="onboarding-backdrop">
        <Image
          source={first ? WELCOME_HERO : INTENT_HERO}
          style={styles.backdropImage}
          resizeMode="cover"
          accessible={false}
        />
        <LinearGradient
          colors={
            first
              ? ["rgba(9,19,30,0.48)", "rgba(9,19,30,0.72)", "#09131E"]
              : ["rgba(9,19,30,0.52)", "rgba(9,19,30,0.88)", "#09131E"]
          }
          locations={first ? [0, 0.54, 0.92] : [0, 0.44, 0.86]}
          style={StyleSheet.absoluteFill}
        />
      </View>

      {/* Top bar: subtle back button on intent + slim 2-step indicator */}
      <View style={[styles.topBar, { paddingTop: topPad }]}>
        {atIntent ? (
          <Pressable
            onPress={back}
            hitSlop={HIT.slop}
            accessibilityRole="button"
            accessibilityLabel="Back"
            style={styles.backIconBtn}
            testID="onboarding-back"
          >
            <ChevronLeft size={20} color="#FFFFFF" />
          </Pressable>
        ) : (
          <View style={styles.topBarSpacer} />
        )}
        <View style={styles.progressTrack} accessible accessibilityLabel={progress.label}>
          {progress.ids.map((id, i) => (
            <View key={id} style={[styles.tick, i <= progress.current && styles.tickOn]} />
          ))}
        </View>
        <View style={styles.topBarSpacer} />
      </View>

      <ScrollView
        key={step.id}
        style={{ flex: 1, minHeight: 0 }}
        contentContainerStyle={[
          styles.body,
          first && styles.bodyWelcome,
          { paddingBottom: SP.xxl + 24 },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {first ? (
          <Section entering={reducedMotion ? undefined : FadeIn.duration(280)} style={styles.welcomeBody}>
            <Image source={LOGO} style={styles.logo} resizeMode="contain" accessibilityLabel="SummitReady" />
            <View style={{ flex: 1, minHeight: 60 }} />
            <Text style={styles.welcomeHeadline} accessibilityRole="header" maxFontSizeMultiplier={1.35}>
              {step.headline}
            </Text>
            {step.lede ? <Text style={styles.welcomeLede}>{step.lede}</Text> : null}
          </Section>
        ) : (
          <>
            <Section entering={reducedMotion ? undefined : FadeIn.duration(260)} style={styles.intentHeader}>
              <Text style={styles.headline} accessibilityRole="header" maxFontSizeMultiplier={1.35}>
                {step.headline}
              </Text>
              <Text style={styles.lede}>{INTENT_FOOTNOTE}</Text>
            </Section>

            <Section entering={enter(60)} style={styles.stack}>
              {ONBOARDING_INTENTS.map(option => {
                const selected = intent === option.id;
                const isFree = option.id === "explore";
                return (
                  <Pressable
                    key={option.id}
                    onPress={() => {
                      const nextVal = selected ? null : option.id;
                      setIntent(nextVal);
                      if (nextVal) void logUsageMilestone("onboarding_starting_point_selected", { surface: option.id });
                    }}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    accessibilityLabel={`${option.title}. ${option.why}. ${option.planLabel}.`}
                    style={[styles.intentCard, selected && styles.intentCardOn]}
                    testID={`onboarding-intent-${option.id}`}
                  >
                    <View style={[styles.intentIconBox, selected && styles.intentIconBoxOn]}>
                      {intentIcon(option.id, selected)}
                    </View>
                    <View style={styles.intentCopy}>
                      <View style={styles.intentTitleRow}>
                        <Text style={styles.intentTitle}>{option.title}</Text>
                      </View>
                      <Text style={styles.intentWhy}>{option.why}</Text>
                      <View style={[styles.planBadge, isFree ? styles.planBadgeFree : styles.planBadgePaid]}>
                        <Text style={[styles.planBadgeText, isFree ? styles.planBadgeTextFree : styles.planBadgeTextPaid]}>
                          {option.planLabel}
                        </Text>
                      </View>
                    </View>
                    <View style={[styles.intentMark, selected && styles.intentMarkOn]}>
                      {selected ? <Check size={14} color={BASECAMP.accentInk} strokeWidth={3} /> : null}
                    </View>
                  </Pressable>
                );
              })}

              <Text style={styles.disclosure}>
                Explore and recording are free. Full expeditions and Pro training are paid memberships.
              </Text>
            </Section>
          </>
        )}
      </ScrollView>

      {/* Footer CTA */}
      <View style={[styles.footer, { paddingBottom: bottomPad }]}>
        <Pressable
          onPress={next}
          accessibilityRole="button"
          accessibilityLabel={ctaLabel}
          style={styles.nextBtn}
          testID="onboarding-next"
        >
          <LinearGradient
            colors={[BASECAMP.accent, "#15C486"]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.nextBtnGrad}
          >
            <Text style={styles.nextText} numberOfLines={1}>
              {ctaLabel}
            </Text>
            <ArrowRight size={18} color={BASECAMP.accentInk} strokeWidth={2.5} />
          </LinearGradient>
        </Pressable>

        {first ? (
          <View style={styles.welcomeFooterMeta}>
            <Text style={styles.freeNote}>Free to get started</Text>
            <Text style={styles.signIn}>
              {"Already have an account? "}
              <Text
                style={styles.signInLink}
                onPress={() => router.push("/(auth)/sign-in" as any)}
                accessibilityRole="link"
              >
                Sign in
              </Text>
            </Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    width: "100%",
    minWidth: 0,
    minHeight: 0,
    overflow: "hidden",
    backgroundColor: "#09131E",
  },
  backdrop: { ...StyleSheet.absoluteFillObject, overflow: "hidden" },
  backdropImage: {
    position: "absolute",
    top: 0,
    left: 0,
    width: "100%",
    height: "100%",
  },
  topBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 20,
    paddingBottom: 12,
  },
  backIconBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(9,19,30,0.65)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
  },
  topBarSpacer: { width: 40, height: 40 },
  progressTrack: {
    flexDirection: "row",
    gap: 6,
    width: 72,
  },
  tick: {
    flex: 1,
    height: 4,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.22)",
  },
  tickOn: { backgroundColor: BASECAMP.accent },

  body: { paddingHorizontal: 20, paddingTop: 12 },
  bodyWelcome: { flexGrow: 1 },
  welcomeBody: { flex: 1, alignItems: "center", justifyContent: "space-between", paddingTop: 8 },
  logo: { width: 220, height: 88 },
  welcomeHeadline: {
    ...TYPE.hero,
    fontSize: 34,
    lineHeight: 40,
    letterSpacing: -0.8,
    color: "#FFFFFF",
    textAlign: "center",
  },
  welcomeLede: {
    marginTop: 12,
    fontSize: 15,
    lineHeight: 22,
    fontFamily: "Inter_400Regular",
    color: "rgba(255,255,255,0.78)",
    textAlign: "center",
  },

  intentHeader: { marginTop: 8, gap: 8 },
  headline: {
    ...TYPE.hero,
    fontSize: 30,
    lineHeight: 35,
    letterSpacing: -0.7,
    color: "#FFFFFF",
  },
  lede: {
    fontSize: 14,
    lineHeight: 20,
    fontFamily: "Inter_400Regular",
    color: "rgba(255,255,255,0.68)",
  },
  stack: { marginTop: 22, gap: 12 },

  intentCard: {
    minHeight: 88,
    borderRadius: 16,
    padding: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    backgroundColor: "rgba(15,29,48,0.88)",
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.10)",
  },
  intentCardOn: {
    borderColor: BASECAMP.accent,
    backgroundColor: "rgba(19,43,51,0.94)",
  },
  intentIconBox: {
    width: 44,
    height: 44,
    borderRadius: 13,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(36,239,164,0.12)",
    borderWidth: 1,
    borderColor: "rgba(36,239,164,0.28)",
  },
  intentIconBoxOn: {
    backgroundColor: BASECAMP.accent,
    borderColor: BASECAMP.accent,
  },
  intentCopy: { flex: 1, minWidth: 0, gap: 4 },
  intentTitleRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  intentTitle: {
    fontSize: 16,
    lineHeight: 20,
    fontFamily: "Inter_700Bold",
    color: "#FFFFFF",
  },
  intentWhy: {
    fontSize: 13,
    lineHeight: 18,
    fontFamily: "Inter_400Regular",
    color: "rgba(255,255,255,0.72)",
  },
  planBadge: {
    alignSelf: "flex-start",
    marginTop: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  planBadgeFree: {
    backgroundColor: "rgba(36,239,164,0.14)",
    borderWidth: 1,
    borderColor: "rgba(36,239,164,0.34)",
  },
  planBadgePaid: {
    backgroundColor: "rgba(255,255,255,0.08)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.14)",
  },
  planBadgeText: {
    fontSize: 11,
    fontFamily: "Inter_600SemiBold",
  },
  planBadgeTextFree: { color: BASECAMP.accent },
  planBadgeTextPaid: { color: "rgba(255,255,255,0.80)" },
  intentMark: {
    width: 26,
    height: 26,
    borderRadius: 13,
    flexShrink: 0,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.24)",
  },
  intentMarkOn: {
    backgroundColor: BASECAMP.accent,
    borderColor: BASECAMP.accent,
  },
  disclosure: {
    marginTop: 6,
    fontSize: 12,
    lineHeight: 17,
    fontFamily: "Inter_400Regular",
    color: "rgba(255,255,255,0.52)",
    textAlign: "center",
    paddingHorizontal: 8,
  },

  footer: {
    flexShrink: 0,
    paddingHorizontal: 20,
    paddingTop: 14,
    backgroundColor: "rgba(9,19,30,0.92)",
    borderTopWidth: 1,
    borderTopColor: "rgba(255,255,255,0.08)",
  },
  nextBtn: {
    width: "100%",
    borderRadius: 14,
    overflow: "hidden",
    shadowColor: BASECAMP.accent,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 6,
  },
  nextBtnGrad: {
    height: 54,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: SP.md,
  },
  nextText: {
    fontSize: 16,
    fontFamily: "Inter_700Bold",
    color: BASECAMP.accentInk,
  },
  welcomeFooterMeta: {
    marginTop: 12,
    alignItems: "center",
    gap: 6,
  },
  freeNote: {
    fontSize: 13,
    fontFamily: "Inter_400Regular",
    color: "rgba(255,255,255,0.62)",
  },
  signIn: {
    fontSize: 13.5,
    lineHeight: 19,
    fontFamily: "Inter_400Regular",
    color: "rgba(255,255,255,0.72)",
    textAlign: "center",
  },
  signInLink: { fontFamily: "Inter_700Bold", color: BASECAMP.accent },
});
