import { describe, it, expect, vi } from "vitest";
import { partnerChoicesForOwner, partnerChoiceCurrent } from "./partnerMeasurementChoices";
import { createPartnerWithdrawalSync } from "../lib/partnerMeasurementWithdrawal";
const now = 1_800_000_000_000;
const choice = (partner: "openai" | "reddit", allowed = false) => ({
  owner: "user_A", allowed, generation: `synthetic-${partner}-generation`,
  version: partner === "openai" ? "appsflyer-openai-android-v1" : "appsflyer-reddit-android-v1",
  choiceAt: now - 8 * 86400_000,
});
const tick = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };
function fixture() {
  const state = { owner: "user_A" as string | null, online: true, settled: true,
    snapshot: { appsFlyer: choice("openai"), redditAppsFlyer: choice("reddit") } };
  const token = vi.fn(async () => "synthetic-request-token");
  const post = vi.fn(async (_partner: string, _input: unknown, _token: string, _signal: AbortSignal) =>
    ({ status: "withdrawn" }));
  const sync = createPartnerWithdrawalSync({ now: () => now, state: () => state, token, post });
  return { state, token, post, sync };
}
describe("actual partner choice fence and denial-only synchronizer; synthetic HTTP boundary", () => {
  it("reproduces the old identity bug; validated copied choice now stays current", () => {
    const input = { appsFlyer: choice("openai", true) };
    const selected = partnerChoicesForOwner(input, "user_A", now).openai!;
    expect(selected).not.toBe(input.appsFlyer); // historical === fence was ALWAYS false
    expect(partnerChoiceCurrent(input, "user_A", "openai", selected, now)).toBe(true);
    expect(partnerChoiceCurrent(input, "user_A", "reddit", selected, now)).toBe(false);
    for (const delta of [{ allowed: false }, { generation: "another-generation" },
      { choiceAt: now }, { owner: "user_B" }, { version: "wrong" }]) {
      expect(partnerChoiceCurrent({ appsFlyer: { ...input.appsFlyer, ...delta } },
        "user_A", "openai", selected, now)).toBe(false);
    }
    expect(partnerChoiceCurrent(input, "user_B", "openai", selected, now)).toBe(false);
  });
  it("syncs both explicit withdrawals independently, original times/generations, no IDs or grants", async () => {
    const f = fixture(); f.sync.reconcile(); await tick();
    expect(f.post).toHaveBeenCalledTimes(2);
    expect(f.post.mock.calls.map(c => c[0])).toEqual(["openai", "reddit"]);
    for (const [partner, body] of f.post.mock.calls) {
      const c = choice(partner as "openai" | "reddit");
      expect(body).toEqual({ allowed: false, choiceAt: c.choiceAt, generation: c.generation,
        consentVersion: partner === "openai" ? c.version : "reddit-android-v1" });
      expect(JSON.stringify(body)).not.toMatch(/uid|install|event|revenue|user_A/);
    }
    f.sync.reconcile(); await tick(); expect(f.post).toHaveBeenCalledTimes(2);
  });
  it.each(["openai", "reddit"] as const)("a %s grant is never sent or widened by denial sync", async partner => {
    const f = fixture();
    if (partner === "openai") f.state.snapshot.appsFlyer = choice(partner, true);
    else f.state.snapshot.redditAppsFlyer = choice(partner, true);
    f.sync.reconcile(); await tick();
    expect(f.post).toHaveBeenCalledTimes(1);
    expect(f.post.mock.calls[0][0]).toBe(partner === "openai" ? "reddit" : "openai");
  });
  it.each(["offline", "unsettled", "logout", "other-account"] as const)("%s performs zero token/network work", async mode => {
    const f = fixture();
    if (mode === "offline") f.state.online = false;
    if (mode === "unsettled") f.state.settled = false;
    if (mode === "logout") f.state.owner = null;
    if (mode === "other-account") f.state.owner = "user_B";
    f.sync.reconcile(); await tick(); expect(f.token).not.toHaveBeenCalled(); expect(f.post).not.toHaveBeenCalled();
  });
  it("offline denials sync on reconnect without redating and without a retry loop", async () => {
    const f = fixture(); f.state.online = false; f.sync.reconcile();
    f.state.online = true; f.post.mockRejectedValue(new Error("synthetic private detail"));
    f.sync.reconcile(); await tick(); expect(f.post).toHaveBeenCalledTimes(2);
    await tick(); expect(f.post).toHaveBeenCalledTimes(2);
    f.post.mockResolvedValue({ status: "withdrawn" }); f.sync.reconcile(); await tick();
    expect(f.post).toHaveBeenCalledTimes(4);
    expect((f.post.mock.calls[3][1] as any).choiceAt).toBe(choice("reddit").choiceAt);
  });
  it("does not acknowledge disabled/denied/unavailable server responses", async () => {
    const f = fixture(); f.post.mockResolvedValue({ status: "denied" });
    f.sync.reconcile(); await tick(); f.sync.reconcile(); await tick();
    expect(f.post).toHaveBeenCalledTimes(4);
  });
  it("deduplicates simultaneous reconciles while token resolution is pending", async () => {
    const f = fixture(); let resolve!: (value: string) => void;
    const waiting = new Promise<string>(r => { resolve = r; });
    f.token.mockImplementation(() => waiting);
    for (let i = 0; i < 32; i++) f.sync.reconcile();
    expect(f.token).toHaveBeenCalledTimes(2); expect(f.post).not.toHaveBeenCalled();
    resolve("synthetic-request-token"); await tick(); expect(f.post).toHaveBeenCalledTimes(2);
  });
  it.each(["account", "regrant", "dispose"] as const)("%s while acquiring token prevents stale dispatch", async mode => {
    const f = fixture(); let resolve!: (value: string) => void;
    f.token.mockImplementation(() => new Promise<string>(r => { resolve = r; }));
    f.state.snapshot.redditAppsFlyer.allowed = true;
    f.sync.reconcile();
    if (mode === "account") f.state.owner = "user_B";
    if (mode === "regrant") f.state.snapshot.appsFlyer.allowed = true;
    if (mode === "dispose") f.sync.dispose();
    f.sync.reconcile(); resolve("synthetic-request-token"); await tick();
    expect(f.post).not.toHaveBeenCalled();
  });
  it("aborts in-flight work on account switch and teardown; response cannot acknowledge stale owner", async () => {
    const f = fixture(); let finish!: (value: { status: string }) => void;
    const waiting = new Promise<{ status: string }>(r => { finish = r; });
    f.post.mockImplementation(() => waiting); f.sync.reconcile(); await tick();
    const signals = f.post.mock.calls.map(c => c[3]);
    f.state.owner = "user_B"; f.sync.reconcile();
    expect(signals.every(s => s.aborted)).toBe(true);
    finish({ status: "withdrawn" }); await tick();
    f.post.mockImplementation(() => new Promise(() => {}));
    f.state.owner = "user_A"; f.sync.reconcile(); await tick();
    expect(f.post).toHaveBeenCalledTimes(4);
    f.sync.dispose(); expect(f.post.mock.calls.every(c => c[3].aborted)).toBe(true);
  });
});
