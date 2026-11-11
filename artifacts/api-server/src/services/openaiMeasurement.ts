import { createHash } from "node:crypto";
import { attributionExpired, compactMeasurement } from "./openaiMeasurementRetention";

// Deliberate source-level activation lock. Review/device/provider evidence and
// a separately authorised activation change are required, not just a new key.
export const OPENAI_MEASUREMENT_RELEASE_VERIFIED = false;
export const CONSENT_VERSION = "openai-android-v1";
const MAX_AGE = 7 * 86400_000;
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
export type Conversion = {
  id: string; type: "app_installed" | "registration_completed" | "subscription_created";
  timestamp_ms: number; action_source: "mobile_app"; oppref: string; opt_out: true;
  data: { type: "customer_action" | "plan_enrollment"; amount?: number; currency?: string; plan_id?: string };
};
export type MeasurementState = {
  consent: boolean; generation: string; grantedAt: number; choiceAt: number;
  oppref?: string; installedAt?: number; blockedTransactions: string[];
  retired?: boolean; paymentSuppressed?: boolean;
  events: Array<{ key: string; payload?: Conversion; status: "pending" | "sent" | "cancelled" }>;
};
export type Receipt = {
  id: string; app_id: string; app_user_id: string; type: string;
  environment: string; store: string; product_id: string; transaction_id: string;
  purchased_at_ms: number; event_timestamp_ms: number; period_type: string;
  price_in_purchased_currency: number; currency: string; is_trial_conversion?: boolean;
  is_family_share?: boolean; offer_code?: string | null;
  original_app_user_id?: string; aliases?: string[];
};
export type Boundary = {
  enabled(): boolean;
  // Must lock the owner across state transition AND delivery; never use a
  // process-local map as production deduplication.
  locked<T>(owner: string, run: (state: MeasurementState, save: () => Promise<void>,
    claim: (clickKey: string) => Promise<boolean>) => Promise<T>): Promise<T>;
  userCreatedAt(owner: string): Promise<number>;
  send(event: Conversion): Promise<void>;
  now(): number;
  appId: string;
  products: ReadonlySet<string>;
};
export const emptyMeasurement = (): MeasurementState => ({
  consent: false, generation: "", grantedAt: 0, choiceAt: 0, blockedTransactions: [], events: [],
});
export function validReference(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 1024 &&
    !/[\s\u0000-\u001f\u007f]/.test(value);
}
function validPastTimestamp(at: number, now: number) {
  return Number.isSafeInteger(at) && at > 0 && at <= now;
}
export function fresh(at: number, now: number) {
  return validPastTimestamp(at, now) && at >= now - MAX_AGE;
}
function event(state: MeasurementState, owner: string, key: string, type: Conversion["type"],
  at: number, data: Conversion["data"]) {
  if (!state.oppref || state.events.some(e => e.key === key)) return;
  state.events.push({ key, status: "pending", payload: {
    id: digest(`openai-v1:${owner}:${key}`), type, timestamp_ms: at,
    action_source: "mobile_app", oppref: state.oppref, opt_out: true, data,
  } });
}
async function deliver(b: Boundary, state: MeasurementState, save: () => Promise<void>) {
  if (!state.consent || !b.enabled()) return;
  // Just three milestone types per owner; failures never escape to core app flows.
  for (const item of state.events) {
    if (item.status !== "pending" || !item.payload) continue;
    if (!fresh(item.payload.timestamp_ms, b.now())) {
      item.status = "cancelled"; delete item.payload; await save(); continue;
    }
    try { await b.send(item.payload); }
    catch { break; } // Stable ID is retained after ambiguous/lost acknowledgement.
    item.status = "sent"; delete item.payload; await save();
  }
}
export function createOpenAIMeasurement(b: Boundary) {
  return {
    async intake(owner: string, input: {
      action: "grant" | "withdraw" | "lifecycle"; generation: string; choiceAt: number; consentVersion?: string;
      oppref?: string; installedAt?: number;
    }) {
      if (!b.enabled()) return "disabled";
      return b.locked(owner, async (state, save, claim) => {
        if (attributionExpired(state, b.now())) { compactMeasurement(state); await save(); }
        // Consent is ordered, not a conversion event with a seven-day lifetime.
        // An unchanged grant may confirm a fresh purchase months later, and a
        // newer offline withdrawal must still supersede an older stored grant.
        // Never replace its actual choice timestamp with the receipt time.
        if (!validPastTimestamp(input.choiceAt, b.now()) || input.choiceAt < state.choiceAt ||
            (input.installedAt !== undefined && !validPastTimestamp(input.installedAt, b.now()))) return "denied";
        // Confirmations must match the stored choice/generation pair; a new
        // grant needs a new generation, not a refreshed timestamp on the old one.
        if ((input.action === "lifecycle" && input.choiceAt !== state.choiceAt) ||
            (input.action === "grant" && input.generation === state.generation &&
              input.choiceAt !== state.choiceAt)) return "denied";
        if (input.action === "grant" && !state.consent && input.choiceAt === state.choiceAt) return "denied";
        if (input.action === "withdraw") {
          state.consent = false; state.generation = input.generation; state.choiceAt = input.choiceAt;
          delete state.oppref; delete state.installedAt;
          for (const item of state.events) {
            if (item.status === "pending") item.status = "cancelled";
            delete item.payload;
          }
          await save(); return "withdrawn";
        }
        if (input.action === "grant") {
          // An expired acquisition cannot be resurrected with a new choice or
          // forged recent installation; retirement is owner-lifetime.
          if (state.retired) return "denied";
          if (input.consentVersion !== CONSENT_VERSION) return "denied";
          // Repeated grant must not replace original click/account provenance.
          if (!state.consent) {
            state.consent = true; state.generation = input.generation; state.grantedAt = b.now();
            state.choiceAt = input.choiceAt;
          } else if (input.choiceAt > state.choiceAt) {
            state.generation = input.generation; state.choiceAt = input.choiceAt;
          }
          if (state.generation !== input.generation) return "denied";
          if (!state.oppref && validReference(input.oppref) && fresh(input.installedAt!, b.now())) {
            // One exact install/referrer combination cannot be assigned to two accounts.
            if (!await claim(digest(`${input.oppref}:${input.installedAt}`))) {
              state.consent = false;
              await save(); return "denied";
            }
            state.oppref = input.oppref; state.installedAt = input.installedAt;
          }
        }
        if (!state.consent || state.generation !== input.generation) return "denied";
        await save();
        // No reference => no guessed attribution, no identifier-only matching.
        if (!state.oppref || !state.installedAt) return "unattributed";
        event(state, owner, "install", "app_installed", state.installedAt, { type: "customer_action" });
        const created = await b.userCreatedAt(owner); // Server Clerk fact, never client login flag.
        // Only this installation's recent onboarding, never a returning account.
        if (fresh(created, b.now()) && created >= state.installedAt &&
            created <= state.grantedAt && state.grantedAt - created <= 10 * 60_000) {
          event(state, owner, "registration", "registration_completed", created, { type: "customer_action" });
        }
        await save(); await deliver(b, state, save); return "accepted";
      });
    },
    async receipt(owner: string, receipt: Receipt) {
      if (!b.enabled()) return "disabled";
      if (receipt.app_user_id !== owner || !owner.startsWith("user_") ||
          receipt.app_id !== b.appId || receipt.environment !== "PRODUCTION" ||
          receipt.store !== "PLAY_STORE" || !b.products.has(receipt.product_id) ||
          !validPastTimestamp(receipt.purchased_at_ms, b.now()) ||
          !validPastTimestamp(receipt.event_timestamp_ms, b.now())) return "ignored";
      // Ambiguous aliases are not guessed. Transfers/restores are not new buyers.
      if ([receipt.original_app_user_id, ...(receipt.aliases ?? [])]
        .some(id => id?.startsWith("user_") && id !== owner)) return "ignored";
      return b.locked(owner, async (state, save, claim) => {
        if (attributionExpired(state, b.now())) { compactMeasurement(state); await save(); }
        const transactionKey = digest(receipt.transaction_id);
        // Cancellation/refund/expiry suppress unsent positives conservatively.
        // Already delivered conversions cannot be recalled by withdrawal.
        if (["CANCELLATION", "REFUND", "EXPIRATION"].includes(receipt.type)) {
          // We report only one acquisition milestone, not recurring revenue.
          // Conservatively suppress the whole unsent milestone, bounded state.
          state.paymentSuppressed = true;
          state.blockedTransactions = [];
          for (const item of state.events) {
            if (item.key === "first_payment" && item.status === "pending") {
              item.status = "cancelled"; delete item.payload;
            }
          }
          await save(); return "suppressed";
        }
        const initial = receipt.type === "INITIAL_PURCHASE" && receipt.period_type === "NORMAL";
        const convertedTrial = receipt.type === "RENEWAL" && receipt.is_trial_conversion === true &&
          receipt.period_type === "NORMAL";
        if (state.retired || state.paymentSuppressed || !state.consent || !state.oppref || (!initial && !convertedTrial) ||
            !state.events.some(e => e.key === "registration" && e.status !== "cancelled") ||
            receipt.is_family_share === true || !!receipt.offer_code ||
            !fresh(receipt.purchased_at_ms, b.now()) || receipt.purchased_at_ms < state.grantedAt ||
            !fresh(receipt.event_timestamp_ms, b.now()) ||
            !Number.isFinite(receipt.price_in_purchased_currency) || receipt.price_in_purchased_currency <= 0 ||
            !Intl.supportedValuesOf("currency").includes(receipt.currency) ||
            state.blockedTransactions.includes(transactionKey)) return "ignored";
        if (state.events.some(item => item.key === "first_payment")) return "ignored";
        // currency exponent comes from Intl, not a universal x100 assumption.
        const digits = new Intl.NumberFormat("en", { style: "currency", currency: receipt.currency })
          .resolvedOptions().maximumFractionDigits!;
        const preciseAmount = receipt.price_in_purchased_currency * 10 ** digits;
        const amount = Math.round(preciseAmount);
        if (!Number.isSafeInteger(amount) || amount <= 0 || Math.abs(amount - preciseAmount) > 0.000001) return "ignored";
        if (!await claim(`payment:${transactionKey}`)) return "ignored";
        event(state, owner, "first_payment", "subscription_created", receipt.purchased_at_ms,
          { type: "plan_enrollment", amount, currency: receipt.currency, plan_id: receipt.product_id });
        // Webhooks only queue. Delivery requires another current, authenticated
        // client consent confirmation; an offline withdrawal cannot flush here.
        await save(); return "accepted";
      });
    },
  };
}
