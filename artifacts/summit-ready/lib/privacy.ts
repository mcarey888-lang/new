import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Crypto from "expo-crypto";
import type { ConsentSettings } from "@react-native-firebase/analytics";
import { nativeAnalyticsAvailable } from "./nativeAnalyticsAvailable";
import { PRIVACY_KEY, parsePrivacyChoice, permits, type PrivacyChoice } from "../utils/privacyConsent";
import { APPSFLYER_CONSENT_VERSION, type AppsFlyerChoice } from "../utils/appsFlyerPolicy";
import { REDDIT_APPSFLYER_CONSENT_VERSION, type RedditAppsFlyerChoice } from "../utils/redditAppsFlyerConsent";

let choice: PrivacyChoice | null = null;
let loaded = false;
let writingChoice = false;
let revision = 0;
const listeners = new Set<() => void>();
const requests = new Set<AbortController>();
let nativeQueue = Promise.resolve();
export const privacySnapshot = () => choice;
export const privacyLoaded = () => loaded;
export const privacyChoiceSettled = () => !writingChoice;
/** A grant generation, not an identity. A withdrawal/regrant invalidates old work. */
export const captureUsagePermission = (): number | null =>
  loaded && !writingChoice && permits(choice, "analytics") ? revision : null;
export const usagePermissionCurrent = (ticket: number): boolean =>
  ticket === revision && captureUsagePermission() !== null;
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
    await sdk.setAnalyticsCollectionEnabled(true);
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
  .catch(() => { choice = null; }) // A failed initialisation is not consent.
  .finally(() => { loaded = true; notify(); });

let nativeInitialisation: Promise<void> | undefined;
export function initialiseNativePrivacy() {
  return nativeInitialisation ??= privacyReady.then(() => queueNative()).catch(error => {
    // A transient SDK failure must not poison every later event, even after a
    // subsequent consent save succeeds. Retry configuration, never old events.
    nativeInitialisation = undefined;
    throw error;
  });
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

export async function savePrivacyChoice(analytics: boolean, advertising: boolean, openai = false, owner?: string, appsFlyer?: boolean, redditAppsFlyer?: boolean, usageOnly = false): Promise<void> {
  await privacyReady;
  // Fence JS emission and abort outstanding relay requests before asynchronous
  // storage/SDK operations. No past events are replayed after an opt-in.
  revision += 1;
  writingChoice = true;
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
    ...(afChoice ? { appsFlyer: afChoice } : {}),
    ...(redditChoice ? { redditAppsFlyer: redditChoice } : {}) };
  notify();
  try {
    // Remove a prior grant first: a failed write must not resurrect that grant
    // on the next launch. A failed removal is surfaced to the person.
    await AsyncStorage.removeItem(PRIVACY_KEY);
    await queueNative();
    await AsyncStorage.setItem(PRIVACY_KEY, JSON.stringify(choice));
    if (!choice.advertising) await AsyncStorage.multiRemove(["analytics_install_id_v1", "reddit_first_open_sent_v1"]);
  } catch (error) {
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
    writingChoice = false;
    notify();
  }
}
