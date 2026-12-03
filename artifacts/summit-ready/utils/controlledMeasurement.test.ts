import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { CONTROLLED_MEASUREMENT_OUTBOUND_ENABLED, CONTROLLED_TEST_ENROLLMENTS,
  createControlledMeasurementGuard, type ControlledTestContext, type TestEnrollment } from "../lib/controlledMeasurement";
import { controlledTestBuildEnabled, createControlledIdentityResolver,
  controlledIdentityInput, resolveControlledTestIdentity } from "../lib/controlledMeasurementRuntime";

const start = 1800000000000;
const enrollment = (): TestEnrollment => ({
  protocol: "owner-android-test-v1", ownerDigest: "a".repeat(64), deviceDigest: "b".repeat(64),
  nativeBuild: "synthetic-build", issuedAt: start - 1000, expiresAt: start + 60000,
  partners: ["openai", "reddit"],
});
const choice = (partner: "openai" | "reddit") => ({
  version: partner === "openai" ? "appsflyer-openai-android-v1" : "appsflyer-reddit-android-v1",
  owner: "user_SYNTHETIC", allowed: true, generation: "synthetic-generation-one", choiceAt: start,
});
function fixture(enrollments: readonly TestEnrollment[] = [enrollment()]) {
  let wall = start, mono = 100;
  const context: ControlledTestContext = {
    internalAndroid: true, nativeBuild: "synthetic-build", owner: "user_SYNTHETIC", session: "synthetic-session",
    ownerDigest: "a".repeat(64), deviceDigest: "b".repeat(64), foreground: true, settled: true,
    choices: { appsFlyer: choice("openai"), redditAppsFlyer: choice("reddit") },
  };
  const guard = createControlledMeasurementGuard({ now: () => wall, monotonic: () => mono, enrollments });
  guard.update(context);
  return { guard, context, update: () => guard.update(context),
    time(w: number, m = mono) { wall = w; mono = m; } };
}
describe("controlled owner test authorization; synthetic identities, no transports", () => {
  it("ships empty frozen enrollment and an independent hard-false outbound lock", async () => {
    expect(CONTROLLED_TEST_ENROLLMENTS).toEqual([]);
    expect(Object.isFrozen(CONTROLLED_TEST_ENROLLMENTS)).toBe(true);
    expect(CONTROLLED_MEASUREMENT_OUTBOUND_ENABLED).toBe(false);
    expect(fixture([]).guard.simulate("openai")).toEqual({
      eligible: false, outboundAllowed: false, reason: "not_enrolled",
    });
    const hash = vi.fn(), readDeviceProof = vi.fn();
    expect(await resolveControlledTestIdentity("user_SYNTHETIC", "synthetic-build",
      { hash, readDeviceProof, readLease: vi.fn(), writeLease: vi.fn() })).toBeNull();
    expect(hash).not.toHaveBeenCalled(); expect(readDeviceProof).not.toHaveBeenCalled();
  });
  it.each(["production", "preview", "development", "measurement-internal"])(
    "a build selector alone never enrolls %s", variant => {
      vi.stubEnv("EXPO_PUBLIC_BUILD_VARIANT", variant);
      vi.stubEnv("EXPO_PUBLIC_CONTROLLED_MEASUREMENT_TEST", "true");
      try {
        expect(controlledTestBuildEnabled("android", true)).toBe(variant === "measurement-internal");
        expect(fixture([]).guard.assess("openai").eligible).toBe(false);
      } finally { vi.unstubAllEnvs(); }
    });
  it.each(["ios", "web"])("%s cannot enable preparation", platform => {
    vi.stubEnv("EXPO_PUBLIC_BUILD_VARIANT", "measurement-internal");
    vi.stubEnv("EXPO_PUBLIC_CONTROLLED_MEASUREMENT_TEST", "true");
    try { expect(controlledTestBuildEnabled(platform, true)).toBe(false); }
    finally { vi.unstubAllEnvs(); }
  });
  it("Expo Go and a missing explicit selector are off", () => {
    expect(controlledTestBuildEnabled("android", false)).toBe(false);
    vi.stubEnv("EXPO_PUBLIC_BUILD_VARIANT", "measurement-internal");
    vi.stubEnv("EXPO_PUBLIC_CONTROLLED_MEASUREMENT_TEST", "");
    try { expect(controlledTestBuildEnabled("android", true)).toBe(false); }
    finally { vi.unstubAllEnvs(); }
  });
  it("matching synthetic enrollment/consent is eligible but NEVER authorizes sending", () => {
    const f = fixture();
    expect(f.guard.assess("openai")).toEqual({ eligible: true, reason: null });
    expect(f.guard.simulate("openai")).toEqual({
      eligible: true, outboundAllowed: false, reason: "outbound_source_locked",
    });
    expect(f.guard.diagnostics()).toMatchObject({
      simulatedChecks: 1, simulatedEligible: 1, sdkAttempts: 0, providerReceipt: "not_tested",
    });
  });
  it.each(["ownerDigest", "deviceDigest", "nativeBuild"] as const)(
    "a different %s cannot enroll an ordinary tester", field => {
      const f = fixture(); f.context[field] = field === "nativeBuild" ? "other-build" : "c".repeat(64);
      // Fresh process with that identity, not just the transition latch.
      const guard = createControlledMeasurementGuard({
        now: () => start, monotonic: () => 0, enrollments: [enrollment()],
      });
      guard.update(f.context);
      expect(guard.capture("openai")).toBeNull();
    });
  it.each(["owner", "session", "ownerDigest", "deviceDigest"] as const)(
    "missing %s fails closed", field => {
      const f = fixture(); f.context[field] = null; f.update();
      expect(f.guard.capture("openai")).toBeNull();
    });
  it.each(["openai", "reddit"] as const)("%s grant never grants the other partner", partner => {
    const f = fixture();
    f.context.choices = partner === "openai" ? { appsFlyer: choice("openai") }
      : { redditAppsFlyer: choice("reddit") };
    f.update();
    expect(f.guard.assess(partner).eligible).toBe(true);
    expect(f.guard.assess(partner === "openai" ? "reddit" : "openai").reason).toBe("consent_required");
  });
  it("enrollment scope cannot be widened by selecting both partners", () => {
    const f = fixture([{ ...enrollment(), partners: ["reddit"] }]);
    expect(f.guard.assess("reddit").eligible).toBe(true);
    expect(f.guard.assess("openai").reason).toBe("partner_not_enrolled");
  });
  it("no consent at action, later grant, or old pre-enrollment grant can create a permit", () => {
    const f = fixture(); f.context.choices = null; f.update();
    const before = f.guard.capture("openai");
    f.context.choices = { appsFlyer: choice("openai") }; f.update();
    expect(before).toBeNull();
    expect(f.guard.capture("openai")?.current()).toBe(true);
    f.context.choices = { appsFlyer: { ...choice("openai"), choiceAt: start - 2000 } }; f.update();
    expect(f.guard.capture("openai")).toBeNull();
  });
  it("offline withdrawal aborts old work without any server/SDK callback; regrant does not revive it", () => {
    const f = fixture(), permit = f.guard.capture("openai")!, reddit = f.guard.capture("reddit")!;
    f.context.choices = { appsFlyer: { ...choice("openai"), allowed: false }, redditAppsFlyer: choice("reddit") };
    f.update();
    expect(permit.signal.aborted).toBe(true);
    expect(reddit.current()).toBe(true);
    f.context.choices = { appsFlyer: { ...choice("openai"), generation: "synthetic-generation-two" },
      redditAppsFlyer: choice("reddit") }; f.update();
    expect(permit.current()).toBe(false);
    expect(f.guard.capture("openai")?.current()).toBe(true);
  });
  it("an unsettled save blocks and invalidates pending work", () => {
    const f = fixture(), permit = f.guard.capture("reddit")!;
    f.context.settled = false; f.update();
    expect(permit.signal.aborted).toBe(true);
    f.context.settled = true; f.update(); expect(permit.current()).toBe(false);
  });
  it.each(["owner", "session", "deviceDigest"] as const)(
    "%s switching away/back does not restore a process authorization", field => {
      const f = fixture(), permit = f.guard.capture("openai")!, before = f.context[field];
      f.context[field] = field === "deviceDigest" ? "c".repeat(64) : "synthetic-other"; f.update();
      f.context[field] = before; f.update();
      expect(permit.signal.aborted).toBe(true);
      expect(f.guard.assess("openai").reason).toBe("session_revoked");
    });
  it("logout latches revocation even on returning to the enrolled account", () => {
    const f = fixture(), permit = f.guard.capture("openai")!;
    f.context.owner = null; f.context.session = null; f.update();
    f.context.owner = "user_SYNTHETIC"; f.context.session = "synthetic-session"; f.update();
    expect(permit.current()).toBe(false); expect(f.guard.capture("openai")).toBeNull();
  });
  it("background aborts permits; foreground needs a fresh action", () => {
    const f = fixture(), permit = f.guard.capture("openai")!;
    f.context.foreground = false; f.update(); expect(permit.signal.aborted).toBe(true);
    expect(f.guard.assess("openai").reason).toBe("foreground_required");
    f.context.foreground = true; f.update();
    expect(permit.current()).toBe(false); expect(f.guard.capture("openai")?.current()).toBe(true);
  });
  it("expiry is exact, latches off and aborts captured work", () => {
    const f = fixture(), permit = f.guard.capture("openai")!;
    f.time(start + 60000); expect(permit.current()).toBe(false);
    expect(permit.signal.aborted).toBe(true); expect(f.guard.capture("openai")).toBeNull();
  });
  it("a stalled wall clock cannot extend the lease past monotonic expiry", () => {
    const f = fixture(), permit = f.guard.capture("openai")!;
    f.time(start, 60100); expect(permit.current()).toBe(false);
  });
  it.each([NaN, Infinity, start - 1])("bad/backward wall time %s fails closed", wall => {
    const f = fixture(), permit = f.guard.capture("openai")!;
    f.time(wall); expect(permit.current()).toBe(false);
  });
  it("backward monotonic time fails closed", () => {
    const f = fixture(), permit = f.guard.capture("openai")!;
    f.time(start, 99); expect(permit.current()).toBe(false);
  });
  it.each([
    { expiresAt: start + 7200000 }, { issuedAt: start + 1 }, { expiresAt: start },
    { protocol: "untrusted" }, { partners: ["openai", "openai"] }, { partners: ["unknown"] },
  ])("invalid enrollment is never usable: %j", patch => {
    const f = fixture([{ ...enrollment(), ...patch } as TestEnrollment]);
    expect(f.guard.capture("openai")).toBeNull();
  });
  it("overlapping enrollment fails closed instead of choosing a wider one", () => {
    expect(fixture([enrollment(), enrollment()]).guard.assess("openai").reason).toBe("invalid_enrollment");
  });
  it("config and consent objects are copied; mutation cannot widen or restore a ticket", () => {
    const e = enrollment(), f = fixture([e]), permit = f.guard.capture("openai")!;
    (e as any).expiresAt = start + 99999999;
    (f.context.choices!.appsFlyer as any).allowed = false;
    // Context mutation is not applied until update; runtime calls update on every
    // privacy notification and before any simulated action.
    f.update(); expect(permit.current()).toBe(false);
  });
  it("process disposal/relaunch cannot reuse an old permit or event queue", () => {
    const f = fixture(), permit = f.guard.capture("openai")!;
    f.guard.dispose(); expect(permit.current()).toBe(false);
    const next = fixture();
    expect(next.guard.diagnostics().simulatedChecks).toBe(0);
    expect(next.guard.capture("openai")?.current()).toBe(true);
    expect(permit.signal.aborted).toBe(true);
  });
  it("diagnostics contain only categories/counters and cannot claim SDK/provider receipt", () => {
    const f = fixture(); f.guard.simulate("openai");
    const serialized = JSON.stringify(f.guard.diagnostics());
    for (const value of ["user_SYNTHETIC", "synthetic-session", "a".repeat(64), "b".repeat(64)])
      expect(serialized).not.toContain(value);
    expect(f.guard.diagnostics()).toMatchObject({ sdkAttempts: 0, providerReceipt: "not_tested", persistence: "none" });
  });
  it("all existing advertising release locks remain hard false", () => {
    for (const [path, lock] of [
      ["./appsFlyerPolicy.ts", "APPSFLYER_RELEASE_VERIFIED"],
      ["./openaiAttribution.ts", "OPENAI_MEASUREMENT_RELEASE_VERIFIED"],
      ["./redditPolicy.ts", "REDDIT_MEASUREMENT_RELEASE_VERIFIED"],
      ["../../api-server/src/services/appsFlyerS2S.ts", "APPSFLYER_S2S_RELEASE_VERIFIED"],
    ]) {
      const url = new URL(path, import.meta.url);
      expect(readFileSync(url, "utf8")).toContain(`export const ${lock} = false`);
    }
  });
});

