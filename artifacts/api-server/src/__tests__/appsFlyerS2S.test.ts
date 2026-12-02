import { describe, expect, it, vi } from "vitest";
import { appsFlyerStore, createAppsFlyerMeasurement, type AppsFlyerBoundary } from "../services/appsFlyerPreparation";
import { createAppsFlyerS2SSender, disabledAppsFlyerS2SSender, partnerBlockList,
  APPSFLYER_S2S_RELEASE_VERIFIED } from "../services/appsFlyerS2S";
import { AF_INPUT, AF_NOW, AF_OWNER, transactionFixture } from "./fixtures/appsFlyerTransactionFixture";
import type { Receipt } from "../services/openaiMeasurement";
const DAY = 86400_000;

function fixture(partner: "openai" | "reddit" = "openai") {
  const f = transactionFixture();
  let now = AF_NOW;
  const b: AppsFlyerBoundary = { ...f.boundary,
    ...appsFlyerStore(f.pool.asPool(), partner === "reddit" ? "reddit" : undefined),
    now: () => now, delivery: "s2s", purpose: partner === "reddit" ? "reddit" : undefined };
  b.verifiedInstall = vi.fn(async () => { throw new Error("No premium proof lookup"); });
  const input = { ...AF_INPUT, choiceAt: AF_NOW - 1000, installedAt: AF_NOW - 1500, osVersion: "15",
    consentVersion: partner === "reddit" ? "appsflyer-reddit-android-v1" : AF_INPUT.consentVersion };
  const make = () => createAppsFlyerMeasurement(b);
  const confirm = () => make().confirm(AF_OWNER, input, () => true, new AbortController().signal);
  const flush = () => make().flush(AF_OWNER, () => true, new AbortController().signal);
  const receipt = (delta: Partial<Receipt> = {}): Receipt => ({
    id: "synthetic", app_id: "appSYNTHETIC", app_user_id: AF_OWNER,
    type: "INITIAL_PURCHASE", environment: "PRODUCTION", store: "PLAY_STORE",
    product_id: "summit_ready_premium_monthly:monthly-base", transaction_id: "synthetic-payment",
    purchased_at_ms: now, event_timestamp_ms: now, period_type: "NORMAL",
    price_in_purchased_currency: 4.99, currency: "GBP", ...delta,
  });
  const bind = async () => { await confirm(); now += 61_000; await flush(); };
  return { ...f, b, input, make, confirm, flush, receipt, bind,
    now: () => now, advance: (ms: number) => { now += ms; } };
}

