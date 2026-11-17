import { describe, expect, it, vi } from "vitest";
import { createPartnerServerBinding } from "../lib/partnerServerBinding";
import { APPSFLYER_CONSENT_VERSION } from "./appsFlyerPolicy";
import { REDDIT_APPSFLYER_CONSENT_VERSION } from "./redditAppsFlyerConsent";
const now = 1_800_000_000_000;
const choice = { owner: "user_SYNTHETIC", allowed: true, choiceAt: now - 1000,
  generation: "synthetic-grant-generation" };
const settle = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };
function fixture() {
  const state = { owner: "user_SYNTHETIC" as string | null, online: true, settled: true,
    snapshot: { appsFlyer: { ...choice, version: APPSFLYER_CONSENT_VERSION },
      redditAppsFlyer: { ...choice, version: REDDIT_APPSFLYER_CONSENT_VERSION } } };
  const token = vi.fn(async () => "synthetic-token");
  const post = vi.fn(async (..._args: any[]) => ({ status: "accepted" }));
  const make = () => createPartnerServerBinding({ now: () => now, state: () => state, token, post });
  return { state, token, post, make };
}
describe("independent post-relaunch bindings, synthetic requests only", () => {
  it.each(["openai", "reddit"] as const)("%s permission never grants the other", async partner => {
    const f = fixture();
    if (partner === "openai") f.state.snapshot.redditAppsFlyer.allowed = false;
    else f.state.snapshot.appsFlyer.allowed = false;
    const sync = f.make(); sync.reconcile(); await settle(); sync.reconcile(); await settle();
    expect(f.post).toHaveBeenCalledTimes(1); expect(f.post.mock.calls[0][0]).toBe(partner);
    expect(f.post.mock.calls[0][1]).not.toHaveProperty("uid");
    sync.dispose();
  });
  it("binds the SDK ID only with each separate grant; relaunch resumes without reading an SDK", async () => {
    const f = fixture(), first = f.make();
    first.reconcile({ uid: "1800000000000-1234567", installedAt: now - 2000, osVersion: "15" }); await settle();
    expect(f.post).toHaveBeenCalledTimes(2); first.dispose();
    f.post.mockClear(); const second = f.make(); second.reconcile(); await settle();
    expect(f.post).toHaveBeenCalledTimes(2);
    for (const [, body] of f.post.mock.calls) {
      expect(body).not.toHaveProperty("uid"); expect(body.choiceAt).toBe(choice.choiceAt);
    }
    second.dispose();
  });
  it.each(["declined", "offline", "unsettled", "owner-switch"] as const)("%s does not post a grant", async mode => {
    const f = fixture();
    if (mode === "declined") {
      f.state.snapshot.appsFlyer.allowed = false; f.state.snapshot.redditAppsFlyer.allowed = false;
    }
    if (mode === "offline") f.state.online = false;
    if (mode === "unsettled") f.state.settled = false;
    if (mode === "owner-switch") f.state.owner = "user_OTHER";
    const sync = f.make(); sync.reconcile(); await settle();
    expect(f.post).not.toHaveBeenCalled(); expect(f.token).not.toHaveBeenCalled(); sync.dispose();
  });
  it("withdrawal or account change while token waits cannot leak a stale grant", async () => {
    const f = fixture();
    let resolve!: (token: string) => void;
    f.token.mockImplementation(() => new Promise(r => { resolve = r; }));
    const sync = f.make(); sync.reconcile();
    f.state.snapshot.appsFlyer.allowed = false; f.state.owner = "user_OTHER";
    sync.reconcile(); resolve("synthetic-old-token"); await settle();
    expect(f.post).not.toHaveBeenCalled(); sync.dispose();
  });
  it("aborts both pending requests on account change and ignores late responses", async () => {
    const f = fixture(); f.post.mockImplementation(() => new Promise(() => {}));
    const sync = f.make(); sync.reconcile(); await settle();
    const signals = f.post.mock.calls.map(c => c[3] as AbortSignal);
    f.state.owner = "user_OTHER"; sync.reconcile();
    expect(signals).toHaveLength(2); expect(signals.every(s => s.aborted)).toBe(true);
    sync.dispose();
  });
  it("optional failures never reject normal app flow or spin a retry loop", async () => {
    const f = fixture(); f.post.mockRejectedValue(new Error("Synthetic unavailable"));
    const sync = f.make();
    expect(() => sync.reconcile()).not.toThrow(); await settle();
    expect(f.post).toHaveBeenCalledTimes(2); await settle();
    expect(f.post).toHaveBeenCalledTimes(2); sync.dispose();
  });
  it("one bounded post-install refresh uses no SDK and rechecks withdrawals at timer time", async () => {
    vi.useFakeTimers();
    try {
      const f = fixture(), sync = f.make();
      sync.reconcile({ uid: "1800000000000-1234567", installedAt: now - 2000, osVersion: "15" });
      await settle(); expect(f.post).toHaveBeenCalledTimes(2);
      f.state.snapshot.redditAppsFlyer.allowed = false;
      await vi.advanceTimersByTimeAsync(65_000);
      expect(f.post).toHaveBeenCalledTimes(3);
      expect(f.post.mock.calls[2][0]).toBe("openai");
      expect(f.post.mock.calls[2][1]).not.toHaveProperty("uid");
      await vi.advanceTimersByTimeAsync(10 * 60_000);
      expect(f.post).toHaveBeenCalledTimes(3); sync.dispose();
    } finally { vi.useRealTimers(); }
  });
});
