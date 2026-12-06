import type { Partner, Trial } from "./controlledMeasurementTrial";
import { partnerBlockList } from "./appsFlyerS2S";

/** Actual selected AppsFlyer HTTP DTO, exercised against an injected transport.
 * It is NOT direct OpenAI/Reddit CAPI and it does NOT imply partner receipt.
 */
export function createControlledTrialTransport(d: {
  now(): number;
  config(): { reviewed: boolean; integrations: string[]; inventoryExpiresAt: number; allowanceExpiresAt: number;
    allowedBuild?: string; allowedPartners?: Partner[] };
  key(): string | undefined;
  post(url: string, init: RequestInit): Promise<{ status: number }>;
}) {
  return async (t: Trial, e: Trial["events"][number], partner: Partner, signal: AbortSignal) => {
    const c = d.config();
    if (c.allowedBuild && t.build !== c.allowedBuild ||
        c.allowedPartners && !c.allowedPartners.includes(partner))
      throw new Error("Trial scope unavailable");
    if (c.allowedBuild && (t.revoked || d.now() < t.issuedAt || d.now() >= t.expiresAt ||
        !t.choices?.[partner] || !t.partners.includes(partner) ||
        !e.partners.includes(partner) || e.at < t.choices.at ||
        !["registration", "sandbox_purchase"].includes(e.name)))
      throw new Error("Trial permission unavailable");
    const blocked = partnerBlockList(partner, { ...c, enabled: c.reviewed,
      app: "uk.summitready.app" }, d.now());
    if (!c.reviewed || !blocked || !t.uid || !t.os || signal.aborted)
      throw new Error("Trial route unavailable");
    const key = d.key();
    if (!key) throw new Error("Trial credential unavailable");
    const result = await d.post("https://api3.appsflyer.com/inappevent/uk.summitready.app", {
      method: "POST", redirect: "error", signal,
      headers: { authentication: key, "Content-Type": "application/json" },
      body: JSON.stringify({
        appsflyer_id: t.uid, bundleIdentifier: "uk.summitready.app", os: t.os, aie: false,
        sharing_filter: blocked, eventName: `sr_test_${partner}_${e.name}`,
        eventTime: new Date(e.at).toISOString().replace("T", " ").replace("Z", ""),
        eventValue: { af_customer_event_id: `${e.id}:${partner}`, sr_test: true, sr_test_run: t.id },
      }),
    });
    if (result.status !== 200) throw new Error("Trial handoff failed");
  };
}
