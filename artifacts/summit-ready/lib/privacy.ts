import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Crypto from "expo-crypto";
import type { ConsentSettings } from "@react-native-firebase/analytics";
import { nativeAnalyticsAvailable } from "./nativeAnalyticsAvailable";
import { PRIVACY_KEY, parsePrivacyChoice, permits, type PrivacyChoice } from "../utils/privacyConsent";
import { APPSFLYER_CONSENT_VERSION, type AppsFlyerChoice } from "../utils/appsFlyerPolicy";
import { REDDIT_APPSFLYER_CONSENT_VERSION, type RedditAppsFlyerChoice } from "../utils/redditAppsFlyerConsent";
import { usageFailure, usageNativeReady } from "./usageDiagnostics";

let choice: PrivacyChoice | null = null;
let loaded = false;
let writingChoice = false;
let activeChoiceSaves = 0;
let revision = 0;
let consentRevision = 0;
let authTransitions = 0;
let usageSession: string | null = null;
const authListeners = new Set<() => void>();
let usageOwner: string | null | undefined;
let usageOwnerBound = false;
let nativeAccountResetNeeded = false;
const listeners = new Set<() => void>();
const requests = new Set<AbortController>();
let nativeQueue = Promise.resolve();
let choiceStorageQueue = Promise.resolve();
export const privacySnapshot = () => choice;
export const privacyLoaded = () => loaded;
export const privacyChoiceSettled = () => !writingChoice;
export const privacyDecisionRevision = () => consentRevision;
/** A grant generation, not an identity. A withdrawal/regrant invalidates old work. */
export const captureUsagePermission = (): number | null =>
  loaded && !writingChoice && (!usageOwnerBound || usageOwner !== undefined) &&
    permits(choice, "analytics") ? revision : null;
export const usagePermissionCurrent = (ticket: number): boolean =>
  ticket === revision && captureUsagePermission() !== null;
/** Only wait for the ORIGINAL persisted choice. A new grant/change cannot
 * retroactively authorize work started before it. No event journal or replay. */
export function usagePermissionAtEvent(): number | null | Promise<number | null> {
  if (loaded) return captureUsagePermission();
  const originalRevision = revision;
  return privacyReady.then(() =>
    originalRevision === revision ? captureUsagePermission() : null);
}

/** Called by the auth bridge before passive screen effects. IDs stay in memory
 * and are never sent to Firebase. Device usage choice remains independent of
 * account-scoped advertising choices; only NEW work may use it after a switch. */
export function setUsageAnalyticsOwner(owner: string | null | undefined, sessionId?: string | null) {
  const session = owner ? sessionId ?? null : null;
  const changed = owner !== usageOwner || session !== usageSession;
  usageSession = session;
  if (changed) authTransitions += 1;
  if (!usageOwnerBound) {
    if (owner !== undefined) { usageOwner = owner; usageOwnerBound = true; }
    authListeners.forEach(listener => listener());
    return;
  }
  if (owner === usageOwner) {
    authListeners.forEach(listener => listener());
    return;
  }
  usageOwner = owner;
  revision += 1;
  // Reset the anonymous native instance between accounts. Serialize with all
  // consent configuration; an already-received provider request is not recalled.
  nativeAccountResetNeeded = true;
  queueNative();
  // Attach a handler immediately even if no subsequent event awaits the queue.
  void nativeQueue.catch(() => usageFailure("native_setup_failed"));
  authListeners.forEach(listener => listener());
}

/** A one-use, process-local successful-auth handoff, captured BEFORE activation.
 * Only its exact SDK session may cross one owner transition. No stored events,
 * later grants, unrelated accounts, or arbitrary generation rebasing.
 * Session/owner values remain local and are never analytics properties.
 */
export function captureAuthenticationUsagePermission(sessionId: string | null | undefined) {
  const permitted = captureUsagePermission() !== null && !!sessionId;
  const consent = consentRevision;
  const transitions = authTransitions;
  let used = false;
  return async (): Promise<number | null> => {
    if (used || !permitted) return null;
    used = true;
    return new Promise(resolve => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const finish = (ticket: number | null) => {
        authListeners.delete(check);
        if (timer !== undefined) clearTimeout(timer);
        resolve(ticket);
      };
      const check = () => {
        if (consent !== consentRevision || captureUsagePermission() === null ||
            authTransitions > transitions + 1) return finish(null);
        if (usageOwner && usageSession === sessionId) return finish(captureUsagePermission());
        if (authTransitions !== transitions) finish(null);
      };
      authListeners.add(check);
      timer = setTimeout(() => finish(null), 5000);
      check();
    });
  };
}
export const subscribePrivacy = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};
const notify = () => listeners.forEach(listener => listener());
export const optionalAllowed = (purpose: "analytics" | "advertising" | "openai") => permits(choice, purpose);
export function optionalRequest(): AbortController {
  const controller = new AbortController();
  requests.add(controller);
  return controller;
}
export function releaseOptionalRequest(controller: AbortController) { requests.delete(controller); }

