import { createHash, timingSafeEqual } from "node:crypto";
import { cleanupControlledTrial, retireControlledTrial, MAX_RETIRED_TRIALS, trialRunCommitment,
  CONTROLLED_TRIAL_ROW, type ControlledTrialBox } from "./controlledTrialLifecycle";
import { SUPERVISED_ENROLLMENT_FRESH_MS } from "./controlledChatGPTPolicy";

export const CONTROLLED_PROVIDER_ROUTE_REVIEWED = false;
// A settling minimum is not install receipt or attribution proof.
export const INSTALL_SETTLING_MS = 60_000;
export const TRIAL_ROW = CONTROLLED_TRIAL_ROW;
export type Partner = "openai" | "reddit";
export type Trial = {
  id: string; device: string; build: string; issuedAt: number; expiresAt: number;
  partners: Partner[]; revoked: boolean; choices?: { openai: boolean; reddit: boolean; at: number };
  owner?: string; session?: string; uid?: string; os?: string;
  started?: boolean; startedAt?: number; sdkBoundAt?: number; registered?: number;
  installConfirmation?: { sdkIdCommitment: string; mediaSource: "openai_int" | "reddit_int";
    confirmedAt: number; basis: "operator_observed_appsflyer" };
  events: Array<{ id: string; name: "registration" | "sandbox_purchase"; at: number;
    partners: Partner[]; attempted: Partner[]; acknowledged: Partner[] }>;
};
export type TrialStore = <T>(run: (box: ControlledTrialBox) => Promise<T>) => Promise<T>;
export type TrialResult = {
  status: string; run?: string; expiresAt?: number; partners?: Partner[];
  serverNow?: number; devKey?: string; blockedPartners?: string[];
  build?: string; sdkIdCommitment?: string; sendNotBeforeAt?: number;
  installConfirmedAt?: number; installMediaSource?: string;
};
export type InstallConfirmation = { run: string; build: string; sdkIdCommitment: string;
  mediaSource: "openai_int" | "reddit_int";
  installSeenInAppsFlyer: boolean; attributionSeenInAppsFlyer: boolean };
type Context = { deviceProof: string; build: string; owner: string | null; session: string | null };
type Configuration = { reviewed: boolean; integrations: string[]; inventoryExpiresAt: number;
  allowanceExpiresAt: number; devKey?: string; allowedBuild?: string;
  allowedPartners?: Partner[]; enrollmentReviewedAt?: number; reviewRequired?: boolean };
export const deviceCommitment = (proof: string) =>
  createHash("sha256").update(`summitready:controlled-device-v2:${proof}`).digest("hex");
const hash = (value: string) => createHash("sha256").update(value).digest("hex");
export const installCommitment = (uid: string) => hash(`summitready:controlled-install-v1:${uid}`);
const target = { openai: "openai_int", reddit: "reddit_int" };
const same = (a: string, b: string) => a.length === b.length &&
  timingSafeEqual(Buffer.from(a), Buffer.from(b));
const bounded = (n: number) => Number.isSafeInteger(n) && n > 0;

/** A single owner-approved test, kept outside the genuine conversion ledger.
 * The injected store MUST resolve after COMMIT. No automatic webhook dispatch,
 * client purchase claims, client attribution claims or old native queue resume.
 */
