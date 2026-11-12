import React, { useEffect, useRef } from "react";
import { useAuth } from "@clerk/expo";
import { Platform } from "react-native";
import NetInfo from "@react-native-community/netinfo";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { APPSFLYER_RELEASE_VERIFIED, appsFlyerReadiness } from "@/utils/appsFlyerPolicy";
import { createAppsFlyerPreparation, type AppsFlyerJournal } from "@/lib/appsFlyerPreparation";
import { nativeAnalyticsAvailable } from "@/lib/nativeAnalyticsAvailable";
import { privacyReady, privacySnapshot, privacyChoiceSettled, subscribePrivacy } from "@/lib/privacy";

const JOURNAL = "summitready_appsflyer_quarantine_v1";
/** Preparation only. The source lock returns before journal, native SDK, or
 * network observers. No default native transport or server binding is supplied.
 * Neither missing implementation can silently fall back to a live provider.
 */
export function AppsFlyerPreparationGate({ children }: { children: React.ReactNode }) {
  const { userId, isLoaded } = useAuth();
  const owner = isLoaded ? userId ?? null : null;
  const latest = useRef(owner); latest.current = owner;
  useEffect(() => {
    if (!APPSFLYER_RELEASE_VERIFIED) return;
    let active = true, online = false;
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
      loadSDK: async () => { throw new Error("Native AppsFlyer driver is not linked or verified"); },
      bindHint: async () => { throw new Error("Server AppsFlyer attribution verification is not configured"); },
    });
    const reconcile = () => {
      void controller.reconcile({
        owner, choice: privacyChoiceSettled() ? privacySnapshot()?.appsFlyer : undefined,
        online, androidInstalled: Platform.OS === "android" && nativeAnalyticsAvailable(),
        current: () => active && latest.current === owner,
      });
    };
    const unsubscribe = subscribePrivacy(reconcile);
    const network = NetInfo.addEventListener(state => {
      online = state.isConnected === true && state.isInternetReachable === true; reconcile();
    });
    void privacyReady.then(() => { if (active) reconcile(); });
    return () => { active = false; controller.revoke(); unsubscribe(); network(); };
  }, [owner]);
  return <>{children}</>;
}