describe("actual identity resolver with synthetic source enrollment and secure-store boundary", () => {
  function identityFixture() {
    let marker: string | null = null;
    const hash = vi.fn(async (value: string) =>
      value === controlledIdentityInput("account", "user_SYNTHETIC") ? "a".repeat(64)
        : value === controlledIdentityInput("device", "d".repeat(64)) ? "b".repeat(64) : "c".repeat(64));
    const readDeviceProof = vi.fn(async () => "d".repeat(64) as string | null);
    const readLease = vi.fn(async () => marker);
    const writeLease = vi.fn(async (value: string) => { marker = value; });
    const d = { enrollments: [enrollment()], hash, readDeviceProof, readLease, writeLease };
    return { d, resolve: createControlledIdentityResolver(d), marker: (v: string | null) => { marker = v; } };
  }
  it("matches both account and provisioned device, commits consumed marker before returning", async () => {
    const f = identityFixture();
    expect(await f.resolve("user_SYNTHETIC", "synthetic-build")).toEqual({
      ownerDigest: "a".repeat(64), deviceDigest: "b".repeat(64),
    });
    expect(f.d.writeLease).toHaveBeenCalledWith("consumed");
    expect(f.d.readLease).toHaveBeenCalledTimes(2);
  });
  it("relaunch reusing the stored enrollment cannot automatically re-arm", async () => {
    const f = identityFixture();
    expect(await f.resolve("user_SYNTHETIC", "synthetic-build")).not.toBeNull();
    const nextProcess = createControlledIdentityResolver(f.d);
    expect(await nextProcess("user_SYNTHETIC", "synthetic-build")).toBeNull();
  });
  it("concurrent/remounted requests cannot both obtain the same one-process lease", async () => {
    const f = identityFixture();
    const values = await Promise.all([f.resolve("user_SYNTHETIC", "synthetic-build"),
      f.resolve("user_SYNTHETIC", "synthetic-build")]);
    expect(values.filter(Boolean)).toHaveLength(1);
  });
  it("another account/build never accesses the device proof or writes a lease", async () => {
    const f = identityFixture();
    expect(await f.resolve("user_OTHER", "synthetic-build")).toBeNull();
    expect(await f.resolve("user_SYNTHETIC", "other-build")).toBeNull();
    expect(f.d.readDeviceProof).not.toHaveBeenCalled(); expect(f.d.writeLease).not.toHaveBeenCalled();
  });
  it("a different device, missing proof or corrupted proof fails closed", async () => {
    for (const value of [null, "invalid", "e".repeat(64)]) {
      const f = identityFixture(); f.d.readDeviceProof.mockResolvedValue(value);
      expect(await f.resolve("user_SYNTHETIC", "synthetic-build")).toBeNull();
      expect(f.d.writeLease).not.toHaveBeenCalled();
    }
  });
  it.each(["unknown", "consumed", ""])("an existing %j lease marker fails closed", async marker => {
    const f = identityFixture(); f.marker(marker);
    expect(await f.resolve("user_SYNTHETIC", "synthetic-build")).toBeNull();
    expect(f.d.writeLease).not.toHaveBeenCalled();
  });
  it.each(["hash", "readDeviceProof", "readLease", "writeLease"] as const)(
    "%s failure resolves as blocked, with no usable identity", async stage => {
      const f = identityFixture(); f.d[stage].mockRejectedValue(new Error("synthetic-private-error"));
      expect(await f.resolve("user_SYNTHETIC", "synthetic-build")).toBeNull();
    });
  it("a write that does not persist is not a successful activation", async () => {
    const f = identityFixture(); f.d.writeLease.mockResolvedValue();
    expect(await f.resolve("user_SYNTHETIC", "synthetic-build")).toBeNull();
  });
});
