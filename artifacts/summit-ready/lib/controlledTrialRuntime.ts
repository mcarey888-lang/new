import { Platform } from "react-native";
import * as Application from "expo-application";
import { nativeAnalyticsAvailable } from "./nativeAnalyticsAvailable";
import { controlledTestBuildEnabled } from "./controlledMeasurementRuntime";
import { createControlledTrialClient } from "./controlledTrialClient";
import { loadControlledAppsFlyerAndroid } from "./appsFlyerAndroid";

const NATIVE_CONSUMED = "summitready_owner_test_native_consumed_v2";
const ORIGINAL_QUARANTINE = "summitready_appsflyer_quarantine_v1";
let client: ReturnType<typeof createControlledTrialClient> | null = null;
let auth = { owner: null as string | null, session: null as string | null,
  token: async (): Promise<string | null> => null };
let authEpoch = 0;
let privacyRevision = () => 0;
export const controlledTrialEnabled = () =>
  controlledTestBuildEnabled(Platform.OS, nativeAnalyticsAvailable());
export function setControlledTrialAuth(owner: string | null, session: string | null,
  token: () => Promise<string | null>, revision: () => number = () => 0) {
  if (owner !== auth.owner || session !== auth.session) authEpoch++;
  auth = { owner, session, token };
  privacyRevision = revision;
  client?.ownerChanged(owner, session);
}
/** Called only by explicit internal controls. Proof never leaves process except
 * HTTPS requests to our authenticated trial service, never provider payloads.
 */
export function getControlledTrial() {
  if (!controlledTrialEnabled() || !Application.nativeBuildVersion) return null;
  if (client) return client;
  client = createControlledTrialClient({
    enabled: controlledTrialEnabled, now: Date.now, monotonic: () => performance.now(),
    privacyRevision: () => privacyRevision(),
    build: Application.nativeBuildVersion, os: String(Platform.Version),
    proof: async () => {
      const crypto = await import("expo-crypto");
      return Array.from(await crypto.getRandomBytesAsync(32), n => n.toString(16).padStart(2, "0")).join("");
    },
    commitment: async proof => {
      const crypto = await import("expo-crypto");
      return crypto.digestStringAsync(crypto.CryptoDigestAlgorithm.SHA256,
        `summitready:controlled-device-v2:${proof}`);
    },
    post: async (body, signal) => {
      const ticket = authEpoch;
      const token = await auth.token();
      if (ticket !== authEpoch || signal.aborted) throw new Error("Account changed");
      const api = await import("@workspace/api-client-react");
      if (ticket !== authEpoch || signal.aborted) throw new Error("Account changed");
      return api.operateControlledTrial(body, { signal, redirect: "error",
        headers: token ? { Authorization: `Bearer ${token}` } : {} });
    },
    consumeNative: async () => {
      const store = await import("expo-secure-store");
      const asyncStore = (await import("@react-native-async-storage/async-storage")).default;
      if (await store.getItemAsync(NATIVE_CONSUMED) !== null ||
          await asyncStore.getItem(ORIGINAL_QUARANTINE) !== null) throw new Error("Old queue");
      await store.setItemAsync(NATIVE_CONSUMED, "consumed");
      if (await store.getItemAsync(NATIVE_CONSUMED) !== "consumed") throw new Error("Storage failed");
      // The existing public controller must also see this installation as
      // quarantined if a future reviewed release ever enables that controller.
      await asyncStore.setItem(ORIGINAL_QUARANTINE, JSON.stringify({ blocked: true }));
      if (await asyncStore.getItem(ORIGINAL_QUARANTINE) !== JSON.stringify({ blocked: true }))
        throw new Error("Storage failed");
    },
    load: current => loadControlledAppsFlyerAndroid(current, controlledTrialEnabled()),
  });
  client.ownerChanged(auth.owner, auth.session);
  return client;
}
export const existingControlledTrial = () => client;
