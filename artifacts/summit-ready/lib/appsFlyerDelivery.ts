import type { AppsFlyerPurposeChoice } from "../utils/appsFlyerPolicy";
import type { AppsFlyerSDK } from "@appsflyer-sdk/js-core-plugin";
import type { AppsFlyerAuthorization } from "@workspace/api-client-react";

export type AppsFlyerDeliveryContext = {
  owner: string; choice: AppsFlyerPurposeChoice; uid: string;
  signal: AbortSignal; current(): boolean;
};
/** Real generated-client HTTP handoff. It has no native import, SDK key,
 * attribution lookup, local event queue, background retry or paid API. */
export async function requestAppsFlyerAuthorization(
  c: AppsFlyerDeliveryContext,
  d: { now(): number; installedAt(): Promise<number>; token(): Promise<string | null>;
    post(input: { allowed: boolean; generation: string; choiceAt: number;
      consentVersion: AppsFlyerPurposeChoice["version"]; uid?: string; installedAt?: number },
      token: string, signal: AbortSignal): Promise<AppsFlyerAuthorization> },
): Promise<AppsFlyerAuthorization | null> {
  const live = () => c.current() && !c.signal.aborted && c.owner === c.choice.owner;
  try {
    if (!live() || c.choice.choiceAt > d.now()) return null;
    const installedAt = c.choice.allowed ? await d.installedAt() : undefined;
    if (!live() || (c.choice.allowed && (!Number.isSafeInteger(installedAt) ||
        installedAt! <= 0 || installedAt! > d.now()))) return null;
    const token = await d.token();
    if (!live() || !token) return null;
    return await d.post({ allowed: c.choice.allowed, generation: c.choice.generation,
      choiceAt: c.choice.choiceAt, consentVersion: c.choice.version,
      ...(c.choice.allowed ? { uid: c.uid, installedAt } : {}) }, token, c.signal);
  } catch { return null; } // Never reject an essential login/purchase/recording.
}

/** Native SDK queue acceptance is NOT provider delivery. Server reservations
 * are at-most-once attempts: never persist/retry a lost or ambiguous response.
 * GCD source hints never turn into a server "verified acquisition". */
export async function deliverAppsFlyerAuthorization(c: AppsFlyerDeliveryContext,
  result: AppsFlyerAuthorization | null, sdk: Pick<AppsFlyerSDK, "logEvent">, now: () => number) {
  const live = () => c.current() && !c.signal.aborted && c.choice.allowed &&
    c.choice.owner === c.owner;
  if (!live() || result?.status !== "accepted" || result.generation !== c.choice.generation ||
      result.attribution !== "mmp-decides" || !Number.isSafeInteger(result.issuedAt) ||
      result.issuedAt > now() || now() - result.issuedAt > 60_000 ||
      !Array.isArray(result.events) || result.events.length > 2) return;
  const seen = new Set<string>();
  for (const e of result.events) {
    if (!live()) return;
    if (!e || !/^[a-f0-9]{64}$/.test(e.id) || seen.has(e.id) ||
        !["sr_registration", "sr_first_paid"].includes(e.name) ||
        !Number.isSafeInteger(e.occurredAt) || e.occurredAt > now() ||
        e.occurredAt < now() - 7 * 86400_000) return;
    seen.add(e.id);
    const values: Record<string, string> = {
      af_customer_event_id: e.id, sr_occurred_at: new Date(e.occurredAt).toISOString(),
    };
    if (e.name === "sr_first_paid") {
      if (typeof e.revenue !== "string" || !/^\d+(?:\.\d{1,3})?$/.test(e.revenue) ||
          !(Number(e.revenue) > 0) || !/^[A-Z]{3}$/.test(e.currency ?? "") ||
          typeof e.product !== "string" || !/^summit_ready_(?:expeditions|premium)_(?:annual:annual|monthly:monthly)-base$/.test(e.product)) return;
      values.af_revenue = e.revenue; values.af_currency = e.currency!; values.af_content_id = e.product;
    }
    if (!live()) return;
    try { await sdk.logEvent({ eventName: e.name, eventValues: values }); }
    catch { return; } // No automatic retry; do not allow a failed registration to cascade.
  }
}
