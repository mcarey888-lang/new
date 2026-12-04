import React, { useEffect, useRef } from "react";
import { useAuth } from "@clerk/expo";
import { AppState, Platform } from "react-native";
import NetInfo from "@react-native-community/netinfo";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { APPSFLYER_RELEASE_VERIFIED, appsFlyerReadiness } from "@/utils/appsFlyerPolicy";
import { createAppsFlyerPreparation, type AppsFlyerJournal } from "@/lib/appsFlyerPreparation";
import { nativeAnalyticsAvailable } from "@/lib/nativeAnalyticsAvailable";
import { privacyReady, privacySnapshot, privacyChoiceSettled, subscribePrivacy,
  privacyDecisionRevision } from "@/lib/privacy";
import { loadAppsFlyerAndroid } from "@/lib/appsFlyerAndroid";
import { partnerChoicesForOwner, partnerChoiceCurrent } from "../utils/partnerMeasurementChoices";
import { createPartnerWithdrawalSync } from "../lib/partnerMeasurementWithdrawal";
import { createPartnerServerBinding } from "../lib/partnerServerBinding";
import { attachControlledMeasurement, controlledTestBuildEnabled,
  resolveControlledTestIdentity, CONTROLLED_DEVICE_PROOF_KEY,
  CONTROLLED_DEVICE_LEASE_KEY } from "../lib/controlledMeasurementRuntime";
import { setControlledTrialAuth, existingControlledTrial } from "../lib/controlledTrialRuntime";

const JOURNAL = "summitready_appsflyer_quarantine_v1";
/** The source lock returns before journal/native/network observers. The
 * authenticated SDK handoff exists; native linking is still unavailable.
 * There is no fallback to direct OpenAI or a premium attribution API.
 */
