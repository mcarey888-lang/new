import type { AppsFlyerSDK } from "@appsflyer-sdk/js-core-plugin";
import { appsFlyerMayStart, openaiFirstInstallHint, type AppsFlyerPurposeChoice,
  type AppsFlyerReadiness } from "../utils/appsFlyerPolicy";
import { deliverAppsFlyerAuthorization, type AppsFlyerDeliveryContext } from "./appsFlyerDelivery";
import type { AppsFlyerAuthorization } from "@workspace/api-client-react";

// Native adapter intentionally NOT linked. This type is the actual 7.1.0 core
// shipped by RN 7.0.4, not the incompatible 6.x initSdk/callback contract.
export type PreparedAppsFlyerSDK = Pick<AppsFlyerSDK, "init" | "start" | "stop" |
  "registerConversionListener" | "unregisterConversionListener" |
  "registerSessionReadyListener" | "unregisterSessionReadyListener" |
  "setDisableAdvertisingIdentifiers" | "setCollectAndroidID" | "setDisableNetworkData" |
  "setConsentData" | "setSharingFilterForPartners" | "getAppsFlyerUID" | "logEvent"> & { dispose?(): void };
export type AppsFlyerJournal = { started?: true; blocked?: true; owner?: string };
type Context = { owner: string | null; choice?: AppsFlyerPurposeChoice; online: boolean;
  androidInstalled: boolean; current(): boolean };
type Dependencies = {
  now(): number; readiness(): AppsFlyerReadiness;
  readJournal(): Promise<AppsFlyerJournal | null>;
  writeJournal(journal: AppsFlyerJournal): Promise<void>;
  loadSDK(current: () => boolean): Promise<PreparedAppsFlyerSDK | null>;
  // Legacy independently verified S2S preparation only. The SDK-delivery path
  // does not require or pretend to obtain this proof from a client callback.
  bindHint?(uid: string, generation: string, signal: AbortSignal): Promise<void>;
  authorize?(c: AppsFlyerDeliveryContext): Promise<AppsFlyerAuthorization | null>;
};

/** Consent controller mounted behind a hard false release lock. SDK delivery
 * uses the authenticated server handoff, but the native package is not linked.
 *
 * Conservative one-shot policy: withdrawal/logout/offline/deletion/failure or a
 * process restart after native startup permanently quarantines this installation.
 * NEVER stop(false), replay events or reuse an old native queue on regrant.
 * This is not a claimed native queue purge; readiness stays false until reviewed.
 */
