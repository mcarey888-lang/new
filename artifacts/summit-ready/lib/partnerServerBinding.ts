import { partnerChoicesForOwner, partnerChoiceCurrent, type MeasurementPartner,
  type PartnerChoice } from "../utils/partnerMeasurementChoices";

type State = { owner: string | null; online: boolean; settled: boolean;
  snapshot: Parameters<typeof partnerChoicesForOwner>[0] };
type Body = { allowed: true; generation: string; choiceAt: number;
  consentVersion: PartnerChoice["version"]; uid?: string; installedAt?: number; osVersion?: string };
/** Grants only, independent per purpose. The denial-only companion runs FIRST.
 * Relauch sends exact existing choice, not a UID/native queue. Server may use
 * its already owner-bound ID; unbound installs stay unattributed. No UID is
 * persisted here. This helper never logs an SDK/provider event or retries a
 * completed/uncertain delivery: it only refreshes authenticated consent. */
export function createPartnerServerBinding(d: {
  now(): number; state(): State; token(): Promise<string | null>;
  post(partner: MeasurementPartner, body: Body, token: string, signal: AbortSignal):
    Promise<{ status: string }>;
}) {
  let disposed = false;
  let followup: ReturnType<typeof setTimeout> | undefined;
  const pending = new Map<MeasurementPartner, { key: string; abort: AbortController }>();
  const acknowledged = new Set<string>();
  function reconcile(binding?: { uid: string; installedAt: number; osVersion: string }) {
    const s = d.state(), choices = partnerChoicesForOwner(s.snapshot, s.owner, d.now());
    for (const partner of ["openai", "reddit"] as const) {
      const c = choices[partner];
      const live = () => {
        const latest = d.state();
        return !disposed && latest.online && latest.settled && latest.owner === s.owner &&
          partnerChoiceCurrent(latest.snapshot, s.owner, partner, c, d.now());
      };
      const key = c ? JSON.stringify([partner, c.owner, c.generation, c.choiceAt, binding?.uid ?? "resume"]) : "";
      const previous = pending.get(partner);
      if (previous && (previous.key !== key || !live() || !c?.allowed)) {
        previous.abort.abort(); pending.delete(partner);
      }
      if (!c?.allowed || !live() || acknowledged.has(key) || pending.has(partner)) continue;
      if (binding && (!/^\d{13}-\d{7,19}$/.test(binding.uid) ||
          !/^\d{1,2}(?:\.\d{1,2}){0,2}$/.test(binding.osVersion) ||
          !Number.isSafeInteger(binding.installedAt) || binding.installedAt <= 0 ||
          binding.installedAt > d.now())) continue;
      const abort = new AbortController(), request = { key, abort };
      pending.set(partner, request);
      void (async () => {
        try {
          const token = await d.token();
          if (!token || !live() || abort.signal.aborted) return;
          const result = await d.post(partner, { allowed: true, generation: c.generation,
            choiceAt: c.choiceAt, consentVersion: c.version, ...binding }, token, abort.signal);
          if (result.status === "accepted" && live() && !abort.signal.aborted) {
            acknowledged.add(key);
            // A single bounded app-server refresh lets the initial install
            // settle before server registration dispatch. Never restart SDK,
            // persist events, or poll. A closed app relies on later server
            // receipts / authenticated relaunch; stale facts are not re-dated.
            if (binding && !followup) followup = setTimeout(() => {
              if (disposed) return;
              acknowledged.clear(); reconcile();
            }, 65_000);
          }
        } catch { /* Optional request never blocks account, purchase or hike. */ }
        finally { if (pending.get(partner) === request) pending.delete(partner); }
      })();
    }
  }
  return { reconcile, dispose() {
    disposed = true;
    if (followup) clearTimeout(followup);
    for (const p of pending.values()) p.abort.abort();
    pending.clear(); acknowledged.clear();
  } };
}
