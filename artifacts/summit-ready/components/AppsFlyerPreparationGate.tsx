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
import { partnerChoicesForOwner } from "../utils/partnerMeasurementChoices";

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
      // Withdrawal must reach the authenticated server even when the SDK is
      // quarantined. Offline choices remain in the existing privacy store.
      if (online && choice?.owner === owner && choice.allowed === false) {
        const request = new AbortController();
        void authorize?.({ owner: owner!, choice, uid: "", signal: request.signal,
          current: () => active && latest.current === owner && privacySnapshot()?.appsFlyer === choice });
      }
      void controller.reconcile({
        owner, choice,
        online, androidInstalled: Platform.OS === "android" && nativeAnalyticsAvailable(),
        current: () => active && latest.current === owner && privacyChoiceSettled() &&
          privacySnapshot()?.appsFlyer === choice,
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
    return () => { active = false; controller.revoke(); unsubscribe(); network(); foreground.remove(); };
  }, [owner, getToken]);
  return <>{children}</>;
}