async function configureNative(expectedRevision: number): Promise<void> {
  if (!nativeAnalyticsAvailable()) return;
  const sdk = (await import("@react-native-firebase/analytics")).default();
  await sdk.setAnalyticsCollectionEnabled(false);
  if (nativeAccountResetNeeded) {
    // A failed reset stays required across setup retries. Never enable a new
    // account using the previous anonymous SDK instance after a reset failure.
    await sdk.resetAnalyticsData();
    if (expectedRevision === revision) nativeAccountResetNeeded = false;
  }
  // Google advertising identifiers and signals remain off even when Reddit
  // measurement is chosen. iOS does not use the Reddit relay.
  // RNFirebase forwards these keys verbatim. Android reads snake_case Bundle
  // keys; camelCase booleans pass JS validation but leave native consent denied.
  const consent: ConsentSettings = {
    analytics_storage: optionalAllowed("analytics"),
    ad_storage: false, ad_user_data: false, ad_personalization: false,
  };
  await sdk.setConsent(consent);
  if (expectedRevision === revision && optionalAllowed("analytics")) {
    if (!usageOwnerBound || usageOwner !== undefined) await sdk.setAnalyticsCollectionEnabled(true);
  } else if (!optionalAllowed("analytics")) {
    await sdk.resetAnalyticsData();
  }
}
function queueNative() {
  const expected = revision;
  const operation = nativeQueue.catch(() => {}).then(() => configureNative(expected));
  nativeQueue = operation;
  return operation;
}
export const privacyReady = AsyncStorage.getItem(PRIVACY_KEY)
  .then(async raw => {
    choice = parsePrivacyChoice(raw);
  })
  .catch(() => { choice = null; usageFailure("consent_read_failed"); }) // Failure is not consent.
  .finally(() => { loaded = true; notify(); });

let nativeInitialisation: Promise<void> | undefined;
export function initialiseNativePrivacy() {
  return nativeInitialisation ??= privacyReady.then(() => queueNative()).then(() => {
    usageNativeReady();
  }).catch(error => {
    // A transient SDK failure must not poison every later event, even after a
    // subsequent consent save succeeds. Retry configuration, never old events.
    nativeInitialisation = undefined;
    usageFailure("native_setup_failed");
    throw error;
  });
}

/** A successful initial setup is not permission to bypass a later save/reset.
 * A failed queue operation is retried by a NEW eligible action, not by replay. */
export async function usageNativeReadyForEvent(): Promise<void> {
  await initialiseNativePrivacy();
  try {
    await nativeQueue;
  } catch (error) {
    nativeInitialisation = undefined;
    usageFailure("native_setup_failed");
    throw error;
  }
}

/** Read existing identifiers only for the person's erasure request. Never
 * generate a Reddit identifier or enable an SDK to obtain one. */
export async function privacyErasureIdentifiers(): Promise<Record<string, string>> {
  const result: Record<string, string> = {};
  const reddit = await AsyncStorage.getItem("analytics_install_id_v1").catch(() => null);
  if (reddit) result.redditInstallationId = reddit;
  if (nativeAnalyticsAvailable() && optionalAllowed("analytics")) {
    try {
      const sdk = (await import("@react-native-firebase/analytics")).default();
      const id = await sdk.getAppInstanceId();
      if (id) result.firebaseAppInstanceId = id;
    } catch { /* Provider review remains pending when an identifier is unavailable. */ }
  }
  return result;
}

/** Onboarding changes usage only; it must not grant, renew or withdraw a
 * separately recorded advertising purpose or change its owner/generation. */
export function saveUsagePrivacyChoice(analytics: boolean): Promise<void> {
  return savePrivacyChoice(analytics, false, false, undefined, undefined, undefined, true);
}

type RegistrationChoices = {
  appsFlyer: AppsFlyerChoice; redditAppsFlyer: RedditAppsFlyerChoice;
  decisionRevision: number;
  current(): boolean;
};

/** Attach a real earlier choice to its newly activated account, never re-date it.
 * The caller proves a one-use successful signup/session transition. This does
 * not start the SDK, report registration or grant legacy direct-CAPI permission. */
export async function saveRegistrationPartnerChoices(
  registration: RegistrationChoices,
): Promise<boolean> {
  await privacyReady;
  if (writingChoice || registration.decisionRevision !== consentRevision || !registration.current() ||
      usageOwner !== registration.appsFlyer.owner ||
      registration.redditAppsFlyer.owner !== usageOwner) return false;
  await savePrivacyChoice(choice?.analytics === true, false, false, usageOwner,
    registration.appsFlyer.allowed, registration.redditAppsFlyer.allowed, false, registration);
  return registration.current() && choice?.appsFlyer === registration.appsFlyer &&
    choice?.redditAppsFlyer === registration.redditAppsFlyer;
}