describe.each(["openai", "reddit"] as const)("%s S2S actual services/store, synthetic wire/provider", partner => {
  it("accepts a real earlier choice, not a backdated late grant, for new registration only", async () => {
    const early = fixture(partner);
    const createdAt = AF_NOW - 500;
    early.b.userCreatedAt = async () => createdAt;
    early.input.choiceAt = createdAt - 500; // Choice before synthetic account creation.
    await early.bind();
    expect(early.send.mock.calls.map(c => c[1].name)).toEqual(["sr_registration"]);
    expect(early.send.mock.calls[0][1].at).toBe(createdAt);
    const late = fixture(partner);
    late.b.userCreatedAt = async () => createdAt;
    late.input.choiceAt = createdAt + 1; // Even 1 ms late must not replay signup.
    await late.bind();
    expect(late.send).not.toHaveBeenCalled();
  });
  it("binds once, waits for install processing, and pays on day eight WITHOUT a new client confirmation", async () => {
    const f = fixture(partner);
    expect(await f.confirm()).toBe("accepted"); expect(f.send).not.toHaveBeenCalled();
    f.advance(61_000); await f.flush();
    f.advance(8 * DAY);
    const paid = f.receipt();
    expect(await f.make().receipt(AF_OWNER, paid, true)).toBe("accepted");
    // Simulates receipt handler's post-COMMIT flush, NOT a phone callback.
    await f.make().flush(AF_OWNER, () => true, new AbortController().signal);
    await f.make().receipt(AF_OWNER, paid, true); await f.flush();
    expect(f.send.mock.calls.map(c => c[1].name)).toEqual(["sr_registration", "sr_first_paid"]);
    expect(f.send.mock.calls[1][1].at).toBe(paid.purchased_at_ms);
    expect(f.b.verifiedInstall).not.toHaveBeenCalled();
    expect(f.pool.rows.get("user_OTHER")).toEqual(f.other);
  });
  it("relaunch confirms only an already-bound exact grant; it never needs the native queue", async () => {
    const f = fixture(partner); await f.bind(); f.advance(8 * DAY);
    const { uid: _uid, installedAt: _at, osVersion: _os, ...resume } = f.input;
    expect(await f.make().confirm(AF_OWNER, resume, () => true, new AbortController().signal)).toBe("accepted");
    expect(await f.make().confirm(AF_OWNER, { ...resume, generation: "different-synthetic-generation" },
      () => true, new AbortController().signal)).toBe("denied");
    expect(f.send).toHaveBeenCalledTimes(1);
  });
  it("trial-to-paid after thirty days survives process replacement; duplicate and reordered receipts never repeat payment", async () => {
    const f = fixture(partner); await f.bind();
    expect(await f.make().receipt(AF_OWNER, f.receipt({ period_type: "TRIAL",
      price_in_purchased_currency: 0 }), true)).toBe("ignored");
    f.advance(30 * DAY);
    const conversion = f.receipt({ type: "RENEWAL", is_trial_conversion: true });
    expect(await f.make().receipt(AF_OWNER, conversion, true)).toBe("accepted"); await f.flush();
    for (const r of [conversion, f.receipt({ transaction_id: "another", type: "RENEWAL" }),
      f.receipt({ transaction_id: "reordered-initial" })]) {
      expect(await f.make().receipt(AF_OWNER, r, true)).toBe("ignored");
    }
    await f.flush();
    expect(f.send.mock.calls.filter(c => c[1].name === "sr_first_paid")).toHaveLength(1);
  });
  it.each([
    { type: "RENEWAL" }, { type: "RESTORE" }, { type: "TRANSFER" },
    { period_type: "TRIAL" }, { environment: "SANDBOX" }, { store: "APP_STORE" },
    { price_in_purchased_currency: 0 }, { is_family_share: true },
    { app_id: "wrong" }, { product_id: "other" }, { aliases: ["user_OTHER"] },
    { offer_code: "complimentary" },
  ])("does not count non-paid/acquisition fact %j", async delta => {
    const f = fixture(partner); await f.bind();
    expect(await f.make().receipt(AF_OWNER, f.receipt(delta), true)).toBe("ignored");
    await f.flush(); expect(f.send).toHaveBeenCalledTimes(1);
  });
  it("never replays pre-consent registration; a fresh post-consent first payment stays eligible", async () => {
    const f = fixture(partner); f.input.choiceAt = AF_NOW;
    await f.bind(); expect(f.send).not.toHaveBeenCalled();
    expect(await f.make().receipt(AF_OWNER, f.receipt(), true)).toBe("accepted");
    await f.flush(); expect(f.send.mock.calls.map(c => c[1].name)).toEqual(["sr_first_paid"]);
  });
  it("returning login never becomes a new acquisition", async () => {
    const f = fixture(partner); f.b.userCreatedAt = async () => AF_NOW - 30 * DAY;
    await f.bind(); await f.make().receipt(AF_OWNER, f.receipt(), true); await f.flush();
    expect(f.send).not.toHaveBeenCalled();
  });
  it("other partner's grant, invalid/future consent, or another owner cannot bind the device", async () => {
    const f = fixture(partner); await f.bind();
    for (const input of [
      { ...f.input, consentVersion: partner === "openai" ? "appsflyer-reddit-android-v1" : AF_INPUT.consentVersion },
      { ...f.input, choiceAt: f.now() + 1 }, { ...f.input, choiceAt: NaN },
    ]) expect(await f.make().confirm(AF_OWNER, input, () => true, new AbortController().signal)).toBe("denied");
    expect(await f.make().confirm("user_OTHER", f.input, () => true,
      new AbortController().signal)).toBe("denied");
    expect(f.send).toHaveBeenCalledTimes(1);
  });
  it("queued payment is suppressed by an uploaded offline withdrawal; stale grants cannot revive it", async () => {
    const f = fixture(partner); await f.bind(); f.advance(8 * DAY);
    await f.make().receipt(AF_OWNER, f.receipt(), true);
    const choiceAt = AF_NOW + DAY;
    expect(await f.make().confirm(AF_OWNER, { ...f.input, allowed: false, choiceAt,
      generation: "synthetic-offline-withdrawal" }, () => true, new AbortController().signal)).toBe("withdrawn");
    await f.flush(); await f.confirm();
    expect(f.send).toHaveBeenCalledTimes(1);
  });
  it.each(["refund", "deletion", "switch"])("%s before dispatch prevents a pending payment", async mode => {
    const f = fixture(partner); await f.bind(); await f.make().receipt(AF_OWNER, f.receipt(), true);
    if (mode === "refund") await f.make().receipt(AF_OWNER, f.receipt({ type: "REFUND" }), true);
    if (mode === "deletion") {
      f.deleteOwner(); await expect(f.flush()).rejects.toThrow();
    } else await f.make().flush(AF_OWNER, () => mode !== "switch", new AbortController().signal);
    expect(f.send).toHaveBeenCalledTimes(1);
  });
  it("no provider call before acknowledged commit; uncertain dispatch is never replayed", async () => {
    const f = fixture(partner); await f.bind(); await f.make().receipt(AF_OWNER, f.receipt(), true);
    f.pool.failCommit = "rollback";
    await expect(f.flush()).rejects.toThrow(); expect(f.send).toHaveBeenCalledTimes(1);
    f.send.mockRejectedValueOnce(new Error("Synthetic lost provider acknowledgement"));
    expect(await f.flush()).toBe("unavailable"); await f.flush();
    expect(f.send).toHaveBeenCalledTimes(2);
  });
  it("uncertain COMMIT persists the attempted marker but never dispatches or replays it", async () => {
    const f = fixture(partner); await f.bind(); await f.make().receipt(AF_OWNER, f.receipt(), true);
    f.pool.failCommit = "uncertain";
    await expect(f.flush()).rejects.toThrow(); await f.flush();
    expect(f.send).toHaveBeenCalledTimes(1);
  });
  it("concurrent receipt/flush attempts cannot dispatch a payment twice", async () => {
    const f = fixture(partner); await f.bind();
    await Promise.allSettled(Array.from({ length: 16 }, () =>
      f.make().receipt(AF_OWNER, f.receipt(), true)));
    await Promise.allSettled(Array.from({ length: 16 }, () => f.flush()));
    await f.flush();
    expect(f.send.mock.calls.filter(c => c[1].name === "sr_first_paid")).toHaveLength(1);
  });
  it("legacy consent state is not silently promoted into the new S2S delivery path", async () => {
    const f = fixture(partner); await f.bind();
    const envelope = f.pool.rows.get(AF_OWNER)! as any;
    const s = partner === "reddit" ? envelope.reddit : envelope.appsFlyer;
    delete s.s2sConsentVersion;
    await f.flush(); expect(await f.make().receipt(AF_OWNER, f.receipt(), true)).toBe("ignored");
    const { uid: _uid, installedAt: _at, osVersion: _os, ...resume } = f.input;
    expect(await f.make().confirm(AF_OWNER, resume, () => true, new AbortController().signal)).toBe("unattributed");
    expect(f.send).toHaveBeenCalledTimes(1);
  });
  it("does not flush an imported pending fact from before this purpose's consent", async () => {
    const f = fixture(partner); await f.bind();
    const envelope = f.pool.rows.get(AF_OWNER)! as any;
    const s = partner === "reddit" ? envelope.reddit : envelope.appsFlyer;
    s.events.push({ id: "b".repeat(64), name: "sr_first_paid", at: f.input.choiceAt - 1,
      status: "pending", revenue: "4.99", currency: "GBP", product: "synthetic-product" });
    await f.flush(); expect(f.send).toHaveBeenCalledTimes(1);
  });
  it("withdrawal winning between reservation and dispatch is reread after commit", async () => {
    const f = fixture(partner); await f.bind(); await f.make().receipt(AF_OWNER, f.receipt(), true);
    f.pool.afterNextCommit = async () => {
      await f.make().confirm(AF_OWNER, { ...f.input, allowed: false,
        generation: "synthetic-withdrawal-after-reserve", choiceAt: f.now() },
      () => true, new AbortController().signal);
    };
    expect(await f.flush()).toBe("denied"); expect(f.send).toHaveBeenCalledTimes(1);
  });
  it("does not send an old event that AppsFlyer would silently date as arrival", async () => {
    const f = fixture(partner); await f.bind(); await f.make().receipt(AF_OWNER, f.receipt(), true);
    f.advance(2 * DAY); await f.flush();
    expect(f.send).toHaveBeenCalledTimes(1);
  });
});

