import { useCallback } from "react";
import { AppState, Platform } from "react-native";
import { useFocusEffect } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Crypto from "expo-crypto";
import { optionalAllowed, privacyReady, optionalRequest, releaseOptionalRequest, usageNativeReadyForEvent } from "./privacy";
import { nativeAnalyticsAvailable } from "./nativeAnalyticsAvailable";
import { REDDIT_MEASUREMENT_RELEASE_VERIFIED } from "../utils/redditPolicy";
import { usagePermissionAtEvent, usagePermissionCurrent, captureAuthenticationUsagePermission } from "./privacy";
import { usageFailure, usageHandedToSDK } from "./usageDiagnostics";
import { safeUsageFields, type UsageFields, type UsageMilestone } from "../utils/usageMilestones";
import { safeCommerceUsage } from "../utils/commerceUsage";
import { beginScreenDiagnostic, screenFocusInterval, type ScreenFailureStage } from "./androidScreenDiagnostics";

/**
 * Consent-gated native usage analytics. Reddit remains Android-only and has
 * an independent advertising-measurement choice. Unknown/declined choices
 * never emit or queue events. Errors cannot block essential app functionality.
 */

type EventParams = Record<string, string | number | boolean | undefined>;

type RedditEventName =
  | "first_open"
  | "readiness_test_completed"
  | "readiness_score_viewed"
  | "subscription_started"
  | "purchase";

const INSTALL_ID_KEY = "analytics_install_id_v1";
const FIRST_OPEN_SENT_KEY = "reddit_first_open_sent_v1";

async function getInstallId(): Promise<string> {
  const existing = await AsyncStorage.getItem(INSTALL_ID_KEY);
  if (existing) return existing;
  const created = Crypto.randomUUID();
  await AsyncStorage.setItem(INSTALL_ID_KEY, created);
  return created;
}