export async function savePrivacyChoice(analytics: boolean, advertising: boolean, openai = false, owner?: string, appsFlyer?: boolean, redditAppsFlyer?: boolean, usageOnly = false, registration?: RegistrationChoices): Promise<void> {
  await privacyReady;
  if (registration && (registration.decisionRevision !== consentRevision || !registration.current())) return;
  // Fence JS emission and abort outstanding relay requests before asynchronous
  // storage/SDK operations. No past events are replayed after an opt-in.
  revision += 1;
  consentRevision += 1;
  writingChoice = true;
  activeChoiceSaves += 1;
  authListeners.forEach(listener => listener());
  requests.forEach(controller => controller.abort());
  requests.clear();
  const previousAF = choice?.appsFlyer;
  const afOwner = owner ?? previousAF?.owner;
  const allowedAF = appsFlyer === true && !!owner;
  const afChoice: AppsFlyerChoice | undefined = afOwner && (appsFlyer !== undefined || previousAF)
    ? previousAF?.owner === afOwner && previousAF.allowed === allowedAF
      ? previousAF
      : { version: APPSFLYER_CONSENT_VERSION, owner: afOwner, allowed: allowedAF,
          generation: Crypto.randomUUID(), choiceAt: Date.now() }
    : undefined;
  const previousReddit = choice?.redditAppsFlyer;
  const redditOwner = owner ?? previousReddit?.owner;
  const allowedReddit = redditAppsFlyer === true && !!owner;
  const redditChoice: RedditAppsFlyerChoice | undefined = redditOwner && (redditAppsFlyer !== undefined || previousReddit)
    ? previousReddit?.owner === redditOwner && previousReddit.allowed === allowedReddit
      ? previousReddit
      : { version: REDDIT_APPSFLYER_CONSENT_VERSION, owner: redditOwner, allowed: allowedReddit,
          generation: Crypto.randomUUID(), choiceAt: Date.now() }
    : undefined;
  choice = usageOnly
    ? { ...(choice ?? { version: 1, advertising: false }), analytics }
    : { version: 1, analytics, advertising, openai: openai && !!owner,
    openaiOwner: owner, openaiGeneration: Crypto.randomUUID(), openaiChoiceAt: Date.now(),
    ...(afChoice ? { appsFlyer: registration?.appsFlyer ?? afChoice } : {}),
    ...(redditChoice ? { redditAppsFlyer: registration?.redditAppsFlyer ?? redditChoice } : {}) };
  const next = choice;
  const expected = revision;
  notify();
  try {
    // Serialize persistence so an older signup handoff cannot overwrite a newer
    // withdrawal while storage/native setup is pending. Fence immediately above;
    // only the current revision can persist. No events are queued or replayed.
    const operation = choiceStorageQueue.catch(() => {}).then(async () => {
      const current = () => expected === revision && (!registration || registration.current());
      const cancelRegistration = async () => {
        // An account switch during a slow write must not leave an uncommitted
        // grant available if the same account returns later. Never overwrite a
        // newer settings choice: this candidate must still own the snapshot.
        if (registration && choice === next) {
          choice = { ...next, appsFlyer: { ...registration.appsFlyer, allowed: false },
            redditAppsFlyer: { ...registration.redditAppsFlyer, allowed: false } };
          revision += 1; consentRevision += 1; notify();
          await AsyncStorage.removeItem(PRIVACY_KEY);
        }
      };
      if (!current()) { await cancelRegistration(); return; }
      await AsyncStorage.removeItem(PRIVACY_KEY);
      await queueNative();
      if (!current()) { await cancelRegistration(); return; }
      await AsyncStorage.setItem(PRIVACY_KEY, JSON.stringify(next));
      if (!current()) { await cancelRegistration(); return; }
      if (!next.advertising) await AsyncStorage.multiRemove(["analytics_install_id_v1", "reddit_first_open_sent_v1"]);
    });
    choiceStorageQueue = operation;
    await operation;
  } catch (error) {
    if (expected !== revision) throw error;
    choice = { version: 1, analytics: false, advertising: false, openai: false,
      openaiOwner: owner, openaiGeneration: choice?.openaiGeneration, openaiChoiceAt: choice?.openaiChoiceAt,
      ...(afChoice ? { appsFlyer: { ...afChoice, allowed: false } } : {}),
      ...(redditChoice ? { redditAppsFlyer: { ...redditChoice, allowed: false } } : {}) };
    revision += 1;
    notify();
    await queueNative().catch(() => {});
    await AsyncStorage.removeItem(PRIVACY_KEY).catch(() => {});
    throw error;
  } finally {
    activeChoiceSaves -= 1;
    writingChoice = activeChoiceSaves > 0;
    notify();
  }
}
