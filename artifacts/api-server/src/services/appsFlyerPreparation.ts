import { createHash } from "node:crypto";
import type { Pool } from "pg";
import type { Receipt, MeasurementState } from "./openaiMeasurement";
import { postgresMeasurementStore } from "./openaiMeasurementStore";
import { emptyAppsFlyer, retireAppsFlyer, type AppsFlyerState, type AppsFlyerEvent } from "./appsFlyerState";

export const APPSFLYER_RELEASE_VERIFIED = false;
export const AF_CONSENT_VERSION = "appsflyer-openai-android-v1";
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const validAt = (at: number, now: number) => Number.isSafeInteger(at) && at > 0 && at <= now;
const fresh = (at: number, now: number) => validAt(at, now) && at >= now - 7 * 86400_000;
export type VerifiedAppsFlyerInstall = {
  owner: string; uid: string; app: string; mediaSource: string; installedAt: number;
  firstInstall: boolean; reengagement: boolean;
};
export type AppsFlyerBoundary = {
  enabled(): boolean; now(): number; revenueCatApp: string; products: ReadonlySet<string>;
  /** Server-owned purpose. Never take this from client input. */
  purpose?: "reddit";
  /** SDK delivery delegates attribution to the MMP. It does NOT attest that a
   * client-supplied UID, install time or media-source hint is verified. */
  delivery?: "sdk" | "s2s";
  /** Must resolve ONLY after COMMIT succeeds; rejection (including an uncertain
   * commit) must never expose callback results as dispatch authorization. */
  locked<T>(owner: string, run: (state: AppsFlyerState, save: () => Promise<void>,
    claim: (key: string) => Promise<boolean>) => Promise<T>): Promise<T>;
  // Must be server/provider-verified, not a mobile GCD flag or arbitrary client UID.
  verifiedInstall(owner: string, uid: string): Promise<VerifiedAppsFlyerInstall | null>;
  userCreatedAt(owner: string): Promise<number>;
  send(uid: string, event: AppsFlyerEvent, signal: AbortSignal): Promise<void>;
};
/** Reuses reviewed row/advisory locks, erasure fences and global claims.
 * No pool creation, migration, new schema, or request occurs on module import.
 */
