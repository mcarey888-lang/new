import React, { useEffect, useRef } from "react";
import { useAuth } from "@clerk/expo";
import { AppState, Platform } from "react-native";
import NetInfo from "@react-native-community/netinfo";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { APPSFLYER_RELEASE_VERIFIED, appsFlyerReadiness } from "@/utils/appsFlyerPolicy";
import { createAppsFlyerPreparation, type AppsFlyerJournal } from "@/lib/appsFlyerPreparation";
import { nativeAnalyticsAvailable } from "@/lib/nativeAnalyticsAvailable";
import { privacyReady, privacySnapshot, privacyChoiceSettled, subscribePrivacy } from "@/lib/privacy";
import { requestAppsFlyerAuthorization } from "@/lib/appsFlyerDelivery";
import { loadAppsFlyerAndroid } from "@/lib/appsFlyerAndroid";
import { partnerChoicesForOwner, partnerChoiceCurrent } from "../utils/partnerMeasurementChoices";
import { createPartnerWithdrawalSync } from "../lib/partnerMeasurementWithdrawal";

const JOURNAL = "summitready_appsflyer_quarantine_v1";
/** The source lock returns before journal/native/network observers. The
 * authenticated SDK handoff exists; native linking is still unavailable.
 * There is no fallback to direct OpenAI or a premium attribution API.
 */
export function AppsFlyerPreparationGate({ children }: { children: React.ReactNode }) {
  const { userId, isLoaded, getToken } = useAuth();
  const owner = isLoaded ? userId ?? null : null;
  const latest = useRef(owner); latest.current = owner;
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
    const authorize: Parameters<typeof createAppsFlyerPreparation>[0]["authorize"] = async context => {
      const [api, app] = await Promise.all([import("@workspace/api-client-react"), import("expo-application")]);
      return requestAppsFlyerAuthorization(context, {
        now: Date.now, installedAt: async () => (await app.getInstallationTimeAsync()).getTime(),
        token: () => getToken(),
        post: (body, token, signal) => api.confirmAppsFlyerMeasurement(body, {
          signal, redirect: "error", headers: { Authorization: `Bearer ${token}` },
        }),
      });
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
      // This handoff is ChatGPT-purpose only. A Reddit grant must never enter
      // the OpenAI endpoint; Reddit delivery remains unimplemented/source-off.
      const choice = privacyChoiceSettled()
        ? partnerChoicesForOwner(privacySnapshot(), owner, Date.now()).openai : undefined;
      // Independent denial-only routes still work after native quarantine.
      // Offline choices stay local; grants are NEVER sent through this helper.
      withdrawals.reconcile();
      void controller.reconcile({
        owner, choice,
        online, androidInstalled: Platform.OS === "android" && nativeAnalyticsAvailable(),
        current: () => active && latest.current === owner && privacyChoiceSettled() &&
          partnerChoiceCurrent(privacySnapshot(), owner, "openai", choice, Date.now()),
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
    return () => { active = false; withdrawals.dispose(); controller.revoke(); unsubscribe(); network(); foreground.remove(); };
  }, [owner, getToken]);
  return <>{children}</>;
}
