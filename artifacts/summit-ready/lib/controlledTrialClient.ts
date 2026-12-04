import type { ControlledTrialInput, ControlledTrialResult } from "@workspace/api-client-react";
import type { PreparedAppsFlyerSDK } from "./appsFlyerPreparation";

type Choice = { openai: boolean; reddit: boolean };
export type TrialView = { status: string; commitment: string | null; expiresAt: number | null;
  sdkAttempts: number; sdkResolved: number; handoff: string; enrolled: boolean; choices: Choice };

/** Process-local, one-shot native install, then request-scoped S2S.
 * No SDK logEvent, cached proof reload, automatic retry or payment claim.
 * All network/native boundaries are injectable for isolated execution tests.
 */
export function createControlledTrialClient(d: {
  enabled(): boolean; now(): number; monotonic(): number; build: string; os: string;
  privacyRevision?(): number;
  proof(): Promise<string>; commitment(proof: string): Promise<string>;
  post(body: ControlledTrialInput, signal: AbortSignal): Promise<ControlledTrialResult>;
  consumeNative(): Promise<void>;
  load(current: () => boolean): Promise<PreparedAppsFlyerSDK | null>;
}) {
  let view: TrialView = { status: "not_paired", commitment: null, expiresAt: null,
    sdkAttempts: 0, sdkResolved: 0, handoff: "not_attempted", enrolled: false,
    choices: { openai: false, reddit: false } };
  let proof: string | null = null, sdk: PreparedAppsFlyerSDK | null = null;
  let foreground = true, owner: string | null = null, session: string | null = null;
  let accountReady = false, everAccountReady = false, epoch = 0, busy = false, consumed = false;
  let choices: Choice = { openai: false, reddit: false };
  let choiceRevision: number | null = null;
  let remaining = 0, anchoredMono = 0, lastTime = 0, lastMono = 0, lastFlush = -Infinity;
  const listeners = new Set<() => void>();
  const pending = new Set<AbortController>();
  const publish = (patch: Partial<TrialView>) => {
    view = { ...view, ...patch }; listeners.forEach(f => f());
  };
  const active = () => {
    const now = d.now(), mono = d.monotonic();
    const clock = Number.isFinite(mono) && mono >= lastMono &&
      Number.isSafeInteger(now) && now >= lastTime;
    lastMono = mono; lastTime = now;
    return d.enabled() && foreground && !!proof && view.enrolled && clock &&
      (choiceRevision === null || choiceRevision === (d.privacyRevision?.() ?? 0)) &&
      !!view.expiresAt && mono - anchoredMono < remaining;
  };
  const abort = () => { for (const c of pending) c.abort(); pending.clear(); };
  const stopNative = () => {
    const old = sdk; sdk = null;
    if (old) {
      void old.stop({ shouldStop: true }).catch(() => {});
      void old.unregisterSessionReadyListener().catch(() => {});
      old.dispose?.();
    }
  };
  async function post(action: ControlledTrialInput["action"], more: Partial<ControlledTrialInput> = {}) {
    if (!proof || !d.enabled()) throw new Error("Trial unavailable");
    const ticket = epoch;
    const c = new AbortController(); pending.add(c);
    const timer = setTimeout(() => c.abort(), 10_000);
    try {
      const result = await Promise.race([
        d.post({ action, build: d.build, deviceProof: proof, ...more }, c.signal),
        new Promise<never>((_, reject) => c.signal.addEventListener("abort",
          () => reject(new Error("Trial request stopped")), { once: true })),
      ]);
      if (ticket !== epoch || c.signal.aborted) throw new Error("Trial stopped");
      return result;
    } finally { clearTimeout(timer); pending.delete(c); }
  }
  async function revoke(status = "revoked") {
    const captured = proof;
    epoch++; proof = null; abort(); stopNative(); accountReady = false;
    publish({ status, enrolled: false });
    // Denial-only best effort; there is no server automatic flushing.
    if (captured && d.enabled()) {
      const c = new AbortController();
      const timer = setTimeout(() => c.abort(), 5000);
      try {
        await Promise.race([
          d.post({ action: "revoke", build: d.build, deviceProof: captured }, c.signal),
          new Promise<never>((_, reject) => c.signal.addEventListener("abort",
            () => reject(new Error("Denial upload timed out")), { once: true })),
        ]);
      }
      catch { /* Offline revoke cannot recall an already received request. */ }
      finally { clearTimeout(timer); }
    }
  }
  async function flush() {
    if (busy || !owner || !session || !accountReady || !active() || d.monotonic() - lastFlush < 15_000) return;
    busy = true;
    lastFlush = d.monotonic();
    try {
      const bound = await post("bind");
      if (!active()) return;
      if (!["new_registration", "returning_login_not_registration"].includes(bound.status)) {
        publish({ status: bound.status }); return;
      }
      const result = await post("flush");
      if (active()) publish({ handoff: result.status });
    } catch { publish({ handoff: "failed_or_unknown_not_provider_receipt" }); }
    finally { busy = false; }
  }
  return {
    snapshot: () => view,
    subscribe(f: () => void) { listeners.add(f); return () => { listeners.delete(f); }; },
    async prepare() {
      if (!d.enabled() || proof || consumed) return;
      const ticket = epoch;
      try {
        const value = await d.proof();
        const commitment = await d.commitment(value);
        if (ticket !== epoch || !/^[a-f0-9]{64}$/.test(value)) return;
        proof = value; publish({ status: "awaiting_owner_approval", commitment });
      } catch { publish({ status: "pairing_failed" }); }
    },
    async check() {
      if (!proof) return;
      const requested = d.monotonic();
      try {
        const result = await post("status");
        if (result.status !== "enrolled" || !Number.isSafeInteger(result.expiresAt) ||
            !Number.isSafeInteger(result.serverNow) || !result.expiresAt || !result.serverNow ||
            result.expiresAt <= result.serverNow || result.expiresAt - result.serverNow > 3600_000) {
          publish({ status: result.status, enrolled: false }); return;
        }
        // Conservative RTT subtraction: the monotonic lease begins BEFORE the
        // request, not when a delayed response reaches a slow/wrong wall clock.
        remaining = result.expiresAt - result.serverNow; anchoredMono = requested;
        lastTime = d.now(); lastMono = d.monotonic();
        publish({ status: "enrolled_choose_partners", expiresAt: result.expiresAt, enrolled: true });
      } catch { publish({ status: "approval_check_failed", enrolled: false }); }
    },
    async choose(choice: Choice) {
      if (!active()) return;
      if (consumed) { await revoke("choice_changed_reenroll_required"); return; }
      try {
        const before = d.privacyRevision?.() ?? 0;
        const result = await post("choose", choice);
        if (before !== (d.privacyRevision?.() ?? 0)) { await revoke("privacy_changed"); return; }
        choiceRevision = before;
        choices = { ...choice };
        publish({ status: result.status, choices: { ...choice } });
      } catch { await revoke("choice_save_failed"); }
    },
    async start() {
      if (busy || consumed || !active() || !choices.openai && !choices.reddit) return;
      busy = true;
      const ticket = epoch;
      const current = () => ticket === epoch && active();
      let timer: ReturnType<typeof setTimeout> | undefined;
      try {
        const result = await post("start");
        if (!current()) return;
        if (result.status !== "start_authorized" || !result.devKey || !result.blockedPartners ||
            !result.partners || result.partners.includes("openai") !== choices.openai ||
            result.partners.includes("reddit") !== choices.reddit ||
            !choices.openai && !result.blockedPartners.includes("openai_int") ||
            !choices.reddit && !result.blockedPartners.includes("reddit_int")) {
          publish({ status: result.status }); return;
        }
        consumed = true;
        await d.consumeNative(); // Persist before load/init; corrupt or old journal rejects.
        if (!current()) return;
        sdk = await d.load(current);
        if (!sdk || !current()) throw new Error("Native unavailable");
        const native = sdk;
        const settings = [
          () => native.setDisableAdvertisingIdentifiers({ disable: true }),
          () => native.setCollectAndroidID({ isCollect: false }),
          () => native.setDisableNetworkData({ isDisable: true }),
          () => native.setConsentData({ isUserSubjectToGDPR: true, hasConsentForDataUsage: true,
            hasConsentForAdsPersonalization: false, hasConsentForAdStorage: false }),
          () => native.setSharingFilterForPartners({ partners: result.blockedPartners! }),
        ];
        for (const setting of settings) { if (!current()) throw new Error("Stopped"); await setting(); }
        publish({ sdkAttempts: view.sdkAttempts + 1, status: "sdk_start_pending" });
        let ready!: () => void;
        const readyPromise = new Promise<void>(resolve => { ready = resolve; });
        const work = async () => {
          const init = native.init({ devKey: result.devKey! });
          const listen = native.registerSessionReadyListener(ready);
          await Promise.all([init, listen, readyPromise]);
          if (!current()) throw new Error("Stopped");
          await native.start();
          if (!current()) throw new Error("Stopped");
          const uid = await native.getAppsFlyerUID();
          if (!current() || !uid) throw new Error("Stopped");
          const bound = await post("bind_sdk", { uid, os: d.os });
          if (bound.status !== "sdk_id_bound_not_attribution_proof") throw new Error("Binding failed");
        };
        // A hung native operation is not reported as successful or left pending.
        await Promise.race([work(), new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error("Native timeout")), 15_000);
        })]);
        if (!current()) return;
        publish({ sdkResolved: view.sdkResolved + 1, status: "sdk_resolved_not_provider_receipt" });
      } catch { await revoke("sdk_failed_or_unknown_reinstall_required"); }
      finally { if (timer) clearTimeout(timer); busy = false; }
      await flush();
    },
    ownerChanged(next: string | null, nextSession: string | null) {
      if (owner && (owner !== next || session !== nextSession)) { void revoke("signed_out_or_account_changed"); }
      if (owner !== next || session !== nextSession) accountReady = false;
      owner = next; session = nextSession;
    },
    accountChoices(choice: Choice) {
      if (!owner || !proof) return;
      const ok = (!choices.openai || choice.openai) && (!choices.reddit || choice.reddit);
      accountReady = ok;
      if (everAccountReady && !ok) void revoke("consent_withdrawn");
      everAccountReady ||= ok;
    },
    foreground(value: boolean) {
      foreground = value;
      if (!value) { abort(); stopNative(); }
      // Server-side S2S can continue only on a fresh foreground request.
      // NEVER start/resume the native queue again.
    },
    pulse() {
      if (proof && view.enrolled && choiceRevision !== null &&
          choiceRevision !== (d.privacyRevision?.() ?? 0)) void revoke("privacy_changed");
      else if (proof && view.enrolled && !active() && foreground) void revoke("expired_or_clock_invalid");
      else void flush();
    },
    revoke,
  };
}