/** Best-effort server relay. Reddit credentials are never present in this bundle. */
async function mirrorToReddit(
  eventName: RedditEventName,
  metadata?: { plan?: string; value?: number; currency?: string },
): Promise<boolean> {
  if (!REDDIT_MEASUREMENT_RELEASE_VERIFIED) return false;
  await privacyReady;
  if (!isAndroid() || !optionalAllowed("advertising")) return false;
  const controller = optionalRequest();
  try {
    const domain = process.env.EXPO_PUBLIC_DOMAIN ?? "summitready.uk";
    const installId = await getInstallId();
    if (!optionalAllowed("advertising") || controller.signal.aborted) return false;
    const response = await fetch(`https://${domain}/api/reddit-conversions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        eventName,
        eventAt: Date.now(),
        conversionId: Crypto.randomUUID(),
        installId,
        advertisingConsent: true,
        ...metadata,
      }),
      signal: controller.signal,
    });
    return response.ok;
  } catch (err) {
    if (__DEV__) console.warn(`[analytics] Failed to mirror "${eventName}" to Reddit`, err);
    return false;
  } finally {
    releaseOptionalRequest(controller);
    if (!optionalAllowed("advertising")) {
      await AsyncStorage.removeItem(INSTALL_ID_KEY).catch(() => {});
    }
  }
}

/** Mirrors Firebase's automatic first_open once per app installation. Retries after failures. */
export async function logFirstOpenForReddit(): Promise<void> {
  if (!REDDIT_MEASUREMENT_RELEASE_VERIFIED) return;
  await privacyReady;
  if (!isAndroid() || !optionalAllowed("advertising")) return;
  if ((await AsyncStorage.getItem(FIRST_OPEN_SENT_KEY)) === "1") return;
  if (await mirrorToReddit("first_open") && optionalAllowed("advertising")) {
    await AsyncStorage.setItem(FIRST_OPEN_SENT_KEY, "1");
  }
}

function isAndroid(): boolean {
  return Platform.OS === "android";
}

let analyticsInstance: Promise<ReturnType<typeof import("@react-native-firebase/analytics").default>> | undefined;
async function getAnalyticsInstance() {
  await usageNativeReadyForEvent();
  // Concurrent foreground visits share module acquisition, not event payloads.
  // Failed acquisition is retryable only for subsequent eligible work.
  return analyticsInstance ??= import("@react-native-firebase/analytics").then(module => module.default()).catch(error => {
    analyticsInstance = undefined;
    throw error;
  });
}

/** Consent-gated Firebase event with a deliberately narrow parameter allowlist. */
export async function logAnalyticsEvent(name: string, params?: EventParams): Promise<void> {
  await handoffAnalyticsEvent(name, params);
}

/** True means SDK promise resolved, NEVER provider receipt/delivery. */
export async function handoffAnalyticsEvent(name: string, params?: EventParams): Promise<boolean> {
  if (!nativeAnalyticsAvailable()) return false;
  return dispatchUsageEvent(name, params, await usagePermissionAtEvent());
}

async function dispatchUsageEvent(name: string, params: EventParams | undefined, ticket: number | null,
  current = () => true): Promise<boolean> {
  if (ticket === null || !nativeAnalyticsAvailable()) return false;
  try {
    const analytics = await getAnalyticsInstance();
    if (!usagePermissionCurrent(ticket) || !current()) return false;
    // Never send location names, readiness scores or coaching text as analytics.
    // Only the bounded milestone schema may introduce step/surface values.
    const milestone = safeUsageFields(name as UsageMilestone, params as UsageFields);
    const safe = safeCommerceUsage(params);
    await analytics.logEvent(name, milestone ?? safe);
    usageHandedToSDK("event");
    return true;
  } catch {
    usageFailure("event_failed");
    return false;
  }
}

/** Capture before finalize/setActive; call only after successful activation.
 * A failed/cancelled auth never completes this one-use action.
 */
export function prepareAuthenticationUsage(sessionId: string | null | undefined) {
  const permission = captureAuthenticationUsagePermission(sessionId);
  return async (event: "sign_up" | "login", method: "email" | "email_mfa" | "google" | "apple") =>
    dispatchUsageEvent(event, { method }, await permission());
}

/** Consent-gated native screen_view. */
export async function logScreenView(screenName: string, screenClass?: string, current = () => true): Promise<void> {
  const diagnostic = beginScreenDiagnostic();
  let stage: ScreenFailureStage = "eligibility";
  try {
    if (!current()) { diagnostic.blocked("visit_no_longer_current"); return; }
    if (!nativeAnalyticsAvailable()) { diagnostic.blocked("native_unavailable"); return; }
    const ticket = await usagePermissionAtEvent();
    if (ticket === null) { diagnostic.blocked("consent_not_granted_or_unresolved"); return; }
    if (!current()) { diagnostic.blocked("visit_no_longer_current"); return; }
    stage = "setup";
    const analytics = await getAnalyticsInstance();
    if (!usagePermissionCurrent(ticket)) { diagnostic.blocked("permission_changed"); return; }
    if (!current()) { diagnostic.blocked("visit_no_longer_current"); return; }
    stage = "dispatch";
    diagnostic.invoked();
    await analytics.logScreenView({
      screen_name: screenName,
      screen_class: screenClass ?? screenName,
    });
    diagnostic.resolved();
    usageHandedToSDK("screen");
  } catch (error) {
    diagnostic.failed(stage);
    // Preserve the pre-existing early rejection contract, including on iOS.
    // Only account for it; do not swallow, retry or transmit the failed view.
    if (stage === "eligibility") throw error;
    usageFailure("screen_failed");
  }
}

/** Usage milestones never call an advertising relay or retroactively replay. */
export function logUsageMilestone(name: UsageMilestone, fields?: UsageFields): Promise<void> {
  const safe = safeUsageFields(name, fields);
  return safe ? logAnalyticsEvent(name, safe) : Promise.resolve();
}

/** Capture a UI action BEFORE asynchronous navigation/storage. Completing it
 * cannot adopt a later grant or a different account. No persistence or replay.
 */
export function prepareUsageAction(name: UsageMilestone, fields?: UsageFields) {
  const safe = safeUsageFields(name, fields);
  const permission = usagePermissionAtEvent();
  let used = false;
  return async () => {
    if (used || !safe) return false;
    used = true;
    try { return await dispatchUsageEvent(name, safe, await permission); }
    catch { usageFailure("event_failed"); return false; }
  };
}

/** A pricing/step visit is a focused foreground interval, not a component
 * mount. Uses the same no-redraw/no-retroactive-grant semantics as screen_view.
 * Only bounded fields are forwarded by dispatchUsageEvent.
 */
export function useUsageVisit(name: string, params?: EventParams): void {
  const fields = JSON.stringify(safeUsageFields(name as UsageMilestone, params as UsageFields) ??
    safeCommerceUsage(params));
  useFocusEffect(useCallback(() => {
    let focused = true, active = false, generation = 0;
    const enter = (state: string | null) => {
      const next = state === "active";
      if (next === active) return;
      active = next;
      const visit = ++generation;
      if (!next) return;
      const permission = usagePermissionAtEvent();
      void (async () => {
        const ticket = await permission;
        if (ticket === null || !focused || !active || visit !== generation) return;
        // Check the focus fence again after native setup, just before dispatch.
        await dispatchUsageEvent(name, JSON.parse(fields), ticket,
          () => focused && active && visit === generation);
      })().catch(() => usageFailure("event_failed"));
    };
    enter(AppState.currentState);
    const listener = AppState.addEventListener("change", enter);
    return () => { focused = false; active = false; generation++; listener.remove(); };
  }, [name, fields]));
}

/**
 * One attempt per foreground focus interval, including kept-mounted tabs.
 * Blur/background cancels pending work, redraws do not create visits.
 * Consent grant alone never retries an earlier visit. Re-enter to count.
 */
export function useScreenView(screenName: string, screenClass?: string): void {
  useFocusEffect(useCallback(() => {
    if (isAndroid()) screenFocusInterval();
    let active = false;
    let generation = 0;
    let focused = true;
    const enter = (state: string | null) => {
      const next = state === "active";
      if (next === active) return;
      active = next;
      const visit = ++generation;
      if (next) void logScreenView(screenName, screenClass,
        () => focused && active && visit === generation);
    };
    enter(AppState.currentState);
    const listener = AppState.addEventListener("change", enter);
    return () => { focused = false; active = false; generation += 1; listener.remove(); };
  }, [screenName, screenClass]));
}

// ── Named event helpers (19 events) ─────────────────────────────────────────

/** Root became ready, not a store install or a unique SDK first_open/app_open. */
export function logAppOpen(): Promise<void> {
  return logAnalyticsEvent("app_ready");
}

/** A new account was created. */
export function logSignUp(method: "email" | "google" | "apple"): Promise<void> {
  return logAnalyticsEvent("sign_up", { method });
}

/** An existing user signed in. */
export function logLogin(method: "email" | "email_mfa" | "google" | "apple"): Promise<void> {
  return logAnalyticsEvent("login", { method });
}

/** The readiness/fitness questionnaire was completed. */
export function logReadinessTestCompleted(params: {
  readiness_score?: number;
  fitness_level?: string;
}): Promise<void> {
  void mirrorToReddit("readiness_test_completed");
  return logAnalyticsEvent("readiness_test_completed", params);
}

/** A summit/mountain target was selected. */
export function logMountainSelected(params: {
  mountain_name: string;
  difficulty?: string;
}): Promise<void> {
  return logAnalyticsEvent("mountain_selected", params);
}

/** A personalised training plan was generated for a goal. */
export function logTrainingPlanGenerated(params: {
  mountain_name: string;
  weeks?: number;
}): Promise<void> {
  return logAnalyticsEvent("training_plan_generated", params);
}

/** A hill training session (live GPS tracked) was started. */
export function logHillSessionStarted(params?: { hill_name?: string }): Promise<void> {
  return logAnalyticsEvent("hill_session_started", params);
}

/** A hill training session was completed (either live-tracked or manually logged). */
export function logHillSessionCompleted(params?: {
  hill_name?: string;
  elevation_gain?: number;
  reps?: number;
  source?: "gps_tracked" | "manual";
}): Promise<void> {
  return logAnalyticsEvent("hill_session_completed", params);
}

/** A workout start action, not completion, duration or a health measurement. */
export function logWorkoutStarted(params?: { workout_type?: string }): Promise<void> {
  return logUsageMilestone("workout_started");
}

/** A generic training-plan workout was marked complete. */
export function logWorkoutCompleted(params?: {
  workout_type?: string;
  week_number?: number;
}): Promise<void> {
  return logAnalyticsEvent("workout_completed", params);
}

/** A GPS-tracked hike was recorded/saved. */
export function logHikeTracked(params?: {
  distance_km?: number;
  elevation_gain?: number;
  duration_min?: number;
}): Promise<void> {
  return logAnalyticsEvent("hike_tracked", params);
}

/** The AI coach was used (assessment or a direct question). */
export function logAiCoachUsed(params?: {
  interaction_type?: "ask" | "assessment";
}): Promise<void> {
  return logAnalyticsEvent("ai_coach_used", params);
}

/** A challenge was started. */
export function logChallengeStarted(params: { challenge_id: string }): Promise<void> {
  return logAnalyticsEvent("challenge_started", params);
}

/** A challenge was completed. */
export function logChallengeCompleted(params: { challenge_id: string }): Promise<void> {
  return logAnalyticsEvent("challenge_completed", params);
}

/** The readiness score was viewed on the dashboard. */
export function logReadinessScoreViewed(params: { readiness_score: number }): Promise<void> {
  void mirrorToReddit("readiness_score_viewed");
  return logAnalyticsEvent("readiness_score_viewed", params);
}

/** The readiness score improved after logging activity. */
export function logReadinessScoreImproved(params: {
  readiness_score: number;
  previous_score: number;
}): Promise<void> {
  return logAnalyticsEvent("readiness_score_improved", params);
}

/** A free-trial subscription period was started. */
export function logTrialStarted(params?: { plan?: string }): Promise<void> {
  void mirrorToReddit("subscription_started", { plan: params?.plan });
  return logAnalyticsEvent("trial_started", params);
}

/** Client purchase completion only; NEVER a unique first-paying-subscriber count. */
export function logSubscriptionStarted(params?: { plan?: string }): Promise<void> {
  void mirrorToReddit("subscription_started", { plan: params?.plan });
  return logAnalyticsEvent("subscription_purchase_completed", params);
}

/** Client action, not server-verified first payment or an attributed conversion. */
export function logPurchase(params: { plan?: string; value?: number; currency?: string }): Promise<void> {
  void mirrorToReddit("purchase", params);
  return logAnalyticsEvent("purchase_completed", {
    plan: params.plan,
    value: params.value,
    currency: params.currency,
  });
}

/** A subscription was cancelled. Currently unused — see report. */
export function logSubscriptionCancelled(params?: { plan?: string }): Promise<void> {
  return logAnalyticsEvent("subscription_cancelled", params);
}
