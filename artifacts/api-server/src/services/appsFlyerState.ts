export type AppsFlyerEvent = {
  id: string; name: "sr_registration" | "sr_first_paid"; at: number;
  status: "pending" | "attempted" | "cancelled";
  revenue?: string; currency?: string; product?: string;
  /** Android version copied from the owner-bound install, never guessed. */
  osVersion?: string;
};
export type AppsFlyerState = {
  allowed: boolean; generation: string; choiceAt: number; grantedAt: number;
  retired?: boolean; suppressed?: boolean; uid?: string; installedAt?: number;
  /** Server-derived account age eligibility, not verified advertising source. */
  acquisitionEligible?: boolean;
  s2sConsentVersion?: string;
  osVersion?: string;
  events: AppsFlyerEvent[];
};
export const emptyAppsFlyer = (): AppsFlyerState =>
  ({ allowed: false, generation: "", choiceAt: 0, grantedAt: 0, events: [] });
/** Retain ordering and milestone tombstones, not device IDs or event values. */
export function retireAppsFlyer(envelope: { appsFlyer?: AppsFlyerState }) {
  const s = envelope.appsFlyer;
  if (!s) return;
  s.allowed = false; s.retired = true; s.suppressed = true;
  delete s.uid; delete s.installedAt; delete s.osVersion;
  s.events = s.events.map(e => ({ id: e.id, name: e.name, at: e.at,
    status: e.status === "pending" ? "cancelled" : e.status }));
}