describe("S2S HTTP preparation, no external requests", () => {
    const config = { enabled: true, app: "uk.summitready.app",
    integrations: ["openai_int", "reddit_int", "synthetic_other_int"],
    inventoryExpiresAt: AF_NOW + DAY, allowanceExpiresAt: AF_NOW + DAY, key: "synthetic-not-a-key" };
  it("keeps source off and blocks missing/expired/mismatched partner configuration", () => {
    expect(APPSFLYER_S2S_RELEASE_VERIFIED).toBe(false);
    expect(partnerBlockList("openai", config, AF_NOW)).toEqual(["reddit_int", "synthetic_other_int"]);
    expect(partnerBlockList("reddit", config, AF_NOW)).toEqual(["openai_int", "synthetic_other_int"]);
    for (const patch of [{ integrations: [] }, { inventoryExpiresAt: AF_NOW },
      { allowanceExpiresAt: AF_NOW }, { app: "wrong" }, { enabled: false },
      { integrations: ["all"] }, { integrations: ["openai_int", "openai_int"] }])
      expect(partnerBlockList("openai", { ...config, ...patch }, AF_NOW)).toBeNull();
  });
  it.each(["openai", "reddit"] as const)("scopes %s DTO/redirects and does not promote hints to verified acquisition", async partner => {
    const post = vi.fn(async () => ({ status: 200 }));
    const send = createAppsFlyerS2SSender(partner, { now: () => AF_NOW, config: () => config, post });
    await send(AF_INPUT.uid, { id: "a".repeat(64), name: "sr_first_paid", at: AF_NOW,
      status: "attempted", revenue: "4.99", currency: "GBP", product: "synthetic-product", osVersion: "15" },
    new AbortController().signal);
    const [url, init] = post.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api3.appsflyer.com/inappevent/uk.summitready.app");
    expect(init.redirect).toBe("error");
    const body = JSON.parse(init.body as string);
    expect(body.sharing_filter).not.toContain(partner === "openai" ? "openai_int" : "reddit_int");
    expect(body.sharing_filter).toContain(partner === "openai" ? "reddit_int" : "openai_int");
    expect(body.eventName).toBe(partner === "openai" ? "sr_first_paid" : "sr_reddit_first_paid");
    expect(body.eventTime).toBe(new Date(AF_NOW).toISOString().replace("T", " ").replace("Z", ""));
    expect(body).not.toHaveProperty("advertising_id"); expect(body).not.toHaveProperty("customer_user_id");
    expect(body).not.toHaveProperty("media_source"); expect(body).not.toHaveProperty("ip");
  });
  it("source-disabled sender cannot call fetch or read a key even when called accidentally", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Must not call"));
    try {
      await expect(disabledAppsFlyerS2SSender("openai")(AF_INPUT.uid,
        { id: "a".repeat(64), name: "sr_registration", at: AF_NOW, status: "attempted" },
        new AbortController().signal)).rejects.toThrow("unavailable");
      expect(spy).not.toHaveBeenCalled();
    } finally { spy.mockRestore(); }
  });
});
