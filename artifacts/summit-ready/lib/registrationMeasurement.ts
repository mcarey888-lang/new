import * as Crypto from "expo-crypto";
import { APPSFLYER_CONSENT_VERSION } from "../utils/appsFlyerPolicy";
import { REDDIT_APPSFLYER_CONSENT_VERSION } from "../utils/redditAppsFlyerConsent";
import { privacyDecisionRevision, saveRegistrationPartnerChoices, subscribePrivacy } from "./privacy";

/** Process-local choices only. No anonymous partner profile, SDK or event
 * journal. Closing the app expires an abandoned choice instead of replaying it. */
type Draft = { openai: boolean; reddit: boolean; choiceAt: number; generation: string; decisionRevision: number };
let draft: Draft | null = null;
let revision = 0;
let transitions = 0;
let owner: string | null | undefined;
let session: string | null = null;
const listeners = new Set<() => void>();
const authListeners = new Set<() => void>();
const MAX_AGE = 30 * 60_000;
const notify = () => listeners.forEach(listener => listener());
export const registrationMeasurementSnapshot = () => draft;
export function subscribeRegistrationMeasurement(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function chooseRegistrationMeasurement(openai: boolean, reddit: boolean) {
  revision += 1;
  draft = owner === null
    ? { openai, reddit, choiceAt: Date.now(), generation: Crypto.randomUUID(),
        decisionRevision: privacyDecisionRevision() }
    : null;
  notify();
}
/** Called alongside the existing auth bridge, before passive gate effects. */
export function setRegistrationMeasurementOwner(next: string | null | undefined, nextSession?: string | null) {
  const id = next ? nextSession ?? null : null;
  if (owner !== next || session !== id) {
    // A switch/log-out can never pass an older person's in-memory choice on.
    if (owner) revision += 1;
    transitions += 1;
    owner = next; session = id;
    draft = null;
    notify();
  }
  authListeners.forEach(listener => listener());
}

/** Capture BEFORE create()/SSO, not finalize(). A fresh choice is consumed by
 * this attempt. Cancellation/failure cannot transfer it to the next attempt.
 * Completion only saves permissions; the server still verifies account age. */
export function prepareRegistrationMeasurement() {
  const captured = owner === null ? draft : null;
  const startRevision = revision;
  const startTransitions = transitions;
  draft = null; notify();
  let used = false;
  return async (outcome: "sign_up" | "login" | null, expectedSession?: string | null): Promise<boolean> => {
    if (used) return false;
    used = true;
    const current = () => revision === startRevision && transitions <= startTransitions + 1 &&
      !!captured && captured.choiceAt <= Date.now() && Date.now() - captured.choiceAt <= MAX_AGE;
    if (outcome !== "sign_up" || !expectedSession || !current()) return false;
    const matched = await new Promise<boolean>(resolve => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const finish = (ok: boolean) => {
        authListeners.delete(check);
        unsubscribe();
        if (timer !== undefined) clearTimeout(timer);
        resolve(ok);
      };
      const check = () => {
        if (!current() || captured?.decisionRevision !== privacyDecisionRevision()) return finish(false);
        if (owner && session === expectedSession) return finish(true);
        if (transitions !== startTransitions) finish(false);
      };
      authListeners.add(check);
      const unsubscribe = subscribePrivacy(check);
      timer = setTimeout(() => finish(false), 5000);
      check();
    });
    if (!matched || !captured || !owner) return false;
    const activatedOwner = owner;
    const bound = () => current() && owner === activatedOwner && session === expectedSession;
    try {
      return await saveRegistrationPartnerChoices({
        decisionRevision: captured.decisionRevision,
        appsFlyer: { version: APPSFLYER_CONSENT_VERSION, owner: activatedOwner,
          allowed: captured.openai, generation: captured.generation, choiceAt: captured.choiceAt },
        redditAppsFlyer: { version: REDDIT_APPSFLYER_CONSENT_VERSION, owner: activatedOwner,
          allowed: captured.reddit, generation: captured.generation, choiceAt: captured.choiceAt },
        current: bound,
      });
    } catch { return false; } // Save failure denies; never block account creation.
  };
}

export function clearRegistrationMeasurement() {
  revision += 1; draft = null; notify(); authListeners.forEach(listener => listener());
}
