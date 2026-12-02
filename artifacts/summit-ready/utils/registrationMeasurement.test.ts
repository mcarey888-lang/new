import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const f = vi.hoisted(() => ({
  store: new Map<string, string>(), uuid: 0,
  sdk: { setConsent: vi.fn(async () => {}), setAnalyticsCollectionEnabled: vi.fn(async () => {}),
    resetAnalyticsData: vi.fn(async () => {}), logEvent: vi.fn() },
  write: vi.fn(async (_key: string, _value: string) => {}),
}));
vi.mock("react-native", () => ({ Platform: { OS: "android" } }));
vi.mock("expo-constants", () => ({ default: { executionEnvironment: "standalone" } }));
vi.mock("expo-crypto", () => ({ randomUUID: () => `synthetic-generation-${++f.uuid}` }));
vi.mock("@react-native-firebase/analytics", () => ({ default: () => f.sdk }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: {
  getItem: async (key: string) => f.store.get(key) ?? null,
  setItem: async (key: string, value: string) => { await f.write(key, value); f.store.set(key, value); },
  removeItem: async (key: string) => { f.store.delete(key); },
  multiRemove: async (keys: string[]) => { keys.forEach(key => f.store.delete(key)); },
} }));
const NOW = 1_800_000_000_000;
const KEY = "summitready_privacy_choice_v1";
async function boot() {
  const privacy = await import("../lib/privacy");
  const registration = await import("../lib/registrationMeasurement");
  await privacy.privacyReady;
  privacy.setUsageAnalyticsOwner(null);
  registration.setRegistrationMeasurementOwner(null);
  const activate = (owner = "user_new", session = "session-new") => {
    privacy.setUsageAnalyticsOwner(owner, session);
    registration.setRegistrationMeasurementOwner(owner, session);
  };
  return { privacy, registration, activate };
}
beforeEach(() => {
  vi.resetModules(); vi.clearAllMocks(); f.store.clear(); f.uuid = 0;
  vi.spyOn(Date, "now").mockReturnValue(NOW);
  f.sdk.setConsent.mockReset().mockResolvedValue(undefined);
  f.write.mockReset().mockResolvedValue(undefined);
  vi.stubGlobal("fetch", vi.fn(() => { throw new Error("No live events"); }));
});
afterEach(() => { expect(fetch).not.toHaveBeenCalled(); expect(f.sdk.logEvent).not.toHaveBeenCalled();
  vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

describe("pre-registration partner choice: real privacy/storage handoff, synthetic auth/native", () => {
  it.each([[true, false], [false, true], [true, true], [false, false]])(
    "binds independently, preserving actual earlier choice timestamp: ChatGPT %s Reddit %s", async (openai, reddit) => {
      const { privacy, registration: r, activate } = await boot();
      r.chooseRegistrationMeasurement(openai, reddit);
      const selected = r.registrationMeasurementSnapshot()!;
      const complete = r.prepareRegistrationMeasurement();
      expect(f.store.size).toBe(0); // No anonymous partner grant/profile persisted.
      vi.mocked(Date.now).mockReturnValue(NOW + 1000); // Account created AFTER choice.
      activate();
      expect(await complete("sign_up", "session-new")).toBe(true);
      const saved = privacy.privacySnapshot()!;
      expect(saved.appsFlyer).toMatchObject({ allowed: openai, owner: "user_new", choiceAt: NOW,
        generation: selected.generation, version: "appsflyer-openai-android-v1" });
      expect(saved.redditAppsFlyer).toMatchObject({ allowed: reddit, owner: "user_new", choiceAt: NOW,
        version: "appsflyer-reddit-android-v1" });
      expect(saved.analytics).toBe(false);
      expect(saved.openai).toBe(false); expect(saved.advertising).toBe(false);
      expect(JSON.parse(f.store.get(KEY)!)).toEqual(saved);
      expect(await complete("sign_up", "session-new")).toBe(false);
    });
  it("supports finalize-before-bridge ordering without losing its own exact session", async () => {
    const { registration: r, activate } = await boot();
    r.chooseRegistrationMeasurement(true, false);
    const event = r.prepareRegistrationMeasurement()("sign_up", "session-new");
    activate();
    expect(await event).toBe(true);
  });
  it.each(["skip", "login", "missing-session", "wrong-session", "switch", "switch-back", "later-choice",
    "expired", "clock-back", "withdraw", "later-usage-grant"] as const)("rejects %s, not a new acquisition", async scenario => {
    const { privacy, registration: r, activate } = await boot();
    if (scenario !== "skip") r.chooseRegistrationMeasurement(true, false);
    const complete = r.prepareRegistrationMeasurement();
    if (scenario === "later-choice") r.chooseRegistrationMeasurement(false, true);
    if (scenario === "withdraw") r.clearRegistrationMeasurement();
    if (scenario === "later-usage-grant") await privacy.saveUsagePrivacyChoice(true);
    if (scenario === "expired") vi.mocked(Date.now).mockReturnValue(NOW + 30 * 60_000 + 1);
    if (scenario === "clock-back") vi.mocked(Date.now).mockReturnValue(NOW - 1);
    if (scenario === "switch" || scenario === "switch-back") activate("user_other", "session-other");
    if (scenario !== "switch") activate("user_new", scenario === "wrong-session" ? "session-wrong" : "session-new");
    const result = await complete(scenario === "login" ? "login" : "sign_up",
      scenario === "missing-session" ? null : "session-new");
    expect(result).toBe(false);
    expect(privacy.privacySnapshot()?.appsFlyer?.allowed).not.toBe(true);
  });
  it("cancelled/failed or abandoned attempts cannot pass the choice into another attempt", async () => {
    const { registration: r, activate, privacy } = await boot();
    r.chooseRegistrationMeasurement(true, true);
    r.prepareRegistrationMeasurement(); // Auth cancelled/failed: never complete.
    const next = r.prepareRegistrationMeasurement();
    activate();
    expect(await next("sign_up", "session-new")).toBe(false);
    expect(privacy.privacySnapshot()).toBeNull();
  });
  it("does not restore a process-local abandoned choice after relaunch", async () => {
    const { registration: r } = await boot();
    r.chooseRegistrationMeasurement(true, false);
    vi.resetModules();
    const next = await boot();
    next.activate();
    expect(await next.registration.prepareRegistrationMeasurement()("sign_up", "session-new")).toBe(false);
  });
  it("existing signed-in accounts cannot arm a registration grant", async () => {
    const { registration: r, activate } = await boot();
    activate();
    r.chooseRegistrationMeasurement(true, true);
    expect(r.registrationMeasurementSnapshot()).toBeNull();
  });
  it("retains Firebase's separate choice and denies legacy direct reporting", async () => {
    const { privacy, registration: r, activate } = await boot();
    await privacy.saveUsagePrivacyChoice(true);
    r.chooseRegistrationMeasurement(true, false);
    const complete = r.prepareRegistrationMeasurement();
    activate();
    expect(await complete("sign_up", "session-new")).toBe(true);
    expect(privacy.privacySnapshot()?.analytics).toBe(true);
    expect(privacy.privacySnapshot()?.redditAppsFlyer?.allowed).toBe(false);
    expect(privacy.privacySnapshot()?.openai).toBe(false);
    const consent = f.sdk.setConsent.mock.calls.at(-1)?.[0] as any;
    expect(consent).toMatchObject({ ad_storage: false, ad_user_data: false, ad_personalization: false });
  });
  it("a normal settings withdrawal while adoption is pending wins in memory and storage", async () => {
    const { privacy, registration: r, activate } = await boot();
    r.chooseRegistrationMeasurement(true, true);
    const complete = r.prepareRegistrationMeasurement();
    activate();
    let unblock!: () => void;
    f.sdk.setConsent.mockImplementationOnce(() => new Promise<void>(resolve => { unblock = resolve; }));
    const adoption = complete("sign_up", "session-new");
    await vi.waitFor(() => expect(unblock).toBeTypeOf("function"));
    const withdrawal = privacy.savePrivacyChoice(false, false, false, "user_new", false, false);
    unblock();
    await Promise.all([adoption, withdrawal]);
    expect(privacy.privacyChoiceSettled()).toBe(true);
    expect(privacy.privacySnapshot()?.appsFlyer?.allowed).toBe(false);
    expect(JSON.parse(f.store.get(KEY)!).appsFlyer.allowed).toBe(false);
  });
  it("a storage failure denies optional measurement without rejecting authentication", async () => {
    const { privacy, registration: r, activate } = await boot();
    r.chooseRegistrationMeasurement(true, false);
    const complete = r.prepareRegistrationMeasurement();
    activate(); f.write.mockRejectedValueOnce(new Error("synthetic storage failure"));
    expect(await complete("sign_up", "session-new")).toBe(false);
    expect(privacy.privacySnapshot()?.appsFlyer?.allowed).toBe(false);
    expect(privacy.privacyChoiceSettled()).toBe(true);
    expect(f.store.has(KEY)).toBe(false);
  });
  it.each(["withdraw", "switch"] as const)("a pending storage write cannot resurrect a grant after %s", async change => {
    const { privacy, registration: r, activate } = await boot();
    r.chooseRegistrationMeasurement(true, true);
    const complete = r.prepareRegistrationMeasurement();
    activate();
    let unblock!: () => void;
    f.write.mockImplementationOnce(() => new Promise<void>(resolve => { unblock = resolve; }));
    const adoption = complete("sign_up", "session-new");
    await vi.waitFor(() => expect(unblock).toBeTypeOf("function"));
    const withdrawal = change === "withdraw"
      ? privacy.savePrivacyChoice(false, false, false, "user_new", false, false)
      : Promise.resolve();
    if (change === "switch") activate("user_other", "session-other");
    unblock();
    await Promise.all([adoption, withdrawal]);
    if (change === "switch") activate();
    expect(privacy.privacySnapshot()?.appsFlyer?.allowed).toBe(false);
    const stored = f.store.get(KEY);
    expect(stored ? JSON.parse(stored).appsFlyer.allowed : false).toBe(false);
  });
  it("does not wait forever or replay after an unmatched bridge timeout", async () => {
    vi.useFakeTimers();
    const { registration: r, activate, privacy } = await boot();
    r.chooseRegistrationMeasurement(true, false);
    const event = r.prepareRegistrationMeasurement()("sign_up", "session-new");
    await vi.advanceTimersByTimeAsync(5000);
    expect(await event).toBe(false);
    activate(); expect(privacy.privacySnapshot()).toBeNull();
  });
});
