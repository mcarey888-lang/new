import { describe, expect, it } from "vitest";
import { appsFlyerStore, createAppsFlyerMeasurement, type AppsFlyerBoundary } from "../services/appsFlyerPreparation";
import { createRedditMeasurement, REDDIT_CONSENT_VERSION } from "../services/redditMeasurement";
import { AF_INPUT, AF_NOW, AF_OWNER, transactionFixture } from "./fixtures/appsFlyerTransactionFixture";
import type { Receipt } from "../services/openaiMeasurement";
const DAY = 86400_000;

/** Actual service + actual PostgreSQL store, synthetic pg wire/identity/proof/
 * sender only. This does NOT establish any real resolver, API entitlement,
 * native queue safety, provider receipt or device behavior. */
function fixture(partner: "openai" | "reddit") {
  const f = transactionFixture();
  let now = AF_NOW;
  const boundary: AppsFlyerBoundary = { ...f.boundary,
    ...appsFlyerStore(f.pool.asPool(), partner === "reddit" ? "reddit" : undefined),
    now: () => now };
  const make = () => partner === "openai" ? createAppsFlyerMeasurement(boundary)
    : createRedditMeasurement({ ...boundary, verifiedInstall: async (owner, uid) => ({
      owner, uid, app: "uk.summitready.app", mediaSource: "reddit_int", firstInstall: true,
      reengagement: false, installedAt: AF_NOW - 1000, verifiedAt: now,
      originalAdReference: "synthetic-verified-reference",
    }) });
  const input = { ...AF_INPUT, consentVersion: partner === "reddit" ? REDDIT_CONSENT_VERSION : AF_INPUT.consentVersion };
  const confirm = (service = make()) => service.confirm(AF_OWNER, input, () => true, new AbortController().signal);
  const receipt = (delta: Partial<Receipt> = {}): Receipt => ({
    id: "synthetic", app_id: "appSYNTHETIC", app_user_id: AF_OWNER,
    type: "INITIAL_PURCHASE", environment: "PRODUCTION", store: "PLAY_STORE",
    product_id: "summit_ready_premium_monthly:monthly-base", transaction_id: "synthetic-first-payment",
    purchased_at_ms: now, event_timestamp_ms: now, period_type: "NORMAL",
    price_in_purchased_currency: 4.99, currency: "GBP", ...delta,
  });
  return { ...f, make, input, confirm, receipt, boundary, advance: (days: number) => { now += days * DAY; } };
}
describe.each(["openai", "reddit"] as const)("%s committed later-payment lifecycle; no real attribution/delivery", partner => {
  it("preserves day-eight payment across service recreation without duplicate install/registration/payment", async () => {
    const f = fixture(partner); await f.confirm(); f.advance(8);
    const later = f.make(); // disposable process-state replacement, same committed store
    const paid = f.receipt();
    expect(await later.receipt(AF_OWNER, paid, true)).toBe("accepted");
    for (let i = 0; i < 3; i++) await f.make().receipt(AF_OWNER, paid, true);
    expect(f.send.mock.calls.map(c => c[1].name)).toEqual(["sr_registration"]);
    // Exact unresolved boundary: receipt alone CANNOT deliver; it still needs
    // this synthetic confirmation. This line is not a native restart fix.
    await f.confirm(f.make()); await f.confirm(f.make());
    expect(f.send.mock.calls.map(c => c[1].name)).toEqual(["sr_registration", "sr_first_paid"]);
    expect(f.send.mock.calls[1][1].at).toBe(AF_NOW + 8 * DAY);
  });
  it("delayed genuine trial conversion queues one payment; trials/renewals/restores/access never count", async () => {
    const f = fixture(partner); await f.confirm();
    await f.make().receipt(AF_OWNER, f.receipt({ period_type: "TRIAL", price_in_purchased_currency: 0 }), true);
    f.advance(8);
    for (const patch of [{ type: "RENEWAL" }, { type: "TRANSFER" }, { type: "RESTORE" },
      { type: "NON_RENEWING_PURCHASE" }, { price_in_purchased_currency: 0 },
      { environment: "SANDBOX" }, { offer_code: "complimentary" }]) {
      expect(await f.make().receipt(AF_OWNER, f.receipt(patch), true)).toBe("ignored");
    }
    const conversion = f.receipt({ type: "RENEWAL", is_trial_conversion: true });
    expect(await f.make().receipt(AF_OWNER, conversion, true)).toBe("accepted");
    expect(await f.make().receipt(AF_OWNER, conversion, true)).toBe("ignored");
    await f.confirm();
    expect(f.send.mock.calls.filter(c => c[1].name === "sr_first_paid")).toHaveLength(1);
  });
  it.each(["refund-first", "refund-after-queue", "withdrawal", "delete"])("%s prevents any future pending payment send", async mode => {
    const f = fixture(partner); await f.confirm(); f.advance(8);
    const service = f.make(), paid = f.receipt();
    if (mode === "refund-first") await service.receipt(AF_OWNER, { ...paid, type: "REFUND" }, true);
    await service.receipt(AF_OWNER, paid, true);
    if (mode === "refund-after-queue") await service.receipt(AF_OWNER, { ...paid, type: "REFUND" }, true);
    if (mode === "withdrawal") await service.confirm(AF_OWNER, { ...f.input, allowed: false,
      choiceAt: AF_NOW + DAY, generation: "synthetic-offline-withdrawal" }, () => true, new AbortController().signal);
    if (mode === "delete") {
      f.deleteOwner(); await expect(f.confirm()).rejects.toThrow();
    } else await f.confirm();
    expect(f.send.mock.calls.map(c => c[1].name)).toEqual(["sr_registration"]);
    expect(f.pool.rows.get("user_OTHER")).toEqual(f.other);
  });
  it("returning login never becomes a new registration or acquired first payer", async () => {
    const f = fixture(partner); f.boundary.userCreatedAt = async () => AF_NOW - 30 * DAY;
    await f.confirm(); await f.make().receipt(AF_OWNER, f.receipt(), true); await f.confirm();
    expect(f.send).not.toHaveBeenCalled();
  });
  it("account change and other partner's consent cannot flush queued payment", async () => {
    const f = fixture(partner); await f.confirm();
    await f.make().receipt(AF_OWNER, f.receipt(), true);
    expect(await f.make().confirm(AF_OWNER, f.input, () => false,
      new AbortController().signal)).toBe("denied");
    expect(await f.make().confirm(AF_OWNER, { ...f.input,
      consentVersion: partner === "reddit" ? AF_INPUT.consentVersion : REDDIT_CONSENT_VERSION },
      () => true, new AbortController().signal)).toBe("denied");
    expect(f.send).toHaveBeenCalledTimes(1);
  });
});
