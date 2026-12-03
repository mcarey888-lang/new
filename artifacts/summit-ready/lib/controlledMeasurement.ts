import { partnerChoicesForOwner, type MeasurementPartner } from "../utils/partnerMeasurementChoices";

/** Preparation only: neither enrollment nor an environment flag enables I/O. */
export const CONTROLLED_MEASUREMENT_OUTBOUND_ENABLED = false;
export const CONTROLLED_MEASUREMENT_PROTOCOL = "owner-android-test-v1";
export const MAX_TEST_ENROLLMENT_MS = 60 * 60 * 1000;
export type TestEnrollment = Readonly<{
  protocol: typeof CONTROLLED_MEASUREMENT_PROTOCOL;
  ownerDigest: string;
  deviceDigest: string;
  nativeBuild: string;
  issuedAt: number;
  expiresAt: number;
  partners: readonly MeasurementPartner[];
}>;
/** Source-reviewed enrollment only. No UI, deep link, env, storage or API setter.
 * Account/device commitments must be provisioned out of band after review.
 * An ordinary internal tester is NOT enrolled. Never add real identities here.
 */
export const CONTROLLED_TEST_ENROLLMENTS: readonly TestEnrollment[] = Object.freeze([]);
export type ControlledTestContext = {
  internalAndroid: boolean;
  nativeBuild: string | null;
  owner: string | null;
  session: string | null;
  ownerDigest: string | null;
  deviceDigest: string | null;
  foreground: boolean;
  settled: boolean;
  choices: Parameters<typeof partnerChoicesForOwner>[0];
};
export type TestBlock = "internal_android_required" | "authentication_required"
  | "not_enrolled" | "invalid_enrollment" | "enrollment_expired"
  | "consent_required" | "partner_not_enrolled" | "foreground_required"
  | "session_revoked" | "permission_changed" | "clock_invalid"
  | "outbound_source_locked" | "identity_unavailable";
export type TestPermit = Readonly<{
  partner: MeasurementPartner;
  signal: AbortSignal;
  current(): boolean;
}>;
const digest = (s: unknown): s is string => typeof s === "string" && /^[a-f0-9]{64}$/.test(s);
const safeTime = (n: number) => Number.isSafeInteger(n) && n > 0;
const none = (): ControlledTestContext => ({
  internalAndroid: false, nativeBuild: null, owner: null, session: null,
  ownerDigest: null, deviceDigest: null, foreground: false, settled: false, choices: null,
});

/** Independent authorization layer, not a sender and not payment authority.
 * Injected fixtures can exercise eligibility, but cannot unlock outbound traffic.
 * No event queue, payloads, identity diagnostics, persistence or network imports.
 */