export function AppsFlyerPreparationGate({ children }: { children: React.ReactNode }) {
  const { userId, sessionId, isLoaded, getToken } = useAuth();
  const owner = isLoaded ? userId ?? null : null;
  const latest = useRef(owner); latest.current = owner;
  const latestSession = useRef(sessionId); latestSession.current = sessionId;
  useEffect(() => {
    // A different JWT cannot flush an old account: the server independently
    // matches the approved device, hashed owner and exact session.
    setControlledTrialAuth(owner, sessionId ?? null, getToken, privacyDecisionRevision);
  }, [owner, sessionId, getToken]);
  useEffect(() => {
    if (!controlledTestBuildEnabled(Platform.OS, nativeAnalyticsAvailable())) return;
    const reconcile = () => {
      const trial = existingControlledTrial();
      if (!trial) return;
      // Trial-only purpose: never promotes these choices to public advertising
      // preferences. Any actual privacy decision revision invalidates the trial.
      const choices = privacyChoiceSettled() ? trial.snapshot().choices : { openai: false, reddit: false };
      trial.accountChoices(choices);
      trial.pulse();
    };
    const remove = subscribePrivacy(reconcile);
    const app = AppState.addEventListener("change", value => {
      existingControlledTrial()?.foreground(value === "active");
      if (value === "active") reconcile();
    });
    const tick = setInterval(reconcile, 1000);
    return () => { remove(); app.remove(); clearInterval(tick); };
  }, []);
  // Independent, non-transmitting test preparation. Never widens the original
  // production gate below. Empty source enrollment cannot start any SDK or I/O.
  useEffect(() => {
    if (!controlledTestBuildEnabled(Platform.OS, nativeAnalyticsAvailable())) return;
    let active = true;
    let foreground = AppState.currentState === "active";
    let nativeBuild: string | null = null;
    let identity: { ownerDigest: string; deviceDigest: string } | null = null;
    const observer = attachControlledMeasurement({
      now: Date.now, monotonic: () => performance.now(),
      state: () => ({
        internalAndroid: controlledTestBuildEnabled(Platform.OS, nativeAnalyticsAvailable()),
        nativeBuild, owner: active && latest.current === owner && latestSession.current === sessionId ? owner : null,
        session: sessionId ?? null, ownerDigest: identity?.ownerDigest ?? null,
        deviceDigest: identity?.deviceDigest ?? null, foreground,
        settled: privacyChoiceSettled(), choices: privacySnapshot(),
      }),
    });
    const reconcile = () => { if (active) observer.reconcile(); };
    reconcile();
    const unsubscribe = subscribePrivacy(reconcile);
    const foregroundSubscription = AppState.addEventListener("change", state => {
      foreground = state === "active";
      reconcile();
    });
    // Expiry/withdrawal rechecks abort local permits, not a claimed native purge.
    const expiry = setInterval(reconcile, 1000);
    void (async () => {
      try {
        const app = await import("expo-application");
        const proof = owner ? await resolveControlledTestIdentity(owner, app.nativeBuildVersion, {
          hash: async value => {
            const crypto = await import("expo-crypto");
            return crypto.digestStringAsync(crypto.CryptoDigestAlgorithm.SHA256, value);
          },
          readDeviceProof: async () => {
            const store = await import("expo-secure-store");
            return store.getItemAsync(CONTROLLED_DEVICE_PROOF_KEY);
          },
          readLease: async () => {
            const store = await import("expo-secure-store");
            return store.getItemAsync(CONTROLLED_DEVICE_LEASE_KEY);
          },
          writeLease: async value => {
            const store = await import("expo-secure-store");
            await store.setItemAsync(CONTROLLED_DEVICE_LEASE_KEY, value);
          },
        }) : null;
        if (active) { nativeBuild = app.nativeBuildVersion; identity = proof; reconcile(); }
      } catch {
        // Identity/setup failures cannot leave a usable permit or raw error log.
        if (active) { identity = null; reconcile(); }
      }
    })();
    void privacyReady.then(reconcile);
    return () => {
      active = false; clearInterval(expiry); unsubscribe(); foregroundSubscription.remove(); observer.dispose();
    };
  }, [owner, sessionId]);
  useEffect(() => {
    if (!APPSFLYER_RELEASE_VERIFIED || Platform.OS !== "android" || !nativeAnalyticsAvailable()) return;
    let active = true, online = false;
    const withdrawals = createPartnerWithdrawalSync({
      now: Date.now, token: () => getToken(),
      state: () => ({ owner: active ? latest.current : null, online,
        settled: privacyChoiceSettled(), snapshot: privacySnapshot() }),
      post: async (partner, body, token, signal) => {
        const api = await import("@workspace/api-client-react");
        if (signal.aborted) throw new Error("Optional request cancelled");
        const options = { signal, redirect: "error" as const,
          headers: { Authorization: `Bearer ${token}` } };
        return partner === "openai"
          ? api.confirmAppsFlyerMeasurement({ ...body, consentVersion: "appsflyer-openai-android-v1" }, options)
          : api.confirmRedditMeasurement({ ...body, consentVersion: "reddit-android-v1" }, options);
      },
    });
    const bindings = createPartnerServerBinding({
      now: Date.now, token: () => getToken(),
      state: () => ({ owner: active ? latest.current : null, online,
        settled: privacyChoiceSettled(), snapshot: privacySnapshot() }),
      post: async (partner, body, token, signal) => {
        const api = await import("@workspace/api-client-react");
        if (signal.aborted) throw new Error("Optional request cancelled");
        const options = { signal, redirect: "error" as const,
          headers: { Authorization: `Bearer ${token}` } };
        return partner === "openai"
          ? api.confirmAppsFlyerMeasurement({ ...body, consentVersion: "appsflyer-openai-android-v1" }, options)
          : api.confirmRedditMeasurement({ ...body, consentVersion: "appsflyer-reddit-android-v1" }, options);
      },
    });
    const authorize: Parameters<typeof createAppsFlyerPreparation>[0]["authorize"] = async context => {
      const app = await import("expo-application");
      const installedAt = (await app.getInstallationTimeAsync()).getTime();
      if (context.current() && !context.signal.aborted)
        bindings.reconcile({ uid: context.uid, installedAt, osVersion: String(Platform.Version) });
      // No SDK logEvent authorization: server S2S is the sole eventual event
      // transport, independently scoped by each current grant.
      return null;
    };
    const controller = createAppsFlyerPreparation({
      now: Date.now, readiness: () => appsFlyerReadiness,
      readJournal: async () => {
        const raw = await AsyncStorage.getItem(JOURNAL);
        if (!raw) return null;
        const j = JSON.parse(raw) as AppsFlyerJournal;
        // Corrupt or unknown previous state is an opt-out, not a clean install.
        return j && (j.started === true || j.blocked === true) ? j : { blocked: true };
      },
      writeJournal: journal => AsyncStorage.setItem(JOURNAL, JSON.stringify(journal)),
      loadSDK: loadAppsFlyerAndroid,
      authorize,
    });
    const reconcile = () => {
      const choices = partnerChoicesForOwner(
        privacyChoiceSettled() ? privacySnapshot() : null, owner, Date.now());
      const partner = choices.openai?.allowed ? "openai" : "reddit";
      const choice = choices[partner];
      // Independent denial-only routes still work after native quarantine.
      // Offline choices stay local; grants are NEVER sent through this helper.
      withdrawals.reconcile();
      bindings.reconcile();
      void controller.reconcile({
        owner, choice,
        online, androidInstalled: Platform.OS === "android" && nativeAnalyticsAvailable(),
        current: () => active && latest.current === owner && privacyChoiceSettled() &&
          partnerChoiceCurrent(privacySnapshot(), owner, partner, choice, Date.now()),
      });
    };
    const unsubscribe = subscribePrivacy(reconcile);
    const network = NetInfo.addEventListener(state => {
      online = state.isConnected === true && state.isInternetReachable === true; reconcile();
    });
    void privacyReady.then(() => { if (active) reconcile(); });
    const foreground = AppState.addEventListener("change", state => {
      if (state === "active") reconcile();
    });
    return () => { active = false; withdrawals.dispose(); bindings.dispose(); controller.revoke(); unsubscribe(); network(); foreground.remove(); };
  }, [owner, getToken]);
  return <>{children}</>;
}
