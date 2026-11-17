import { appsFlyerS2SPayload, type AppsFlyerBoundary } from "./appsFlyerPreparation";

export const APPSFLYER_S2S_RELEASE_VERIFIED = false;
export type S2SPartner = "openai" | "reddit";
type Configuration = {
  enabled: boolean; app: string;
  /** Full active integration inventory, approved out of band. Empty, expired,
   * duplicate or unknown inventories fail closed: filter is a DENY list. */
  integrations: readonly string[]; inventoryExpiresAt: number;
  allowanceExpiresAt: number; key?: string;
};
const TARGET = { openai: "openai_int", reddit: "reddit_int" } as const;
export function partnerBlockList(partner: S2SPartner, c: Omit<Configuration, "key">, now: number) {
  if (!c.enabled || c.app !== "uk.summitready.app" ||
      !Number.isSafeInteger(now) || now <= 0 ||
      !Number.isSafeInteger(c.inventoryExpiresAt) || c.inventoryExpiresAt <= now ||
      !Number.isSafeInteger(c.allowanceExpiresAt) || c.allowanceExpiresAt <= now ||
      !Array.isArray(c.integrations) || !c.integrations.includes(TARGET[partner]) ||
      !c.integrations.every(id => /^[A-Za-z0-9_ -]{1,100}$/.test(id) && id !== "all") ||
      new Set(c.integrations).size !== c.integrations.length) return null;
  // Block every other active integration, regardless of the other permission.
  // Adding an integration invalidates the reviewed inventory at activation.
  return c.integrations.filter(id => id !== TARGET[partner]);
}
/** Pure injectable HTTP adapter. Not called/constructed with real keys during
 * preparation. No customer identity, IP, advertising ID or source hint in DTO.
 * Provider 200 is receipt acknowledgement, NOT verified attribution/delivery. */
export function createAppsFlyerS2SSender(partner: S2SPartner, d: {
  now(): number; config(): Configuration;
  post(url: string, init: RequestInit): Promise<{ status: number }>;
}): AppsFlyerBoundary["send"] {
  return async (uid, event, signal) => {
    const c = d.config(), blocked = partnerBlockList(partner, c, d.now());
    if (!blocked || !c.key || signal.aborted) throw new Error("Optional delivery unavailable");
    if (!event.osVersion) throw new Error("Optional delivery unavailable");
    const payload = { ...appsFlyerS2SPayload(uid, event, event.osVersion), sharing_filter: blocked,
      // Separate reporting categories prevent aggregating two independently
      // permitted partner reports as two global newly paying subscribers.
      eventName: partner === "reddit" ? event.name.replace("sr_", "sr_reddit_") : event.name };
    const response = await d.post("https://api3.appsflyer.com/inappevent/uk.summitready.app", {
      method: "POST", redirect: "error", signal,
      headers: { "content-type": "application/json", authentication: c.key },
      body: JSON.stringify(payload),
    });
    if (response.status !== 200) throw new Error("Optional delivery unavailable");
  };
}

/** Independent source lock. Neither client flags nor cloud environment values
 * can activate this sender. Inventory/native/cost/privacy review still needed.
 * Existing key is not accessed until a separately approved activation. */
export function disabledAppsFlyerS2SSender(partner: S2SPartner): AppsFlyerBoundary["send"] {
  return createAppsFlyerS2SSender(partner, {
    now: Date.now,
    config: () => {
      if (!APPSFLYER_S2S_RELEASE_VERIFIED) return {
        enabled: false, app: "", integrations: [], inventoryExpiresAt: 0, allowanceExpiresAt: 0,
      };
      // Deliberately still unconfigured. Do not infer a complete inventory,
      // allowance protection or OS version from a cloud enable flag.
      return { enabled: false, app: "", integrations: [],
        inventoryExpiresAt: 0, allowanceExpiresAt: 0 };
    },
    post: (url, init) => fetch(url, init),
  });
}
