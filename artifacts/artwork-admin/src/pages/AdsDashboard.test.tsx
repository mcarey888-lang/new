import React, { act } from "react";
import { create } from "react-test-renderer";
import { beforeEach, describe, expect, it, vi } from "vitest";
const f = vi.hoisted(() => ({ diagnostic: { isSuccess: false, isError: false, data: undefined as unknown, error: null as unknown },
  options: null as any, remove: vi.fn(), cancel: vi.fn(), storage: new Map<string, string>() }));
vi.mock("@workspace/api-client-react", () => ({
  useGetOpenaiMeasurementDiagnostic: (options: any) => { f.options = options; return f.diagnostic; },
  getGetOpenaiMeasurementDiagnosticQueryKey: () => ["/api/admin/openai-measurement/diagnostic"],
}));
vi.mock("@tanstack/react-query", () => ({ useQueryClient: () => ({ removeQueries: f.remove, cancelQueries: f.cancel }) }));
vi.mock("@/components/ArtworkAdminHeader", () => ({
  default: ({ actions }: any) => actions ?? null,
  ArtworkAdminHeader: ({ actions }: any) => actions ?? null,
}));
vi.mock("wouter", () => ({ Link: ({ children }: any) => children }));
import AdsDashboard from "./AdsDashboard";
beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  f.storage.clear(); f.options = null; f.remove.mockClear(); f.cancel.mockClear();
  f.diagnostic = { isSuccess: false, isError: false, data: undefined, error: null };
  vi.stubGlobal("sessionStorage", {
    getItem: (k: string) => f.storage.get(k) ?? null,
    setItem: (k: string, v: string) => f.storage.set(k, v), removeItem: (k: string) => f.storage.delete(k),
  });
});
const text = (tree: any) => JSON.stringify(tree.toJSON());
const report = JSON.stringify({ version: 1, snapshots: [{
  id: "private-aggregate", platform: "reddit", level: "campaign", campaignId: "synthetic",
  campaignName: "PRIVATE AGGREGATE LABEL", adId: null, adName: null, startDate: "2025-01-01", endDate: "2025-01-02",
  currency: "GBP", spendGBP: 10, clicks: null, reportedInstalls: null, firstOpens: null,
  verifiedFirstPayingSubscribers: null, paidEvidence: "unavailable", evidenceRef: null,
  definition: "first_gross_paid_subscription", attributionWindow: "7-day click", source: "reviewed_snapshot",
  sourceLabel: "Synthetic report", sourceUpdatedAt: "2025-01-04T00:00:00Z", reviewedAt: "2025-01-04T00:00:00Z",
  coverage: "unknown", reportingDelayHours: null,
}] });
const unlockFixture = () => {
  f.storage.set("summitready-admin-key", "synthetic-owner-credential");
  f.diagnostic = { isSuccess: true, isError: false, data: {}, error: null };
};
async function importReport(tree: ReturnType<typeof create>, value: string) {
  await act(async () => tree.root.findByProps({ type: "checkbox" }).props.onChange({ target: { checked: true } }));
  await act(async () => tree.root.findByProps({ type: "file" }).props.onChange({
    target: { files: [{ name: "synthetic.json", size: value.length, text: async () => value }] },
  }));
}
describe("actual owner Ads page with synthetic diagnostic boundary, no network", () => {
  it("stays locked without actual diagnostic success and never places the key in cache identity", async () => {
    f.storage.set("summitready-admin-key", "synthetic-owner-credential");
    let tree: any; await act(async () => { tree = create(<AdsDashboard />); });
    expect(text(tree)).not.toContain("PRIVATE AGGREGATE LABEL");
    expect(tree.root.findAllByProps({ type: "file" })).toHaveLength(0);
    expect(JSON.stringify(f.options.query.queryKey)).not.toContain("synthetic-owner-credential");
    await act(async () => tree.unmount());
  });
  it("loads only reviewed aggregates and clears private rows on authorization failure", async () => {
    unlockFixture(); let tree: any; await act(async () => { tree = create(<AdsDashboard />); });
    const checkbox = tree.root.findByProps({ type: "checkbox" });
    await act(async () => checkbox.props.onChange({ target: { checked: true } }));
    const input = tree.root.findByProps({ type: "file" });
    await act(async () => input.props.onChange({ target: { files: [{ name: "synthetic.json", size: report.length, text: async () => report }] } }));
    expect(text(tree)).toContain("PRIVATE AGGREGATE LABEL");
    expect(f.storage.size).toBe(1); // credential only, never the report
    f.diagnostic = { isSuccess: false, isError: true, data: undefined, error: { status: 401 } };
    await act(async () => tree.update(<AdsDashboard />));
    expect(text(tree)).not.toContain("PRIVATE AGGREGATE LABEL");
    await act(async () => tree.unmount());
  });
  it("a delayed import cannot resurrect rows after Lock", async () => {
    unlockFixture(); let tree: any; await act(async () => { tree = create(<AdsDashboard />); });
    await act(async () => tree.root.findByProps({ type: "checkbox" }).props.onChange({ target: { checked: true } }));
    let resolve!: (v: string) => void;
    const pending = new Promise<string>(r => { resolve = r; });
    let upload: Promise<void>;
    await act(async () => { upload = tree.root.findByProps({ type: "file" }).props.onChange({
      target: { files: [{ name: "synthetic.json", size: report.length, text: () => pending }] },
    }); });
    const lock = tree.root.findByProps({ "data-testid": "button-lock-ads" });
    await act(async () => lock.props.onClick());
    await act(async () => { resolve(report); await upload!; });
    expect(text(tree)).not.toContain("PRIVATE AGGREGATE LABEL"); expect(f.storage.size).toBe(0);
    expect(f.cancel).toHaveBeenCalled(); expect(f.remove).toHaveBeenCalled();
    await act(async () => tree.unmount());
  });
  it("renders cost order with no rank for missing spend, zero payers or frozen early reports", async () => {
    unlockFixture(); let tree!: ReturnType<typeof create>;
    await act(async () => { tree = create(<AdsDashboard />); });
    const [base] = JSON.parse(report).snapshots;
    const paid = (id: string, spendGBP: number | null, payers: number, early = false) => ({
      ...base, id, campaignId: id, spendGBP, verifiedFirstPayingSubscribers: payers,
      paidEvidence: "server_receipt_aggregate", evidenceRef: "Synthetic receipt aggregate",
      coverage: "complete", reportingDelayHours: 24,
      sourceUpdatedAt: early ? "2025-01-03T23:59:59Z" : base.sourceUpdatedAt,
    });
    await importReport(tree, JSON.stringify({ version: 1, snapshots: [
      paid("high-count", 100, 4), paid("low-cost", 10, 1), paid("no-spend", null, 2),
      paid("verified-zero", 0, 0), paid("early", 1, 1, true),
    ] }));
    const rows = tree.root.findAll(node => node.type === "tr" && node.props["data-testid"]?.startsWith("row-ad-"));
    expect(rows.slice(0, 2).map(node => node.props["data-testid"])).toEqual(["row-ad-low-cost", "row-ad-high-count"]);
    const rank = (id: string) => tree.root.findByProps({ "data-testid": `rank-${id}` }).children;
    expect(rank("low-cost")).toEqual(["1"]);
    for (const id of ["no-spend", "verified-zero", "early"]) expect(rank(id)).toEqual(["—"]);
    expect(text(tree)).toContain("Source needs an update after the reporting delay");
    await act(async () => tree.unmount());
  });
  it("keeps app-wide and attributed stages distinct, including onboarding completion variants and unavailable versus zero", async () => {
    unlockFixture(); let tree!: ReturnType<typeof create>;
    await act(async () => { tree = create(<AdsDashboard />); });
    const [base] = JSON.parse(report).snapshots;
    const account = (count: number) => ({ count, unit: "distinct_accounts" });
    const install = (count: number) => ({ count, unit: "distinct_installations" });
    await importReport(tree, JSON.stringify({ version: 1, snapshots: [{ ...base, reportedInstalls: 0,
      attributedJourney: { evidenceRef: "Synthetic ad dedup evidence", stages: { newRegistrations: account(2) } } }],
      consentedAppWideJourney: { evidenceRef: "Synthetic app dedup evidence", startDate: "2025-01-01", endDate: "2025-01-03",
        sourceLabel: base.sourceLabel, sourceUpdatedAt: base.sourceUpdatedAt, reviewedAt: base.reviewedAt,
        stages: { firstOpens: install(8), onboardingStep1: install(7), onboardingTourCompleted: install(4),
          legacyModeSelectionCompleted: install(1), newRegistrations: account(3), returningSignIns: account(0),
          pricingViewed: account(6), checkoutStarted: account(1), checkoutCancelled: account(0) } },
    }));
    const stage = (id: string) => tree.root.findAllByProps({ "data-testid": `journey-${id}` });
    expect(stage("newRegistrations").map(node => node.children)).toEqual([["3 distinct accounts"], ["2 distinct accounts"]]);
    expect(stage("onboardingTourCompleted")[0].children).toEqual(["4 distinct installs"]);
    expect(stage("legacyModeSelectionCompleted")[0].children).toEqual(["1 distinct installs"]);
    expect(stage("returningSignIns")[0].children).toEqual(["0 distinct accounts"]);
    expect(stage("checkoutFailed")[0].findByType("em").children).toEqual(["Unavailable"]);
    for (const label of ["Not attributed to ads", "Ad-attributed journey", "Onboarding can precede sign-in",
      "Reported downloads / installs", "Checkout started", "Checkout cancelled", "First paid (gross)"])
      expect(text(tree)).toContain(label);
    await act(async () => tree.unmount());
  });
});
