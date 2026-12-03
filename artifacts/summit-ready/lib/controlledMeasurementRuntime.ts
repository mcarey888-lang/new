import { CONTROLLED_TEST_ENROLLMENTS, createControlledMeasurementGuard,
  type ControlledTestContext, type TestEnrollment } from "./controlledMeasurement";

/** A separate compile selector enables local diagnostics, NOT transmission.
 * Not enabled by any existing build profile (including public/build104).
 */
export function controlledTestBuildEnabled(platform: string, installed: boolean) {
  return platform === "android" && installed &&
    process.env.EXPO_PUBLIC_BUILD_VARIANT === "measurement-internal" &&
    process.env.EXPO_PUBLIC_CONTROLLED_MEASUREMENT_TEST === "true";
}
export const CONTROLLED_DEVICE_PROOF_KEY = "summitready_owner_test_device_v1";
export const CONTROLLED_DEVICE_LEASE_KEY = "summitready_owner_test_lease_v1";
export const controlledIdentityInput = (kind: "account" | "device", value: string) =>
  `summitready:${kind}:owner-android-test-v1:${value}`;

/** Lazy identity boundary. Empty enrollment performs NO account hashing,
 * SecureStore access, device identifier lookup, key generation or native calls.
 * Missing/corrupt/unprovisioned device proof fails closed. No enrollment UI.
 */
export function createControlledIdentityResolver(d: {
    /** Trusted source configuration, never supplied by a screen or deep link. */
    enrollments: readonly TestEnrollment[];
    hash(value: string): Promise<string>;
    readDeviceProof(): Promise<string | null>;
    readLease(): Promise<string | null>;
    writeLease(value: string): Promise<void>;
}) {
  let serial = Promise.resolve();
  const enrollments = d.enrollments.map(e => ({ ...e, partners: [...e.partners] }));
  return (owner: string, nativeBuild: string | null) => {
    const result = serial.then(async () => {
      if (!enrollments.length) return null;
      const ownerDigest = await d.hash(controlledIdentityInput("account", owner));
      if (!enrollments.some(e => e.ownerDigest === ownerDigest && e.nativeBuild === nativeBuild)) return null;
      const proof = await d.readDeviceProof();
      if (!proof || !/^[a-f0-9]{64}$/.test(proof)) return null;
      const deviceDigest = await d.hash(controlledIdentityInput("device", proof));
      const matches = enrollments.filter(e => e.ownerDigest === ownerDigest &&
        e.deviceDigest === deviceDigest && e.nativeBuild === nativeBuild);
      if (matches.length !== 1) return null;
      // Persist BEFORE exposing eligibility. Any previous/unknown marker blocks
      // automatic resume, even on relaunch or clock rollback. No queue replay.
      // A new test needs a new out-of-band enrollment/provisioning review.
      if (await d.readLease() !== null) return null;
      await d.writeLease("consumed");
      if (await d.readLease() !== "consumed") return null;
      return { ownerDigest, deviceDigest };
    }).catch(() => null); // Storage/hash failure is never an authorization.
    serial = result.then(() => {});
    return result;
  };
}
// Process-wide serialization across observer remount/account changes.
let identityResolver: ReturnType<typeof createControlledIdentityResolver> | undefined;
export function resolveControlledTestIdentity(owner: string, nativeBuild: string | null,
  d: Omit<Parameters<typeof createControlledIdentityResolver>[0], "enrollments">) {
  identityResolver ??= createControlledIdentityResolver({ ...d, enrollments: CONTROLLED_TEST_ENROLLMENTS });
  return identityResolver(owner, nativeBuild);
}

type Guard = ReturnType<typeof createControlledMeasurementGuard>;
let current: Guard | null = null;
let simulateCurrent: (() => unknown) | null = null;
export const controlledMeasurementDiagnostics = () => current?.diagnostics() ?? null;
export const simulateControlledMeasurement = () => simulateCurrent?.() ?? null;
/** No public runtime enrollment/arm method or provider/SDK callback exists. */
export function attachControlledMeasurement(d: {
  state(): ControlledTestContext;
  monotonic(): number;
  now(): number;
}) {
  current?.dispose();
  const guard = createControlledMeasurementGuard({ ...d, enrollments: CONTROLLED_TEST_ENROLLMENTS });
  current = guard;
  const simulate = () => {
    guard.update(d.state());
    return { openai: guard.simulate("openai"), reddit: guard.simulate("reddit") };
  };
  simulateCurrent = simulate;
  return {
    reconcile() { guard.update(d.state()); },
    simulate,
    dispose() {
      guard.dispose();
      if (current === guard) { current = null; simulateCurrent = null; }
    },
  };
}
