import { describe, it, expect, vi } from "vitest";
import { chartMeasure, revenueCatAggregates } from "../services/revenueCatReport";
import { createFirstPartyReport } from "../services/firstPartyReport";
const window = { startDate: "2026-12-01", endDate: "2026-12-02" };
const start = Date.parse(window.startDate) / 1000, end = Date.parse(window.endDate) / 1000;
const now = () => Date.parse("2026-12-06T12:00:00Z");
function chart(category: "revenue" | "actives", values = [2, 3]) {
  return { object: "chart_data", category, start_date: start, end_date: end, resolution: "day",
    segments: null, unsupported_params: null, last_computed_at: null, yaxis_currency: "USD",
    user_selectors: category === "revenue" ? { revenue_type: "revenue" } : {},
    measures: [{ display_name: category === "revenue" ? "Transactions" : "Actives", unit: "#" }],
    values: values.map((value, i) => ({ cohort: start + i * 86400, measure: 0, value, incomplete: false })) };
}
function read() {
  return vi.fn(async (path: string) => path.includes("/charts/") ? chart(path.includes("/actives?") ? "actives" : "revenue")
    : { object: "revenue_metric", ...{ start_date: window.startDate, end_date: window.endDate },
      currency: "USD", revenue_type: "revenue", value: 12.34 });
}
const metric = (s: NonNullable<Awaited<ReturnType<typeof revenueCatAggregates>>>, key: string) =>
  s.metrics.find(m => m.key === key)?.value;
describe("independent transaction-backed production RevenueCat aggregates", () => {
  it("counts paid transactions, preserves exact currency amount and uses end snapshot rather than summing stocks", async () => {
    const r = (await revenueCatAggregates(window, read(), "synthetic-project", now))!;
    expect(metric(r, "productionTransactions")).toBe(5);
    expect(metric(r, "productionRevenueUSD")).toBe(12.34);
    expect(metric(r, "productionActiveSubscriptions")).toBe(3); // NOT 2 + 3.
    expect(metric(r, "firstPaidInWindow")).toBeNull();
    expect(r.exclusionStatus).toContain("UNFILTERED");
    expect(JSON.stringify(r)).not.toContain("synthetic-project");
  });
  it("actually remains useful with unavailable production Clerk and Firebase", async () => {
    const r = await createFirstPartyReport(window, { now, accountEnvironment: "production",
      accounts: async () => { throw new Error("Missing Clerk access"); }, project: "synthetic-project",
      revenueCat: read() });
    const s = r.sources.find(s => s.provider === "revenuecat")!;
    expect(s.status).toBe("available"); expect(metric(s, "productionTransactions")).toBe(5);
    expect(r.sources.find(s => s.provider === "clerk")!.status).toBe("unavailable");
    expect(r.sources.find(s => s.provider === "firebase")!.status).toBe("unavailable");
  });
  it("returns zero only from complete reported transaction series, never from free entitlement or anonymous inventory", async () => {
    const readZero = vi.fn(async (path: string) => {
      if (!path.includes("/charts/")) throw new Error("No separate amount");
      return chart(path.includes("/actives?") ? "actives" : "revenue", [0, 0]);
    });
    const r = (await revenueCatAggregates(window, readZero, "synthetic", now))!;
    expect(metric(r, "productionTransactions")).toBe(0);
    expect(metric(r, "productionRevenueUSD")).toBeNull();
    expect(metric(r, "firstPaidInWindow")).toBeNull();
  });
  it.each(["missing-day", "incomplete", "duplicate", "wrong-dates", "unsupported", "segmented", "negative"] as const)(
    "does not accept %s as a complete paid count", kind => {
      const data = chart("revenue");
      if (kind === "missing-day") data.values.pop();
      if (kind === "incomplete") data.values[1].incomplete = true;
      if (kind === "duplicate") data.values.push(data.values[0]);
      if (kind === "wrong-dates") data.start_date -= 86400;
      if (kind === "unsupported") (data as any).unsupported_params = ["end_date"];
      if (kind === "segmented") (data as any).segments = [{ id: "synthetic-segment" }];
      if (kind === "negative") data.values[0].value = -1;
      if (kind === "missing-day" || kind === "incomplete")
        expect(chartMeasure(data, window, "revenue", "Transactions").value).toBeNull();
      else expect(() => chartMeasure(data, window, "revenue", "Transactions")).toThrow();
    });
  it("preserves independent amount/snapshot if transaction chart fails", async () => {
    const d = read();
    d.mockImplementation(async path => {
      if (path.includes("/charts/revenue?")) throw new Error("private provider response");
      return path.includes("/charts/actives?") ? chart("actives") :
        { object: "revenue_metric", start_date: window.startDate, end_date: window.endDate,
          currency: "USD", revenue_type: "revenue", value: -2.5 };
    });
    const r = (await revenueCatAggregates(window, d, "synthetic", now))!;
    expect(metric(r, "productionTransactions")).toBeNull();
    expect(metric(r, "productionRevenueUSD")).toBe(-2.5); // Refund adjustment is not clamped to zero.
    expect(metric(r, "productionActiveSubscriptions")).toBe(3);
    expect(r.coverage).toContain("PARTIAL"); expect(JSON.stringify(r)).not.toContain("private provider");
  });
  it("rejects a wrong-date or currency money response rather than assigning it to the selected week", async () => {
    const d = read();
    d.mockImplementation(async path => {
      if (path.includes("/charts/")) return chart(path.includes("/actives?") ? "actives" : "revenue");
      return { object: "revenue_metric", start_date: "2025-01-01", end_date: window.endDate,
        currency: "EUR", revenue_type: "revenue", value: 100 };
    });
    const r = (await revenueCatAggregates(window, d, "synthetic", now))!;
    expect(metric(r, "productionRevenueUSD")).toBeNull();
    expect(metric(r, "productionTransactions")).toBe(5);
  });
});