export function appsFlyerStore(pool: Pool, purpose?: "reddit") {
  const store = postgresMeasurementStore(pool);
  return { locked<T>(owner: string, run: (s: AppsFlyerState, save: () => Promise<void>,
    claim: (key: string) => Promise<boolean>) => Promise<T>) {
    return store.locked(owner, async (legacy, save, claim) => {
      const envelope = legacy as MeasurementState & { appsFlyer?: AppsFlyerState; reddit?: AppsFlyerState };
      const key = purpose === "reddit" ? "reddit" : "appsFlyer";
      envelope[key] ??= emptyAppsFlyer();
      if (legacy.retired) retireAppsFlyer({ appsFlyer: envelope[key] });
      return run(envelope[key]!, save, claim);
    });
  } };
}
export function createAppsFlyerMeasurement(b: AppsFlyerBoundary) {
  const reddit = b.purpose === "reddit";
  const eventPrefix = reddit ? "reddit-v1" : "appsflyer-v1";
  const consentVersion = reddit
    ? b.delivery === "s2s" ? "appsflyer-reddit-android-v1" : "reddit-android-v1"
    : AF_CONSENT_VERSION;
  // Configuration fails before storage, Clerk or optional native delivery.
  const enabled = () => b.enabled() === true && /^app[A-Za-z0-9]+$/.test(b.revenueCatApp) &&
    b.products?.size > 0;
  // AppsFlyer can re-date older S2S events on arrival. Do not backdate/relabel
  // a stale payment just to obtain attribution. Keep its original tombstone.
  const deliverable = (at: number) => fresh(at, b.now()) &&
    (b.delivery !== "s2s" || at >= Date.UTC(
      new Date(b.now()).getUTCFullYear(), new Date(b.now()).getUTCMonth(),
      new Date(b.now()).getUTCDate() - (new Date(b.now()).getUTCHours() < 2 ? 1 : 0)));
  async function dispatch(owner: string, reservations: Array<{ uid: string; event: AppsFlyerEvent }>,
    consent: { generation: string; choiceAt: number }, live: () => boolean, signal: AbortSignal) {
    for (const reservation of reservations) {
      if (!live()) return "denied";
      const allowed = await b.locked(owner, async s =>
        live() && s.allowed && !s.retired && s.uid === reservation.uid &&
        s.generation === consent.generation && s.choiceAt === consent.choiceAt &&
        (reservation.event.name !== "sr_first_paid" || !s.suppressed) &&
        deliverable(reservation.event.at) &&
        s.events.some(e => e.id === reservation.event.id && e.status === "attempted"));
      if (!allowed || !live()) return "denied";
      // Both transactions committed before this call. Ambiguous acceptance is
      // never retried. Revocation cannot recall a request already handed off.
      try { await b.send(reservation.uid, { ...reservation.event }, signal); }
      catch { return "unavailable"; }
    }
    return "accepted";
  }
  return {
    async confirm(owner: string, input: { allowed: boolean; generation: string; choiceAt: number;
      consentVersion: string; uid?: string; installedAt?: number; osVersion?: string }, current: () => boolean, signal: AbortSignal) {
      if (!enabled()) return "disabled";
      if (!/^user_[A-Za-z0-9]+$/.test(owner)) return "denied";
      const live = () => enabled() && current() && !signal.aborted;
      // Request-local snapshots only. Never send or expose an SDK authorization
      // from inside the transaction callback: save() is UPDATE, not COMMIT.
      const reservations: Array<{ uid: string; event: AppsFlyerEvent }> = [];
      const status = await b.locked(owner, async (s, save, claim) => {
        if (!live() || !validAt(input.choiceAt, b.now()) || input.choiceAt < s.choiceAt ||
            (input.allowed && input.choiceAt === s.choiceAt && input.generation !== s.generation) ||
            input.generation.length < 16 || input.consentVersion !== consentVersion) return "denied";
        if (!input.allowed) {
          s.choiceAt = input.choiceAt; s.generation = input.generation;
          retireAppsFlyer({ appsFlyer: s }); await save(); return "withdrawn";
        }
        if (s.retired || (input.choiceAt === s.choiceAt && !s.allowed) ||
            (s.generation === input.generation && s.choiceAt !== input.choiceAt)) return "denied";
        // A relaunch can refresh the EXACT existing grant without touching the
        // SDK, reading a native queue, or accepting a new device/account binding.
        const uid = input.uid ?? (b.delivery === "s2s" && s.allowed && s.s2sConsentVersion === consentVersion &&
          input.generation === s.generation && input.choiceAt === s.choiceAt ? s.uid : undefined);
        if (!uid || !/^\d{13}-\d{7,19}$/.test(uid)) return "unattributed";
        const osVersion = input.osVersion ?? s.osVersion;
        if (b.delivery === "s2s" && (!osVersion || !/^\d{1,2}(?:\.\d{1,2}){0,2}$/.test(osVersion)))
          return "unattributed";
        // In SDK mode the caller is authenticated, NOT attribution-verified.
        // No premium Pull/Push API is required or silently substituted. The
        // AppsFlyer SDK/provider attributes its own events (possibly organic).
        const fact = b.delivery === "sdk" || b.delivery === "s2s" ? {
          owner, uid, app: "uk.summitready.app",
          mediaSource: "mmp-decides", installedAt: input.installedAt ?? s.installedAt ?? NaN,
          firstInstall: true, reengagement: false,
        } : await b.verifiedInstall(owner, uid);
        if (!live()) return "denied";
        if (!fact || fact.owner !== owner || fact.uid !== uid ||
            fact.app !== "uk.summitready.app" ||
            (!b.delivery && fact.mediaSource !== (reddit ? "reddit_int" : "openai_int")) ||
            !fact.firstInstall || fact.reengagement || !validAt(fact.installedAt, b.now()) ||
            (!s.uid && !fresh(fact.installedAt, b.now())) ||
            (s.installedAt !== undefined && (s.installedAt !== fact.installedAt ||
              s.installedAt <= b.now() - 90 * 86400_000)) ||
            (s.uid && s.uid !== fact.uid)) return "unattributed";
        if (!await claim(`${reddit ? "reddit-install" : "af-install"}:${sha(fact.uid)}`)) return "denied";
        if (b.delivery === "s2s" && !await claim(`af-device-owner:${sha(fact.uid)}`)) return "denied";
        if (!live()) return "denied";
        s.allowed = true; s.grantedAt ||= b.now(); s.choiceAt = input.choiceAt;
        s.generation = input.generation; s.uid = fact.uid; s.installedAt ??= fact.installedAt;
        const created = await b.userCreatedAt(owner);
        if (!live()) return "denied";
        if (b.delivery === "s2s") {
          s.s2sConsentVersion = consentVersion;
          s.osVersion = osVersion;
          s.acquisitionEligible ??= validAt(created, b.now()) && created >= s.installedAt &&
            created <= s.grantedAt && s.grantedAt - created <= 10 * 60_000;
        }
        // A returning login is not a new registration. Never re-date the fact.
        if (!s.events.some(e => e.name === "sr_registration") && fresh(created, b.now()) &&
            created >= s.installedAt && created <= s.grantedAt &&
            s.grantedAt - created <= 10 * 60_000 &&
            (b.delivery !== "s2s" || created >= s.choiceAt)) s.events.push({
          id: sha(`${eventPrefix}:${owner}:registration`), name: "sr_registration", at: created, status: "pending",
        });
        await save();
        for (const e of s.events) {
          if (!live()) return "denied";
          if (e.status !== "pending") continue;
          if (!deliverable(e.at) || (b.delivery === "s2s" && e.at < s.choiceAt)) {
            e.status = "cancelled"; await save(); continue;
          }
          if (b.delivery === "s2s" && b.now() - s.grantedAt < 60_000) continue;
          // Reserve in the transaction, then dispatch only after locked()
          // resolves its COMMIT. An uncertain commit means NO dispatch.
          e.status = "attempted"; await save();
          reservations.push({ uid: s.uid, event: { ...e,
            ...(b.delivery === "s2s" ? { osVersion: s.osVersion } : {}) } });
        }
        return "accepted";
      });
      if (status !== "accepted") return status;
      return dispatch(owner, reservations, input, live, signal);
    },
    /** Server S2S only: does not require another client or native SDK session.
     * Uses the last server-known explicit grant, NOT fresh authorization from a
     * cached client token. A not-yet-uploaded offline withdrawal is unknowable.
     * Activation must disclose that boundary; source locks remain OFF. */
    async flush(owner: string, current: () => boolean, signal: AbortSignal) {
      if (!enabled() || b.delivery !== "s2s") return "disabled";
      if (!/^user_[A-Za-z0-9]+$/.test(owner)) return "denied";
      const live = () => enabled() && current() && !signal.aborted;
      const batch = await b.locked(owner, async (s, save) => {
        if (!live() || !s.allowed || s.retired || !s.uid || !s.installedAt ||
            s.s2sConsentVersion !== consentVersion || !s.osVersion ||
            s.installedAt <= b.now() - 90 * 86400_000) return null;
        const reservations: Array<{ uid: string; event: AppsFlyerEvent }> = [];
        for (const event of s.events) {
          if (event.status !== "pending") continue;
          if (!deliverable(event.at) || event.at < s.choiceAt ||
              (event.name === "sr_first_paid" && s.suppressed)) {
            event.status = "cancelled"; await save(); continue;
          }
          if (b.now() - s.grantedAt < 60_000) continue;
          event.status = "attempted"; await save();
          reservations.push({ uid: s.uid, event: { ...event, osVersion: s.osVersion } });
        }
        return { generation: s.generation, choiceAt: s.choiceAt, reservations };
      });
      return batch ? dispatch(owner, batch.reservations, batch, live, signal) : "denied";
    },
    async receipt(owner: string, r: Receipt, webhookAuthenticated: boolean) {
      if (!enabled()) return "disabled";
      if (!webhookAuthenticated || !/^user_[A-Za-z0-9]+$/.test(owner) || r.app_user_id !== owner ||
          r.app_id !== b.revenueCatApp || r.environment !== "PRODUCTION" || r.store !== "PLAY_STORE" ||
          !b.products.has(r.product_id) || typeof r.transaction_id !== "string" || !r.transaction_id ||
          !validAt(r.purchased_at_ms, b.now()) ||
          !validAt(r.event_timestamp_ms, b.now()) ||
          [r.original_app_user_id, ...(r.aliases ?? [])].some(id => id?.startsWith("user_") && id !== owner)) return "ignored";
      return b.locked(owner, async (s, save, claim) => {
        if (["CANCELLATION", "REFUND", "EXPIRATION"].includes(r.type)) {
          s.suppressed = true;
          for (const e of s.events) if (e.name === "sr_first_paid" && e.status === "pending") {
            e.status = "cancelled"; delete e.revenue; delete e.currency; delete e.product;
          }
          await save(); return "suppressed";
        }
        const first = r.type === "INITIAL_PURCHASE" && r.period_type === "NORMAL";
        const firstAfterTrial = r.type === "RENEWAL" && r.is_trial_conversion === true && r.period_type === "NORMAL";
        if (!s.allowed || s.retired || s.suppressed || !s.uid || (!first && !firstAfterTrial) ||
            !(b.delivery === "s2s" ? s.acquisitionEligible === true && s.s2sConsentVersion === consentVersion :
              s.events.some(e => e.name === "sr_registration" && e.status === "attempted")) ||
            s.events.some(e => e.name === "sr_first_paid") || r.is_family_share || r.offer_code ||
            !fresh(r.purchased_at_ms, b.now()) || !fresh(r.event_timestamp_ms, b.now()) ||
            r.purchased_at_ms < s.grantedAt || !Number.isFinite(r.price_in_purchased_currency) ||
            r.price_in_purchased_currency <= 0 || !Intl.supportedValuesOf("currency").includes(r.currency)) return "ignored";
        const digits = new Intl.NumberFormat("en", { style: "currency", currency: r.currency })
          .resolvedOptions().maximumFractionDigits!;
        const exact = r.price_in_purchased_currency * 10 ** digits, amount = Math.round(exact);
        if (!Number.isSafeInteger(amount) || amount <= 0 || Math.abs(amount - exact) > 0.000001 ||
            !await claim(`${reddit ? "reddit-payment" : "payment"}:${sha(r.transaction_id)}`)) return "ignored";
        s.events.push({ id: sha(`${eventPrefix}:${owner}:first_payment`), name: "sr_first_paid",
          at: r.purchased_at_ms, status: "pending", revenue: (amount / 10 ** digits).toFixed(digits),
          currency: r.currency, product: r.product_id });
        // Webhook never delivers. Current authenticated consent must confirm.
        await save(); return "accepted";
      });
    },
  };
}
/** Pure allowlisted S2S DTO; no HTTP sender, credential or automatic retry.
 * af_customer_event_id is a stable correlation ID, not proof of mobile dedup.
 */
export function appsFlyerS2SPayload(uid: string, e: AppsFlyerEvent, os: string) {
  if (!/^\d{13}-\d{7,19}$/.test(uid) || !/^\d{1,2}(?:\.\d{1,2}){0,2}$/.test(os))
    throw new Error("Invalid AppsFlyer binding");
  return {
    appsflyer_id: uid, bundleIdentifier: "uk.summitready.app", os, aie: false,
    eventName: e.name, eventTime: new Date(e.at).toISOString().replace("T", " ").replace("Z", ""),
    eventValue: { af_customer_event_id: e.id,
      ...(e.name === "sr_first_paid" ? { af_revenue: e.revenue, af_currency: e.currency, af_content_id: e.product } : {}) },
    consent_data: { manual: { gdpr_applies: true, ad_user_data_enabled: true, ad_personalization_enabled: false } },
    // Preparation blocks ALL external sharing. Partner-only forwarding requires
    // a reviewed active-integration allowlist, not an inverted allow/block list.
    sharing_filter: "all",
  };
}
