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
});