export function createAppsFlyerPreparation(d: Dependencies) {
  let epoch = 0, sdk: PreparedAppsFlyerSDK | undefined;
  let touched = false, blocked = false, activeKey = "";
  let abort: AbortController | undefined;
  let refresh: (() => Promise<void>) | undefined;
  let journalWrites = Promise.resolve();
  function quarantine() {
    epoch++; blocked = true; abort?.abort(); activeKey = ""; refresh = undefined;
    journalWrites = journalWrites.catch(() => {}).then(() => d.writeJournal({ blocked: true }));
    // Stop immediately, not after storage or an unresolved init callback.
    if (sdk) {
      void sdk.stop({ shouldStop: true }).catch(() => {});
      void sdk.unregisterConversionListener().catch(() => {});
      void sdk.unregisterSessionReadyListener().catch(() => {});
      sdk.dispose?.();
    }
    // Never expose raw SDK failures or make core auth/purchases await this.
    void journalWrites.catch(() => {});
  }
  return {
    revoke: quarantine,
    async reconcile(c: Context): Promise<"blocked" | "prepared" | "unavailable"> {
      const r = { ...d.readiness() };
      if (!c.androidInstalled || !c.online || !c.current() ||
          !appsFlyerMayStart(r, c.choice, c.owner, d.now())) {
        if (touched) quarantine();
        else { epoch++; abort?.abort(); activeKey = ""; }
        return "blocked";
      }
      const key = `${c.owner}:${c.choice!.generation}:${c.choice!.choiceAt}`;
      if (blocked) return "blocked";
      if (key === activeKey) { await refresh?.(); return "prepared"; }
      if (touched) { quarantine(); return "blocked"; }
      const ticket = ++epoch;
      activeKey = key;
      const controller = new AbortController(); abort = controller;
      const live = () => !blocked && epoch === ticket && !controller.signal.aborted &&
        c.current() && appsFlyerMayStart(d.readiness(), c.choice, c.owner, d.now());
      try {
        const journal = await d.readJournal();
        if (!live()) return "blocked";
        // An ambiguous previous startup must not restart a cached native queue.
        if (journal?.started || journal?.blocked || (journal?.owner && journal.owner !== c.owner)) {
          quarantine(); return "blocked";
        }
        touched = true;
        await (journalWrites = journalWrites.then(() => d.writeJournal({ started: true, owner: c.owner! })));
        if (!live()) return "blocked";
        const loaded = await d.loadSDK(live);
        if (!loaded) { quarantine(); return "unavailable"; }
        sdk = loaded;
        if (!live()) { quarantine(); return "blocked"; }
        // No advertising ID, Android ID, network operator data, customer ID,
        // contact/health/location values, additional attributes or PurchaseConnector.
        const settings = [
          () => loaded.setDisableAdvertisingIdentifiers({ disable: true }),
          () => loaded.setCollectAndroidID({ isCollect: false }),
          () => loaded.setDisableNetworkData({ isDisable: true }),
          () => loaded.setConsentData({ isUserSubjectToGDPR: true,
            hasConsentForDataUsage: true, hasConsentForAdsPersonalization: false,
            hasConsentForAdStorage: false }),
          // Block all partner sharing while native attribution is being verified.
          // Only a separately reviewed partner-only setup may change this.
          () => loaded.setSharingFilterForPartners({ partners: ["all"] }),
        ];
        for (const setting of settings) { if (!live()) { quarantine(); return "blocked"; } await setting(); }
        if (!live()) { quarantine(); return "blocked"; }
        let initialized = false, ready = false, started = false, bindingStarted = false;
        let delivering = false;
        refresh = async () => {
          if (!live() || !started || delivering || !d.authorize) return;
          delivering = true;
          try {
            const uid = await loaded.getAppsFlyerUID();
            if (!live() || typeof uid !== "string" || !/^\d{13}-\d{7,19}$/.test(uid)) return;
            const context = { owner: c.owner!, choice: c.choice!, uid,
              signal: controller.signal, current: live };
            const result = await d.authorize(context);
            if (live()) await deliverAppsFlyerAuthorization(context, result, loaded, d.now);
          } catch { /* Optional handoff; no token, receipt, UID or raw SDK logs. */ }
          finally { delivering = false; }
        };
        const start = async () => {
          if (!live() || !initialized || !ready || started) return;
          started = true;
          try { await loaded.start(); if (!live()) quarantine(); else await refresh?.(); } catch { quarantine(); }
        };
        const init = loaded.init({ devKey: r.devKey! });
        // Register synchronously after init(), never inside its .then().
        const conversion = loaded.registerConversionListener({
          onConversionDataSuccess: async conversion => {
            if (d.authorize) return; // SDK delivery needs no client media-source claim.
            if (!live() || !started || bindingStarted || !conversion.data || typeof conversion.data !== "object" ||
                !openaiFirstInstallHint(conversion.data as Record<string, unknown>)) return;
            bindingStarted = true;
            try {
              const uid = await loaded.getAppsFlyerUID();
              if (live() && typeof uid === "string" && /^\d{13}-\d{7,19}$/.test(uid))
                await d.bindHint?.(uid, c.choice!.generation, controller.signal);
            } catch { /* Non-essential; never expose native/raw data. */ }
          },
          onConversionDataFail: () => { if (live()) quarantine(); },
        });
        const session = loaded.registerSessionReadyListener(() => { ready = true; void start(); });
        await Promise.all([init, conversion, session]);
        if (!live()) { quarantine(); return "blocked"; }
        initialized = true; await start();
        return live() ? "prepared" : "blocked";
      } catch { quarantine(); return "unavailable"; }
    },
  };
}