export function createControlledTrial(d: {
  now(): number; store: TrialStore; config(): Configuration;
  accountCreatedAt(owner: string): Promise<number>;
  send(t: Trial, e: Trial["events"][number], partner: Partner, signal: AbortSignal): Promise<void>;
}) {
  const store: TrialStore = run => d.store(async box => {
    cleanupControlledTrial(box, d.now());
    const result = await run(box);
    cleanupControlledTrial(box, d.now());
    return result;
  });
  const deviceLive = (t: Trial | undefined, c: Context) => !!t && !t.revoked &&
    bounded(d.now()) && d.now() >= t.issuedAt && d.now() < t.expiresAt &&
    t.build === c.build && /^[a-f0-9]{64}$/.test(c.deviceProof) &&
    same(t.device, deviceCommitment(c.deviceProof));
  const live = (t: Trial | undefined, c: Context) => deviceLive(t, c) && !!t &&
    (!t.owner || !!c.owner && !!c.session && t.owner === hash(c.owner) && t.session === hash(c.session));
  const partners = (t: Trial) => t.partners.filter(p => t.choices?.[p] === true);
  function route(t: Trial) {
    const c = d.config();
    if (c.allowedBuild && t.build !== c.allowedBuild ||
        c.allowedPartners && t.partners.some(p => !c.allowedPartners!.includes(p)) ||
        !c.reviewed || !c.devKey || c.inventoryExpiresAt <= d.now() ||
        c.allowanceExpiresAt <= d.now() || !c.integrations.length ||
        new Set(c.integrations).size !== c.integrations.length ||
        c.integrations.some(x => !/^[a-zA-Z0-9_ -]{1,100}$/.test(x) || x === "all") ||
        !partners(t).length || partners(t).some(p => !c.integrations.includes(target[p]))) return null;
    return { devKey: c.devKey,
      blockedPartners: c.integrations.filter(id => !partners(t).some(p => target[p] === id)) };
  }
  function installHold(t: Trial): string | null {
    // Old persisted trials without the new clock anchors fail closed.
    if (!t.uid || !bounded(t.startedAt ?? 0) || !bounded(t.sdkBoundAt ?? 0) ||
        t.sdkBoundAt! < t.startedAt! || t.sdkBoundAt! > d.now())
      return "install_clock_unavailable_reenroll_required";
    if (d.now() < t.sdkBoundAt! + INSTALL_SETTLING_MS) return "install_processing_hold";
    const c = t.installConfirmation;
    if (!c || !bounded(c.confirmedAt) || c.basis !== "operator_observed_appsflyer" ||
        c.sdkIdCommitment !== installCommitment(t.uid) ||
        c.confirmedAt < t.sdkBoundAt! + INSTALL_SETTLING_MS || c.confirmedAt > d.now() ||
        !partners(t).some(p => target[p] === c.mediaSource))
      return "awaiting_operator_install_confirmation";
    return null;
  }
  return {
    /** Exact-run admin closeout. Deliberately bypasses the general pre/post
     * cleanup wrapper: a wrong run must not modify even an expired other test.
     * Resolves only after store COMMIT. No ordinary attribution rows are swept.
     */
    async closeout(run: string): Promise<TrialResult> {
      if (!/^[a-f0-9]{32}$/.test(run)) return { status: "invalid_run" };
      return d.store(async box => {
        if (box.trial && box.trial.id !== run) return { status: "different_trial_not_changed" };
        if (box.trial) {
          box.trial.revoked = true;
          retireControlledTrial(box);
        }
        return { status: box.retiredRuns?.includes(trialRunCommitment(run))
          ? "closed_verified" : "run_not_found" };
      });
    },
    // Existing admin authorization is mandatory at the route. Do not expose the
    // SDK ID, account/session, proof, dev key or enrollment commitment here.
    async inspectInstall(): Promise<TrialResult> {
      return store(async box => {
        const t = box.trial;
        if (!t || t.revoked || d.now() < t.issuedAt || d.now() >= t.expiresAt)
          return { status: "no_active_trial" };
        return { status: installHold(t) ?? "operator_install_confirmed_not_partner_receipt",
          run: t.id, build: t.build, expiresAt: t.expiresAt, serverNow: d.now(),
          sdkIdCommitment: t.uid ? installCommitment(t.uid) : undefined,
          sendNotBeforeAt: t.sdkBoundAt ? t.sdkBoundAt + INSTALL_SETTLING_MS : undefined,
          installConfirmedAt: t.installConfirmation?.confirmedAt,
          installMediaSource: t.installConfirmation?.mediaSource };
      });
    },
    async confirmInstall(input: InstallConfirmation): Promise<TrialResult> {
      return store(async box => {
        const t = box.trial;
        if (!t || t.revoked || !t.uid || !bounded(t.startedAt ?? 0) || !bounded(t.sdkBoundAt ?? 0) ||
            d.now() < t.issuedAt || d.now() >= t.expiresAt || !route(t) ||
            input.run !== t.id || input.build !== t.build ||
            input.installSeenInAppsFlyer !== true || input.attributionSeenInAppsFlyer !== true ||
            input.sdkIdCommitment !== installCommitment(t.uid) ||
            !partners(t).some(p => target[p] === input.mediaSource))
          return { status: "install_confirmation_rejected" };
        if (t.sdkBoundAt! < t.startedAt! || t.sdkBoundAt! > d.now() ||
            d.now() < t.sdkBoundAt! + INSTALL_SETTLING_MS)
          return { status: "install_processing_hold" };
        if (t.installConfirmation && (t.installConfirmation.sdkIdCommitment !== input.sdkIdCommitment ||
            t.installConfirmation.mediaSource !== input.mediaSource))
          return { status: "install_confirmation_rejected" };
        t.installConfirmation ??= { sdkIdCommitment: input.sdkIdCommitment, mediaSource: input.mediaSource,
          confirmedAt: d.now(), basis: "operator_observed_appsflyer" };
        // No dispatch, queue reservation, consent grant or expiry extension.
        return { status: "operator_install_confirmed_not_partner_receipt", run: t.id,
          installConfirmedAt: t.installConfirmation.confirmedAt };
      });
    },
    async approve(input: { id: string; device: string; build: string; minutes: number; partners: Partner[] }) {
      if (!/^[a-f0-9]{32}$/.test(input.id) || !/^[a-f0-9]{64}$/.test(input.device) ||
          !/^\d{1,9}$/.test(input.build) || !Number.isInteger(input.minutes) ||
          input.minutes < 1 || input.minutes > 60 || !input.partners.length ||
          new Set(input.partners).size !== input.partners.length ||
          input.partners.some(p => p !== "reddit" && p !== "openai")) throw new Error("Invalid trial");
      const policy = d.config();
      if (policy.allowedBuild && input.build !== policy.allowedBuild ||
          policy.allowedPartners && input.partners.some(p => !policy.allowedPartners!.includes(p)))
        return { status: "trial_scope_rejected" };
      if (policy.reviewRequired && (!policy.reviewed || !policy.enrollmentReviewedAt ||
          policy.enrollmentReviewedAt > d.now() ||
          d.now() - policy.enrollmentReviewedAt > SUPERVISED_ENROLLMENT_FRESH_MS ||
          d.now() + input.minutes * 60_000 > Math.min(policy.inventoryExpiresAt, policy.allowanceExpiresAt)))
        return { status: "fresh_review_required" };
      return store(async box => {
        if (box.retiredRuns?.includes(trialRunCommitment(input.id)))
          return { status: "trial_run_already_consumed" };
        if ((box.retiredRuns?.length ?? 0) >= MAX_RETIRED_TRIALS)
          return { status: "trial_ledger_full" };
        // Never replace an active trial while a device could still be sending.
        if (box.trial && !box.trial.revoked && box.trial.expiresAt > d.now())
          return { status: "active_trial_exists" };
        box.trial = { ...input, partners: [...input.partners], issuedAt: d.now(),
          expiresAt: d.now() + input.minutes * 60_000, revoked: false, events: [] };
        return { status: "approved", run: input.id, expiresAt: box.trial.expiresAt };
      });
    },
    async operate(c: Context, action: "status" | "choose" | "start" | "bind" | "flush" | "revoke",
      choice?: { openai: boolean; reddit: boolean }, signal = new AbortController().signal): Promise<TrialResult> {
      const reservations: Array<{ t: Trial; e: Trial["events"][number]; p: Partner }> = [];
      const result: TrialResult = await store(async box => {
        const t = box.trial;
        // Device-authenticated denial remains possible after logout/token loss.
        // It can only narrow permission, never start, bind or flush work.
        if (!(action === "revoke" ? deviceLive(t, c) : live(t, c)) || !t || signal.aborted)
          return { status: "not_authorized" };
        const status = (value: string): TrialResult => ({
          status: value, run: t.id, expiresAt: t.expiresAt, serverNow: d.now(), partners: partners(t),
        });
        if (action === "revoke") { t.revoked = true; return status("revoked"); }
        if (action === "choose") {
          if (!choice || choice.openai && !t.partners.includes("openai") ||
              choice.reddit && !t.partners.includes("reddit")) return status("not_authorized");
          // Any change after startup stops the whole one-shot native session.
          // Never change a filter while old native work may remain queued.
          if (t.started) { t.revoked = true; return status("revoked_reenroll_required"); }
          t.choices = { ...choice, at: d.now() };
          return status("choices_saved");
        }
        if (action === "status") return status("enrolled");
        if (!t.choices || !partners(t).length) return status("declined");
        if (action === "start") {
          if (t.started) return status("already_consumed");
          const config = route(t);
          if (!config) return status("provider_route_not_reviewed");
          // Reserve BEFORE giving native startup permission. Lost responses
          // intentionally cannot retry or resume a previous native queue.
          t.started = true;
          t.startedAt = d.now();
          return { ...status("start_authorized"), ...config };
        }
        if (!t.started || !c.owner || !c.session || !/^user_[A-Za-z0-9]+$/.test(c.owner))
          return status("not_authorized");
        if (action === "bind") {
          if (t.owner && (t.owner !== hash(c.owner) || t.session !== hash(c.session))) return status("not_authorized");
          if (t.owner) return status(t.registered ? "new_registration" : "returning_login_not_registration");
          t.owner = hash(c.owner); t.session = hash(c.session);
          const created = await d.accountCreatedAt(c.owner);
          if (signal.aborted) throw new Error("Cancelled");
          if (!t.registered && bounded(created) && created >= t.choices.at &&
              created >= t.issuedAt && created <= d.now()) {
            t.registered = created;
            t.events.push({ id: hash(`${t.id}:registration`), name: "registration", at: created,
              partners: partners(t), attempted: [], acknowledged: [] });
          }
          return status(t.registered ? "new_registration" : "returning_login_not_registration");
        }
        if (!t.owner || !t.uid || !t.os || !route(t)) return status("not_ready");
        const hold = installHold(t);
        if (hold) return status(hold);
        for (const e of t.events) {
          // Never re-date delayed notifications to evade AppsFlyer's cutoff.
          const now = new Date(d.now());
          const cutoff = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(),
            now.getUTCDate() - (now.getUTCHours() < 2 ? 1 : 0));
          if (e.at < cutoff) continue;
          for (const p of e.partners) {
            if (!partners(t).includes(p) || e.at < t.choices.at || e.at > d.now() || e.at < t.issuedAt ||
                e.at >= t.expiresAt || e.attempted.includes(p)) continue;
            e.attempted.push(p);
            reservations.push({ t: structuredClone(t), e: structuredClone(e), p });
          }
        }
        return status(reservations.length ? "reserved" : "nothing_pending");
      });
      let failed = false;
      for (const r of reservations) {
        const current = await store(async box => {
          const t = box.trial;
          return live(t, c) && !!t && t.id === r.t.id && !!route(t) &&
            installHold(t) === null &&
            partners(t).includes(r.p) && t.events.some(e => e.id === r.e.id && e.attempted.includes(r.p));
        });
        if (!current || signal.aborted) { failed = true; continue; }
        try {
          await d.send(r.t, r.e, r.p, signal);
          await store(async box => {
            const e = box.trial?.id === r.t.id ? box.trial.events.find(e => e.id === r.e.id) : undefined;
            if (e && !e.acknowledged.includes(r.p)) e.acknowledged.push(r.p);
          });
        } catch { failed = true; } // Ambiguous handoff is NEVER automatically retried.
      }
      return reservations.length ? { ...result,
        status: failed ? "handoff_failed_or_unknown_no_retry" : "mmp_http_ack_not_partner_receipt" } : result;
    },
    async bindSDK(c: Context, uid: string, os: string) {
      return store(async box => {
        const t = box.trial;
        if (!t || !live(t, c) || !t.started || !/^\d{13}-\d{7,19}$/.test(uid) ||
            !/^\d{1,2}(?:\.\d{1,2}){0,2}$/.test(os) || t.uid && t.uid !== uid)
          return { status: "not_authorized" };
        t.uid = uid; t.os = os;
        t.sdkBoundAt ??= d.now(); // Repeated binding cannot advance/reset the hold.
        return { status: "sdk_id_bound_not_attribution_proof" };
      });
    },
    /** Call ONLY after existing webhook authentication + receipt schema.
     * No external send here; fresh owner/device/session request must flush it.
     */
    async sandboxReceipt(r: { app_id: string; app_user_id: string; transaction_id: string;
      type: string; environment: string; store: string; period_type: string;
      purchased_at_ms: number; is_trial_conversion?: boolean; is_family_share?: boolean;
      product_id: string; price_in_purchased_currency: number; offer_code?: string | null },
      app: string, products: ReadonlySet<string>) {
      return store(async box => {
        const t = box.trial;
        if (!t || !t.owner || !t.registered || t.revoked || d.now() >= t.expiresAt ||
            r.app_id !== app || hash(r.app_user_id) !== t.owner || r.environment !== "SANDBOX" ||
            r.store !== "PLAY_STORE" || !products.has(r.product_id) || r.is_family_share ||
            r.offer_code || r.period_type !== "NORMAL" ||
            !Number.isFinite(r.price_in_purchased_currency) || r.price_in_purchased_currency <= 0 ||
            !(r.type === "INITIAL_PURCHASE" || r.type === "RENEWAL" && r.is_trial_conversion === true) ||
            !bounded(r.purchased_at_ms) || r.purchased_at_ms > d.now() ||
            r.purchased_at_ms < t.registered || r.purchased_at_ms < (t.choices?.at ?? Infinity) ||
            t.events.some(e => e.name === "sandbox_purchase")) return "ignored";
        t.events.push({ id: hash(`${t.id}:sandbox:${r.transaction_id}`), name: "sandbox_purchase",
          at: r.purchased_at_ms, partners: partners(t), attempted: [], acknowledged: [] });
        return "sandbox_queued_no_revenue";
      });
    },
  };
}
