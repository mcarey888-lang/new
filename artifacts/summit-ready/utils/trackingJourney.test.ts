import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { safeCommerceUsage } from "./commerceUsage";
import { partnerChoicesForOwner } from "./partnerMeasurementChoices";
import { APPSFLYER_CONSENT_VERSION } from "./appsFlyerPolicy";
import { REDDIT_APPSFLYER_CONSENT_VERSION } from "./redditAppsFlyerConsent";
const now = 1_800_000_000_000;
const choice = (version: string, extra = {}) => ({
  version, owner: "user_A", allowed: true,
  generation: "synthetic-generation-A", choiceAt: now - 20 * 86400_000, ...extra,
});
describe("bounded partner preparation; no SDK/provider or identity calls", () => {
  it("Reddit-only permission never grants ChatGPT and vice versa", () => {
    expect(partnerChoicesForOwner({ redditAppsFlyer: choice(REDDIT_APPSFLYER_CONSENT_VERSION) }, "user_A", now).openai).toBeUndefined();
    expect(partnerChoicesForOwner({ appsFlyer: choice(APPSFLYER_CONSENT_VERSION) }, "user_A", now).reddit).toBeUndefined();
  });
  it("both explicit purposes remain independent; withdrawal preserves the other generation", () => {
    const openai = choice(APPSFLYER_CONSENT_VERSION, { allowed: false });
    const reddit = choice(REDDIT_APPSFLYER_CONSENT_VERSION);
    expect(partnerChoicesForOwner({ appsFlyer: openai, redditAppsFlyer: reddit }, "user_A", now))
      .toEqual({ openai, reddit });
  });
  it.each([null, "user_B"])("account switch/logout cannot inherit a grant: %s", owner => {
    expect(partnerChoicesForOwner({ appsFlyer: choice(APPSFLYER_CONSENT_VERSION),
      redditAppsFlyer: choice(REDDIT_APPSFLYER_CONSENT_VERSION) }, owner, now))
      .toEqual({ openai: undefined, reddit: undefined });
  });
  it("rejects future choices and wrong-purpose versions without expiring old valid choices", () => {
    expect(partnerChoicesForOwner({ appsFlyer: choice(APPSFLYER_CONSENT_VERSION, { choiceAt: now + 1 }),
      redditAppsFlyer: choice(APPSFLYER_CONSENT_VERSION) }, "user_A", now))
      .toEqual({ openai: undefined, reddit: undefined });
    expect(partnerChoicesForOwner({ appsFlyer: choice(APPSFLYER_CONSENT_VERSION) }, "user_A", now).openai?.allowed).toBe(true);
  });
});
describe("commerce data minimisation", () => {
  it("uses actual Explore/Expeditions/Pro categories, not a fictional Basic tier", () => {
    for (const tier of ["explore", "expeditions", "pro"]) expect(safeCommerceUsage({ tier })).toEqual({ tier });
    expect(safeCommerceUsage({ tier: "basic", plan: "customer-product", method: "email-address" })).toEqual({});
  });
  it("drops payload content, prices and provider details", () => {
    expect(safeCommerceUsage({ tier: "pro", plan: "annual", method: "google",
      email: "private", route: "private", value: 99, currency: "GBP", error: { detail: "private" } }))
      .toEqual({ tier: "pro", plan: "annual", method: "google" });
  });
});
describe("actual screen wiring (static, NOT native navigation evidence)", () => {
  const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
  it("uses one optional root privacy prompt, no duplicate intro choice and never blocks continuation", () => {
    const source = read("app/onboarding.tsx");
    expect(source).not.toContain("Allow usage analytics");
    expect(source).not.toContain("saveUsagePrivacyChoice");
    expect(read("app/_layout.tsx")).toContain("<PrivacyChoices compact />");
    const privacy = read("components/PrivacyChoices.tsx");
    expect(privacy).toContain("Not now");
    expect(privacy).toContain("Privacy choices");
    expect(privacy).toContain("Optional analytics is off until you choose.");
    const finish = source.slice(source.indexOf('async function finish('), source.indexOf('function next('));
    expect(finish).not.toContain("privacy");
    expect(finish).not.toContain("savingUsage");
  });
  it("distinguishes confirmation, actual checkout and access, with a synchronous double-tap fence", () => {
    const source = read("app/paywall.tsx");
    expect(source).toContain('logAnalyticsEvent("purchase_confirmation_viewed"');
    expect(source).toContain('logAnalyticsEvent("purchase_confirmation_cancelled"');
    expect(source.indexOf('logAnalyticsEvent("paywall_purchase_started"')).toBeGreaterThan(source.indexOf("async function confirmPurchase"));
    expect(source).toContain("purchaseInFlight.current = true");
    expect(source).toContain("purchaseInFlight.current = false");
    expect(source).toContain('"paywall_purchase_cancelled" : "paywall_purchase_failed"');
    expect(source).toContain("ownerGeneration === usageOwner.current");
    expect(source).toContain("usagePermissionCurrent(permission)");
    expect(source).not.toContain('"paywall_purchase_verified"');
  });
});
