import { describe, expect, it } from "vitest";
import { verifiedTrialDays } from "./membershipTrial";
import { accessFromEntitlements, cachedEntitlementIds } from "@workspace/membership";

const pkg = (offering: string, product: unknown) => ({
  identifier: "$rc_annual", presentedOfferingContext: { offeringIdentifier: offering }, product,
});
const ios14 = { introPrice: { price: 0, cycles: 1, periodUnit: "DAY", periodNumberOfUnits: 14 } };
const ios30 = { introPrice: { price: 0, cycles: 1, periodUnit: "DAY", periodNumberOfUnits: 30 } };
const ios1Month = { introPrice: { price: 0, cycles: 1, periodUnit: "MONTH", periodNumberOfUnits: 1 } };
const android14 = { defaultOption: { freePhase: { billingPeriod: { iso8601: "P2W" } } } };
const android30 = { defaultOption: { freePhase: { billingPeriod: { iso8601: "P30D" } } } };

describe("verified premium free trials (14-day standard & 30-day promo)", () => {
  it("requires both iOS eligibility and a real zero-price single-cycle intro offer", () => {
    expect(verifiedTrialDays("ios", pkg("pro", ios14), true)).toBe(14);
    expect(verifiedTrialDays("ios", pkg("pro", ios30), true)).toBe(30);
    expect(verifiedTrialDays("ios", pkg("pro", ios1Month), true)).toBe(30);
    expect(verifiedTrialDays("ios", pkg("expeditions", ios14), true)).toBe(14);
    expect(verifiedTrialDays("ios", pkg("expeditions", ios30), true)).toBe(30);
    // Ineligible or paid intro offer -> never promise a trial
    expect(verifiedTrialDays("ios", pkg("pro", ios14), false)).toBe(null);
    expect(verifiedTrialDays("ios", pkg("expeditions", ios14), false)).toBe(null);
    expect(verifiedTrialDays("ios", pkg("pro", { introPrice: { ...ios14.introPrice, price: 1 } }), true)).toBe(null);
    expect(verifiedTrialDays("ios", pkg("pro", { introPrice: { ...ios14.introPrice, cycles: 2 } }), true)).toBe(null);
  });

  it.each([
    ["P2W", 14],
    ["P14D", 14],
    ["P30D", 30],
    ["P1M", 30],
    ["P7D", 7],
    ["P1W", 7],
  ] as const)("uses the actual eligible Play default option %s -> %d days", (iso8601, expected) => {
    expect(verifiedTrialDays("android", pkg("pro", { defaultOption: { freePhase: { billingPeriod: { iso8601 } } } }))).toBe(expected);
    expect(verifiedTrialDays("android", pkg("expeditions", { defaultOption: { freePhase: { billingPeriod: { iso8601 } } } }))).toBe(expected);
  });

  it("never advertises a trial when unavailable, malformed, or on web", () => {
    expect(verifiedTrialDays("android", pkg("pro", {}))).toBe(null);
    expect(verifiedTrialDays("android", pkg("expeditions", {}))).toBe(null);
    expect(verifiedTrialDays("android", pkg("pro", { defaultOption: { freePhase: { billingPeriod: { iso8601: "P0D" } } } }))).toBe(null);
    expect(verifiedTrialDays("web", pkg("pro", android14))).toBe(null);
    expect(verifiedTrialDays("web", pkg("expeditions", android30))).toBe(null);
    expect(verifiedTrialDays("ios", pkg("explore", ios14), true)).toBe(null);
  });

  it("gives a verified Pro trial Pro access only until its known expiry, then returns to free", () => {
    const now = Date.now();
    const info = {
      requestDate: new Date(now).toISOString(),
      entitlements: {
        active: {
          pro: { isActive: true, periodType: "TRIAL", expirationDate: new Date(now + 1000).toISOString() },
        },
      },
    };
    expect(accessFromEntitlements(cachedEntitlementIds(info, now)).tier).toBe("pro");
    expect(accessFromEntitlements(cachedEntitlementIds(info, now + 1000)).tier).toBe("explore");
  });
});
