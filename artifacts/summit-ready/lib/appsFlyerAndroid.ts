import type { RpcEvent, RpcTransport } from "@appsflyer-sdk/js-core-plugin";
import type { PreparedAppsFlyerSDK } from "./appsFlyerPreparation";
import { APPSFLYER_RELEASE_VERIFIED } from "../utils/appsFlyerPolicy";

type NativeRPC = {
  executeRpc(request: string): Promise<string>;
  addListener(name: string): void;
  removeListeners(count: number): void;
};
type Environment = {
  androidInstalled: boolean;
  module(): NativeRPC | null;
  subscribe(module: NativeRPC, listener: (raw: unknown) => void): { remove(): void };
};
export type AndroidAdapterDependencies = {
  releaseVerified: boolean;
  environment(): Promise<Environment>;
  core(transport: RpcTransport): Promise<PreparedAppsFlyerSDK>;
};
const unavailable = () => new Error("Optional Android measurement unavailable");
const methods = new Set(["setPluginInfo", "init", "start", "stop", "logEvent",
  "registerConversionListener", "unregisterConversionListener",
  "registerSessionReadyListener", "unregisterSessionReadyListener",
  "setDisableAdvertisingIdentifiers", "setCollectAndroidID", "setDisableNetworkData",
  "setConsentData", "setSharingFilterForPartners", "getAppsFlyerUID"]);
const events = new Set(["onSessionReady", "onConversionDataSuccess", "onConversionDataFail"]);

/** JS-only adapter for the PINNED 7.0.4 native RPC contract, not a native module
 * installation. Uses non-enforcing lookup, never imports the vendor root (which
 * eagerly creates PurchaseConnector emitters). No native access until approved.
 */
export async function createAppsFlyerAndroidAdapter(current: () => boolean, d: AndroidAdapterDependencies):
  Promise<PreparedAppsFlyerSDK | null> {
  if (!d.releaseVerified || !current()) return null;
  let cleanup = () => {};
  try {
    const env = await d.environment();
    if (!current() || !env.androidInstalled) return null;
    const native = env.module();
    if (!current() || !native || typeof native.executeRpc !== "function" ||
        typeof native.addListener !== "function" || typeof native.removeListeners !== "function") return null;
    let disposed = false;
    const subscriptions = new Set<{ remove(): void }>();
    const dispose = () => {
      disposed = true;
      for (const sub of subscriptions) { try { sub.remove(); } catch { /* no raw native errors */ } }
      subscriptions.clear();
    };
    cleanup = dispose;
    const live = () => !disposed && current();
    const transport: RpcTransport = {
      platform: "android",
      async call<T>(method: string, params: Record<string, unknown> = {}): Promise<T> {
        // Revocation cleanup may use the already captured native object, never a
        // new lookup. Never resume stop(false), even before disposal.
        const cleanup = method === "stop" && params.shouldStop === true ||
          method === "unregisterConversionListener" || method === "unregisterSessionReadyListener";
        if (!methods.has(method) || (!cleanup && !live()) ||
            (method === "stop" && params.shouldStop !== true)) throw unavailable();
        try {
          const raw = await native.executeRpc(JSON.stringify({ method, params }));
          if (!cleanup && !live()) throw unavailable();
          if (typeof raw !== "string" || raw.length > 1024 * 1024) throw unavailable();
          const result = JSON.parse(raw);
          if (result?.success !== true) throw unavailable();
          return result.data as T;
        } catch { throw unavailable(); } // Never propagate nested native data.
      },
      subscribe(listener: (event: RpcEvent) => void) {
        if (!live()) throw unavailable();
        const sub = env.subscribe(native, raw => {
          if (!live()) return;
          try {
            if (typeof raw === "string" && raw.length > 65536) return;
            const event = typeof raw === "string" ? JSON.parse(raw) : raw;
            if (!event || typeof event !== "object" ||
                typeof event.event !== "string" || !events.has(event.event)) return;
            listener({ event: event.event, data: event.data });
          } catch { /* malformed native event is optional, never a preview crash */ }
        });
        subscriptions.add(sub);
        return { remove() { subscriptions.delete(sub); sub.remove(); } };
      },
    };
    const sdk = await d.core(transport);
    if (!live()) { dispose(); return null; }
    return Object.assign(sdk, { dispose });
  } catch { cleanup(); return null; }
}

/** Production binding stays hard-off. These imports do not run in disabled,
 * unconsented, web or iOS flows; Expo Go uses a safe non-enforcing lookup guard.
 * No RNAppsFlyer module is present until the SEPARATE install patch is applied.
 */
export function loadAppsFlyerAndroid(current: () => boolean) {
  return loadAndroidAdapter(current, APPSFLYER_RELEASE_VERIFIED);
}
/** Separate owner-trial adapter. Caller must first consume a reviewed server
 * authorization and the one-shot native journal. Never used by the public gate.
 */
export function loadControlledAppsFlyerAndroid(current: () => boolean, internal: boolean) {
  return loadAndroidAdapter(current, internal);
}
function loadAndroidAdapter(current: () => boolean, releaseVerified: boolean) {
  return createAppsFlyerAndroidAdapter(current, {
    releaseVerified,
    environment: async () => {
      const [rn, { nativeAnalyticsAvailable }] = await Promise.all([
        import("react-native"), import("./nativeAnalyticsAvailable"),
      ]);
      return {
        androidInstalled: rn.Platform.OS === "android" && nativeAnalyticsAvailable(),
        module: () => rn.TurboModuleRegistry.get<NativeRPC & import("react-native").TurboModule>("RNAppsFlyer"),
        subscribe: (module, listener) =>
          new rn.NativeEventEmitter(module).addListener("RNAppsFlyer_rpcEvent", listener),
      };
    },
    core: async transport => {
      const { AppsFlyerSDK } = await import("@appsflyer-sdk/js-core-plugin");
      return new AppsFlyerSDK(transport, { plugin: "expo", pluginVersion: "7.0.4" });
    },
  });
}
