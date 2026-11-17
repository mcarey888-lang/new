import { partnerChoiceCurrent, partnerChoicesForOwner,
  type MeasurementPartner } from "../utils/partnerMeasurementChoices";

type Snapshot = Parameters<typeof partnerChoicesForOwner>[0];
type Withdrawal = {
  allowed: false; generation: string; choiceAt: number;
  consentVersion: "appsflyer-openai-android-v1" | "reddit-android-v1";
};
type Dependencies = {
  now(): number;
  state(): { owner: string | null; snapshot: Snapshot; online: boolean; settled: boolean };
  token(): Promise<string | null>;
  post(partner: MeasurementPartner, input: Withdrawal, token: string,
    signal: AbortSignal): Promise<{ status: string }>;
};

/** Revocation ONLY, no SDK, device ID, collection, grant, event or retry timer.
 * Reddit's existing endpoint has a legacy consent version. An explicit denial
 * of the new Reddit purpose may REVOKE that legacy state, never grant it.
 * Missing/failed responses are retried only on a later explicit reconcile.
 * Nothing here can enable either source-locked server route. */
export function createPartnerWithdrawalSync(d: Dependencies) {
  let disposed = false;
  const flights = new Map<MeasurementPartner, { key: string; abort: AbortController }>();
  const acknowledged = new Map<MeasurementPartner, string>();
  return {
    reconcile() {
      if (disposed) return;
      const state = d.state();
      const choices = partnerChoicesForOwner(state.snapshot, state.owner, d.now());
      for (const partner of ["openai", "reddit"] as const) {
        const choice = choices[partner];
        const eligible = state.online && state.settled && choice?.allowed === false;
        const key = eligible ? JSON.stringify(choice) : "";
        const previous = flights.get(partner);
        if (previous && previous.key !== key) {
          previous.abort.abort(); flights.delete(partner);
        }
        if (!eligible || !choice || previous?.key === key || acknowledged.get(partner) === key) continue;
        const abort = new AbortController();
        flights.set(partner, { key, abort });
        const live = () => {
          const current = d.state();
          return !disposed && !abort.signal.aborted && current.online && current.settled &&
            partnerChoiceCurrent(current.snapshot, current.owner, partner, choice, d.now());
        };
        void (async () => {
          try {
            if (!live()) return;
            const token = await d.token();
            if (!live() || !token) return;
            const response = await d.post(partner, {
              allowed: false, generation: choice.generation, choiceAt: choice.choiceAt,
              consentVersion: partner === "openai" ? "appsflyer-openai-android-v1" : "reddit-android-v1",
            }, token, abort.signal);
            if (live() && response.status === "withdrawn") acknowledged.set(partner, key);
          } catch { /* Optional privacy sync never rejects login/recording/purchases. */ }
          finally { if (flights.get(partner)?.abort === abort) flights.delete(partner); }
        })();
      }
    },
    dispose() {
      disposed = true;
      for (const flight of flights.values()) flight.abort.abort();
      flights.clear(); acknowledged.clear();
    },
  };
}