export function createControlledMeasurementGuard(d: {
  now(): number;
  monotonic(): number;
  enrollments: readonly TestEnrollment[];
}) {
  // Copy trusted enrollment configuration: later mutation cannot widen a grant.
  const enrollments = d.enrollments.map(e => ({ ...e, partners: [...e.partners] }));
  let context = none(), disposed = false, revoked = false;
  let identity: string | null = null;
  let lastWall = 0, lastMono = -1;
  let anchor: { wall: number; mono: number } | undefined;
  const permits = new Map<TestPermit, { abort: AbortController; fingerprint: string }>();
  const counts = { simulatedChecks: 0, simulatedEligible: 0, simulatedBlocked: 0 };
  let lastBlock: TestBlock | null = null;
  const fingerprint = (partner: MeasurementPartner) => {
    const c = partnerChoicesForOwner(context.choices, context.owner, d.now())[partner];
    return JSON.stringify([context.owner, context.session, context.ownerDigest, context.deviceDigest,
      context.nativeBuild, c?.version, c?.generation, c?.choiceAt, c?.allowed]);
  };
  function reason(partner: MeasurementPartner): TestBlock | null {
    if (disposed || revoked) return "session_revoked";
    const now = d.now(), mono = d.monotonic();
    if (!safeTime(now) || !Number.isFinite(mono) || mono < 0 ||
        now < lastWall || mono < lastMono) {
      revoked = true;
      return "clock_invalid";
    }
    lastWall = now; lastMono = mono;
    if (!context.internalAndroid) return "internal_android_required";
    if (!context.owner || !context.session) return "authentication_required";
    if (!enrollments.length) return "not_enrolled";
    if (!context.ownerDigest || !context.deviceDigest) return "identity_unavailable";
    const matches = enrollments.filter(e => e.ownerDigest === context.ownerDigest &&
      e.deviceDigest === context.deviceDigest && e.nativeBuild === context.nativeBuild);
    if (matches.length === 0) return "not_enrolled";
    if (matches.length !== 1) return "invalid_enrollment";
    const e = matches[0];
    if (e.protocol !== CONTROLLED_MEASUREMENT_PROTOCOL || !digest(e.ownerDigest) ||
        !digest(e.deviceDigest) || !e.nativeBuild || !safeTime(e.issuedAt) ||
        !safeTime(e.expiresAt) || e.expiresAt <= e.issuedAt ||
        e.expiresAt - e.issuedAt > MAX_TEST_ENROLLMENT_MS ||
        !e.partners.length || new Set(e.partners).size !== e.partners.length ||
        !e.partners.every(p => p === "reddit" || p === "openai") || now < e.issuedAt)
      return "invalid_enrollment";
    anchor ??= { wall: now, mono };
    if (now >= e.expiresAt || anchor.wall + mono - anchor.mono >= e.expiresAt) {
      revoked = true;
      return "enrollment_expired";
    }
    if (!e.partners.includes(partner)) return "partner_not_enrolled";
    if (!context.foreground) return "foreground_required";
    const c = partnerChoicesForOwner(context.settled ? context.choices : null, context.owner, now)[partner];
    // Require a deliberate test choice AFTER enrollment, not an inherited grant.
    if (!c?.allowed || c.choiceAt < e.issuedAt) return "consent_required";
    return null;
  }
  function invalidate() {
    for (const [permit, entry] of permits) {
      if (reason(permit.partner) || fingerprint(permit.partner) !== entry.fingerprint) {
        entry.abort.abort();
        permits.delete(permit);
      }
    }
  }
  return {
    update(next: ControlledTestContext) {
      const nextIdentity = next.owner && next.session && next.ownerDigest && next.deviceDigest
        ? JSON.stringify([next.owner, next.session, next.ownerDigest, next.deviceDigest]) : null;
      // First anonymous -> signed-in binding is allowed. Once bound, logout,
      // account/session/device change latches revocation until a fresh process.
      if (identity && identity !== nextIdentity) revoked = true;
      if (nextIdentity && !identity) identity = nextIdentity;
      const choices = partnerChoicesForOwner(next.choices, next.owner, d.now());
      context = { ...next, choices: { appsFlyer: choices.openai, redditAppsFlyer: choices.reddit } };
      invalidate();
    },
    assess(partner: MeasurementPartner) {
      const blocked = reason(partner);
      invalidate();
      return { eligible: blocked === null, reason: blocked };
    },
    /** A local capability for future reviewed adapters; never a delivery claim.
     * Captured BEFORE work. Changes invalidate it permanently, even on regrant.
     * Call current() immediately before each future side effect, not just once.
     */
    capture(partner: MeasurementPartner): TestPermit | null {
      if (reason(partner)) return null;
      const abort = new AbortController();
      const permit: TestPermit = Object.freeze({
        partner, signal: abort.signal,
        current: () => {
          const entry = permits.get(permit);
          if (!entry || reason(partner) || fingerprint(partner) !== entry.fingerprint) {
            abort.abort(); permits.delete(permit); return false;
          }
          return true;
        },
      });
      permits.set(permit, { abort, fingerprint: fingerprint(partner) });
      return permit;
    },
    simulate(partner: MeasurementPartner) {
      counts.simulatedChecks++;
      const blocked = reason(partner);
      invalidate();
      if (blocked) counts.simulatedBlocked++;
      else counts.simulatedEligible++;
      lastBlock = blocked ?? "outbound_source_locked";
      return { eligible: !blocked, outboundAllowed: false as const, reason: lastBlock };
    },
    diagnostics() {
      invalidate();
      return Object.freeze({ ...counts, lastBlock, enrollmentCount: enrollments.length,
        outboundEnabled: false as const, sdkAttempts: 0 as const,
        providerReceipt: "not_tested" as const, persistence: "none" as const });
    },
    dispose() {
      disposed = true;
      for (const entry of permits.values()) entry.abort.abort();
      permits.clear();
    },
  };
}
