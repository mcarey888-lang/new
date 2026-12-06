import React from "react";
import { act, create, type ReactTestRenderer, type ReactTestInstance } from "react-test-renderer";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import { FirstPartyReportPanel, validateRange } from "./FirstPartyReportPanel";
const f = vi.hoisted(() => ({ read: vi.fn() }));
const nodeText = (node: ReactTestInstance | string): string =>
  typeof node === "string" ? node : node.children.map(nodeText).join("");
vi.mock("@workspace/api-client-react", () => ({ getFirstPartyReport: f.read }));
const fixture = (q: { startDate: string; endDate: string }) => ({
  ...q, timeZone: "UTC", refreshedAt: "2026-12-06T10:00:00Z", limitations: ["No cross-cohort percentages"],
  sources: [{ provider: "clerk", status: "available", checkedAt: "2026-12-06T10:00:00Z",
    reason: "Synthetic complete read", metrics: [{ key: "newAccounts", label: "Clerk registrations",
      value: 0, unit: "distinct_accounts", scope: "Window only, not installs" }] },
  { provider: "firebase", status: "unavailable", checkedAt: "2026-12-06T10:00:00Z",
    reason: "No reporting permission", metrics: [{ key: "funnel", label: "Funnel users",
      value: null, unit: "distinct_customers", scope: "Unavailable, not zero" }] }],
});
let tree: ReactTestRenderer | undefined;
const byId = (id: string) => tree!.root.findByProps({ "data-testid": id });
const text = () => JSON.stringify(tree!.toJSON());
beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  vi.clearAllMocks();
  f.read.mockImplementation(async q => fixture(q));
});
afterEach(async () => { if (tree) await act(async () => tree!.unmount()); tree = undefined; });
describe("existing private first-party panel using synthetic aggregates", () => {
  it("fetches only manually, keeps verified zero and missing separate with exact scope and dates", async () => {
    await act(async () => { tree = create(<FirstPartyReportPanel activeKey="synthetic-credential" />); });
    expect(f.read).not.toHaveBeenCalled();
    await act(async () => { byId("button-fp-refresh").props.onClick(); });
    expect(f.read).toHaveBeenCalledTimes(1);
    expect(text()).toContain("distinct accounts");
    expect(text()).toContain("Unavailable");
    expect(text()).toContain("Window only, not installs");
    expect(text()).not.toContain("synthetic-credential");
    expect(byId("metric-fp-clerk-newAccounts").findAllByType("dd")[0].children.join("")).toContain("0");
  });
  it("clears previous figures immediately on date edit and ignores a late response", async () => {
    let resolve!: (v: any) => void;
    f.read.mockImplementation(q => new Promise(r => { resolve = v => r(fixture({ ...q, ...v })); }));
    await act(async () => { tree = create(<FirstPartyReportPanel activeKey="synthetic-credential" />); });
    await act(async () => { byId("button-fp-refresh").props.onClick(); });
    const signal = f.read.mock.calls[0][1].signal;
    await act(async () => { byId("input-fp-start").props.onChange({ target: { value: "2026-12-01" } }); });
    expect(signal.aborted).toBe(true);
    await act(async () => { resolve({}); });
    expect(tree!.root.findAllByProps({ "data-testid": "metric-fp-clerk-newAccounts" })).toHaveLength(0);
  });
  it("does not expose stale figures on auth failure or after unmount", async () => {
    f.read.mockRejectedValue({ status: 401 });
    const lock = vi.fn();
    await act(async () => { tree = create(<FirstPartyReportPanel activeKey="synthetic-credential" onUnauthorized={lock} />); });
    await act(async () => { byId("button-fp-refresh").props.onClick(); });
    expect(byId("status-fp-error")).toBeTruthy();
    expect(lock).toHaveBeenCalledOnce();
    expect(text()).not.toContain("Clerk registrations");
    await act(async () => tree!.unmount()); tree = undefined;
  });
  it("shows available Firebase events and users, unfiltered RevenueCat with Clerk unavailable, zero vs null and actions", async () => {
    f.read.mockImplementation(async (q: any) => ({ ...q, timeZone: "UTC", refreshedAt: "2026-12-06T10:00:00Z", limitations: [],
      sources: [
        { provider: "clerk", status: "unavailable", checkedAt: "2026-12-06T10:00:00Z", reason: "Clerk read failed", timeZone: "UTC",
          requiredAction: "Grant the Clerk backend key in server secrets", metrics: [{ key: "newAccounts", label: "Clerk registrations", value: null, unit: "distinct_accounts", scope: "Window" }] },
        { provider: "firebase", status: "available", checkedAt: "2026-12-06T10:00:00Z", reason: "GA4 report", timeZone: "Europe/London",
          coverage: "GA4 property events", metrics: [
            { key: "events", label: "sign_up events", value: 42, unit: "events", scope: "Event rows" },
            { key: "users", label: "GA4 totalUsers", value: 17, unit: "distinct_users", scope: "Property" }] },
        { provider: "revenuecat", status: "available", checkedAt: "2026-12-06T10:00:00Z", reason: "Production only", timeZone: "UTC",
          exclusionStatus: "UNFILTERED: identity exclusion coverage missing", requiredAction: "Connect Clerk so test identities can be excluded",
          metrics: [
            { key: "revenueRecords", label: "Revenue records", value: 0, unit: "records", scope: "Window" },
            { key: "firstPayments", label: "Dated first payments", value: null, unit: "records", scope: "Needs transaction history" }] },
      ] }));
    await act(async () => { tree = create(<FirstPartyReportPanel activeKey="synthetic-credential" />); });
    await act(async () => { byId("button-fp-refresh").props.onClick(); });
    const t = text();
    expect(t).toContain("Europe/London");
    expect(t).toContain("not accounts or installs");
    expect(t).toContain("UNFILTERED");
    expect(t).toContain("Connect Clerk so test identities can be excluded");
    expect(t).toContain("Grant the Clerk backend key");
    expect(t).toContain("records (not paying people)");
    expect(t).not.toContain("no read integration");
    expect(byId("metric-fp-firebase-events").findAllByType("dd")[0].children.join("")).toContain("42");
    expect(byId("metric-fp-firebase-users").findAllByType("dd")[0].children.join("")).toContain("17");
    expect(nodeText(byId("metric-fp-revenuecat-revenueRecords").findAllByType("dd")[0])).toContain("0");
    expect(nodeText(byId("metric-fp-revenuecat-firstPayments").findAllByType("dd")[0])).toContain("Unavailable");
    expect(nodeText(byId("metric-fp-clerk-newAccounts").findAllByType("dd")[0])).toContain("Unavailable");
  });
  it.each([["2026-02-30", "2026-03-01"], ["2026-12-05", "2026-12-01"],
    ["2026-01-01", "2026-12-01"]])("rejects invalid UTC dates %s to %s", (start, end) => {
      expect(validateRange(start, end)).not.toBe("");
    });
});
