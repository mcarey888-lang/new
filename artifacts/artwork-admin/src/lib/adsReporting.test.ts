import { describe, it, expect } from "vitest";
import { parseAdDashboardReport, parseAdReport, adMetrics, comparisonGroup, sortAdReports, type AdSnapshot } from "./adsReporting";
const now = Date.parse("2026-11-12T12:00:00Z");
const row = (delta: Partial<AdSnapshot> = {}): AdSnapshot => ({
  id: "report-1", platform: "reddit", level: "campaign", campaignId: "campaign-1", campaignName: "UK Android",
  adId: null, adName: null, startDate: "2026-11-01", endDate: "2026-11-05", currency: "GBP",
  spendGBP: 100, clicks: 40, reportedInstalls: 20, firstOpens: null, verifiedFirstPayingSubscribers: null,
  paidEvidence: "unavailable", evidenceRef: null, definition: "first_gross_paid_subscription",
  attributionWindow: "7-day click", source: "reviewed_snapshot", sourceLabel: "Synthetic aggregate fixture",
  sourceUpdatedAt: "2026-11-08T00:00:00Z", reviewedAt: "2026-11-09T00:00:00Z",
  coverage: "complete", reportingDelayHours: 48, ...delta,
});
const parse = (rows: AdSnapshot[], reviewed = true) => parseAdReport(JSON.stringify({ version: 1, snapshots: rows }), reviewed, now);
describe("reviewed aggregate Ads reporting, no customer/provider calls", () => {
  it("preserves nulls and distinguishes reported installs from genuine first-payment evidence", () => {
    const s = parse([row()])[0], metrics = adMetrics(s, now);
    expect(s.firstOpens).toBeNull(); expect(metrics.paidRankable).toBe(false);
    expect(metrics.costPerPayingSubscriber).toBeNull(); expect(metrics.clickCost).toBe(2.5);
    expect(metrics.installCost).toBe(5);
  });
  it("ranks lowest first-paid cost rather than highest count, preserving zero and missing spend", () => {
    const a = row({ verifiedFirstPayingSubscribers: 2, paidEvidence: "server_receipt_aggregate", evidenceRef: "synthetic-proof" });
    const b = row({ id: "b", campaignId: "b", platform: "chatgpt", spendGBP: 20, verifiedFirstPayingSubscribers: 1,
      paidEvidence: "provider_verified_aggregate", evidenceRef: "synthetic-provider-proof" });
    const zero = row({ id: "zero", campaignId: "zero", verifiedFirstPayingSubscribers: 0,
      paidEvidence: "server_receipt_aggregate", evidenceRef: "synthetic-zero-proof" });
    const missing = row({ id: "unknown", campaignId: "unknown", platform: "google" });
    const noSpend = { ...a, id: "no-spend", campaignId: "no-spend", spendGBP: null };
    const rows = parse([a, b, zero, missing, noSpend]);
    expect(sortAdReports(rows, "paid", comparisonGroup(a), now).map(s => s.id)).toEqual(["b", "report-1", "no-spend", "unknown", "zero"]);
    expect(adMetrics(a, now).costPerPayingSubscriber).toBe(50);
    expect(adMetrics({ ...a, spendGBP: 0 }, now).costPerPayingSubscriber).toBe(0);
    expect(adMetrics(noSpend, now).paidRankable).toBe(false);
    expect(adMetrics(zero, now).paidRankable).toBe(false);
    expect(adMetrics(zero, now).costPerPayingSubscriber).toBeNull();
    expect(sortAdReports(rows, "clickCost", comparisonGroup(a), now)[0].id).toBe("b");
  });
  it("never settles an early frozen snapshot and requires review of the post-delay update", () => {
    const paid = { verifiedFirstPayingSubscribers: 1, paidEvidence: "server_receipt_aggregate", evidenceRef: "synthetic-proof" } as const;
    const early = row({ ...paid, sourceUpdatedAt: "2026-11-07T23:59:59Z", reviewedAt: "2026-11-10T00:00:00Z" });
    expect(adMetrics(early, now).reasons).toContain("Source needs an update after the reporting delay");
    expect(adMetrics(early, now + 100 * 86400000).costPerPayingSubscriber).toBeNull();
    const updated = row({ ...paid, reviewedAt: "2026-11-07T23:59:59Z" });
    expect(adMetrics(updated, now).reasons).toContain("The updated source has not been reviewed");
    const rereviewed = row({ ...paid, reviewedAt: "2026-11-08T00:00:00Z" });
    expect(adMetrics(rereviewed, now).costPerPayingSubscriber).toBe(100);
  });
  it("loads legacy snapshots with no journey and keeps separate app-wide and ad-attributed counts", () => {
    expect(parse([row()])[0].attributedJourney).toBeUndefined();
    const stages = { onboardingTourCompleted: { count: 0, unit: "distinct_installations" } };
    const appWide = { stages, evidenceRef: "Synthetic dedup evidence", startDate: "2026-11-02", endDate: "2026-11-03",
      sourceLabel: "Synthetic usage", sourceUpdatedAt: "2026-11-08T00:00:00Z", reviewedAt: "2026-11-09T00:00:00Z" };
    const report = parseAdDashboardReport(JSON.stringify({ version: 1, snapshots: [row()], consentedAppWideJourney: appWide }), true, now);
    expect(report.consentedAppWideJourney?.stages.onboardingTourCompleted?.count).toBe(0);
    expect(report.consentedAppWideJourney?.startDate).toBe("2026-11-02");
    expect(report.snapshots[0].attributedJourney).toBeUndefined();
    expect(adMetrics(report.snapshots[0], now).costPerPayingSubscriber).toBeNull();
  });
  it.each([
    { newRegistrations: 30 },
    { newRegistrations: { count: 30, unit: "raw_events" } },
    { newRegistrations: { count: 1, unit: "distinct_accounts", customerIds: [] } },
    { unknownStage: null },
    { checkoutStarted: { count: -1, unit: "distinct_accounts" } },
    { firstOpens: { count: 1, unit: "distinct_installations" } },
    { firstPaid: { count: 1, unit: "distinct_accounts" } },
  ])("rejects raw counts, personal data or ambiguous journey evidence %j", stages => {
    expect(() => parse([row({ attributedJourney: { evidenceRef: "Synthetic", stages } } as Partial<AdSnapshot>)])).toThrow();
  });
  it.each([
    { coverage: "partial" }, { reportingDelayHours: null }, { reportingDelayHours: 8760 },
    { verifiedFirstPayingSubscribers: null },
  ] as Partial<AdSnapshot>[])("does not rank incomplete or unsettled evidence %j", delta => {
    expect(adMetrics(row({ verifiedFirstPayingSubscribers: 1, paidEvidence: "server_receipt_aggregate",
      evidenceRef: "synthetic-proof", ...delta }), now).paidRankable).toBe(false);
  });
  it("never combines ad/campaign hierarchy, periods or attribution windows", () => {
    const a = row(), b = row({ id: "ad", level: "ad", adId: "ad-1", adName: "Ad" });
    const c = row({ id: "period", startDate: "2026-10-01" }), d = row({ id: "window", attributionWindow: "1-day click" });
    expect(sortAdReports([a, b, c, d], "paid", comparisonGroup(a), now)).toEqual([a]);
  });
  it.each([
    { currency: "USD" }, { spendGBP: -1 }, { clicks: 1.2 }, { firstOpens: -1 },
    { verifiedFirstPayingSubscribers: 1 }, { campaignName: "person@example.invalid" },
    { startDate: "2026-02-30" }, { endDate: "2026-12-01" },
    { sourceUpdatedAt: "2027-01-01T00:00:00Z" }, { visitorRecords: [] },
  ])("rejects non-aggregate, invalid or unsupported report fields %j", delta => {
    expect(() => parse([row(delta as any)])).toThrow();
  });
  it("requires review and rejects duplicate IDs/overlapping entity reports", () => {
    expect(() => parse([row()], false)).toThrow("Confirm review");
    expect(() => parse([row(), row()])).toThrow();
    expect(() => parse([row(), row({ id: "duplicate-period" })])).toThrow("Overlapping");
  });
});
