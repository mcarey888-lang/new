import { describe, it, expect, vi, afterEach } from "vitest";
import { createServer, type Server } from "node:http";
import express from "express";
import { createFirstPartyReport, reportWindowSchema, type AccountObservation } from "../services/firstPartyReport";
import { createFirstPartyRouter } from "../routes/first-party-report";

const now = Date.parse("2026-12-06T10:00:00Z");
const window = { startDate: "2026-12-01", endDate: "2026-12-05" };
const account = (id = "user_synthetic", createdAt = Date.parse("2026-12-01T00:00:00Z")) =>
  ({ id, createdAt });
const sub = (extra: Record<string, unknown> = {}) => ({
  id: "sub_synthetic", customer_id: "user_synthetic", original_customer_id: "user_synthetic",
  environment: "production", store: "play_store", ownership: "purchased",
  status: "active", total_revenue_in_usd: { gross: 10, currency: "USD" }, ...extra,
});
function deps(rows = [sub()], users: AccountObservation[] = [account()]) {
  return { now: () => now, project: "synthetic-project", accountEnvironment: "production" as const,
    accounts: vi.fn(async () => ({ data: users, totalCount: users.length })),
    revenueCat: vi.fn(async (path: string) => ({ items: path.includes("/subscriptions?")
      ? rows : [{ id: "user_synthetic" }], next_page: null as string | null })) };
}
const source = (report: Awaited<ReturnType<typeof createFirstPartyReport>>, provider: string) =>
  report.sources.find(s => s.provider === provider)!;
const value = (s: ReturnType<typeof source>, key: string) => s.metrics.find(m => m.key === key)?.value;

describe("private first-party aggregates using synthetic providers only", () => {
  it("keeps window registrations, lifetime paid subscriptions and unknown first-charge counts separate", async () => {
    const result = await createFirstPartyReport(window, deps());
    expect(value(source(result, "clerk"), "newAccounts")).toBe(1);
    expect(value(source(result, "revenuecat"), "paidSubscriptions")).toBe(1);
    expect(value(source(result, "revenuecat"), "firstPaidInWindow")).toBeNull();
    expect(source(result, "firebase").status).toBe("unavailable");
    expect(JSON.stringify(result)).not.toMatch(/user_synthetic|sub_synthetic|synthetic-project/);
  });
  it("counts zero only after a complete successful read", async () => {
    const d = deps([], []);
    d.revenueCat.mockResolvedValue({ items: [], next_page: null });
    const r = await createFirstPartyReport(window, d);
    expect(value(source(r, "clerk"), "newAccounts")).toBe(0);
    expect(value(source(r, "revenuecat"), "paidSubscriptions")).toBe(0);
  });
  it.each([
    { environment: "sandbox" }, { store: "promotional" }, { store: "test_store" },
    { ownership: "family_shared" },
  ])("excludes evidenced non-revenue customer records %j", async excluded => {
    const r = await createFirstPartyReport(window, deps([sub(excluded)]));
    expect(value(source(r, "revenuecat"), "paidSubscriptions")).toBe(0);
    expect(value(source(r, "revenuecat"), "excludedSubscriptions")).toBe(1);
  });
  it("does not count a free entitlement, trial, restore or renewal as a new first payer", async () => {
    const r = await createFirstPartyReport(window, deps([
      sub({ id: "trial", status: "trialing", gives_access: true, total_revenue_in_usd: { gross: 0 } }),
      sub({ id: "renewed", current_period_starts_at: now - 100, starts_at: 1 }),
    ]));
    expect(value(source(r, "revenuecat"), "paidSubscriptions")).toBe(1);
    expect(value(source(r, "revenuecat"), "firstPaidInWindow")).toBeNull();
  });
  it("excludes only explicitly evidenced identities, never guesses family from names or devices", async () => {
    const d = deps([sub()], [{ ...account(), privateMetadata: {
      measurementExclusion: { reason: "reviewer", evidenceRef: "synthetic reviewed designation" },
    } }]);
    const r = await createFirstPartyReport(window, d);
    expect(value(source(r, "clerk"), "newAccounts")).toBe(0);
    expect(value(source(r, "clerk"), "excludedAccounts")).toBe(1);
    expect(value(source(r, "revenuecat"), "paidSubscriptions")).toBe(0);
  });
  it("accepts private evidenced exclusion config but never exposes its contents", async () => {
    const r = await createFirstPartyReport(window, { ...deps(), exclusions: JSON.stringify({
      user_synthetic: { reason: "owner", evidenceRef: "private operator evidence" },
    }) });
    expect(value(source(r, "clerk"), "newAccounts")).toBe(0);
    expect(JSON.stringify(r)).not.toContain("private operator evidence");
    const invalid = await createFirstPartyReport(window, { ...deps(), exclusions: '{"guessed":true}' });
    expect(value(source(invalid, "clerk"), "observedNewAccounts")).toBe(1);
    expect(value(source(invalid, "clerk"), "newAccounts")).toBeNull();
    expect(value(source(invalid, "revenuecat"), "observedPaidSubscriptionRecords")).toBe(1);
    expect(value(source(invalid, "revenuecat"), "paidSubscriptions")).toBeNull();
    expect(source(invalid, "clerk").exclusionStatus).toContain("INVALID");
  });
  it("uses exact inclusive UTC dates, not the current period for every comparison", async () => {
    const d = deps([], [account("before", Date.parse("2026-11-30T23:59:59Z")),
      account("first"), account("last", Date.parse("2026-12-05T23:59:59Z")),
      account("after", Date.parse("2026-12-06T00:00:00Z"))]);
    const r = await createFirstPartyReport(window, d);
    expect(value(source(r, "clerk"), "newAccounts")).toBe(2);
    const earlier = await createFirstPartyReport({ startDate: "2026-11-30", endDate: "2026-11-30" }, d);
    expect(value(source(earlier, "clerk"), "newAccounts")).toBe(1);
    expect(r.refreshedAt).toEqual(new Date(now));
  });
  it.each(["missing-revenue", "unknown-environment", "partial-subscriptions", "provider-error", "partial-customers"])(
    "fails closed to unavailable rather than zero on %s", async problem => {
      const d = deps(problem === "missing-revenue" ? [sub({ total_revenue_in_usd: undefined })]
        : problem === "unknown-environment" ? [sub({ environment: "unknown" })] : [sub()]);
      if (problem.startsWith("partial")) d.revenueCat.mockImplementation(async path => ({
        items: path.includes("/subscriptions?") ? [sub()] : [{ id: "user_synthetic" }],
        next_page: problem === "partial-customers" || path.includes("/subscriptions?") ? "/untrusted-next" : null,
      }) as any);
      if (problem === "provider-error") d.revenueCat.mockRejectedValue(new Error("private raw provider error"));
      const r = await createFirstPartyReport(window, d);
      expect(source(r, "revenuecat").status).toBe(problem === "provider-error" || problem === "partial-customers" ? "unavailable" : "available");
      expect(value(source(r, "revenuecat"), "paidSubscriptions")).toBeNull();
      expect(JSON.stringify(r)).not.toContain("private raw provider error");
    });
  it("keeps independent unfiltered production evidence when Clerk identity access failed", async () => {
    const d = deps();
    d.accounts.mockRejectedValue(new Error("private account error"));
    const r = await createFirstPartyReport(window, d);
    expect(d.revenueCat).toHaveBeenCalled();
    expect(source(r, "clerk").status).toBe("unavailable");
    expect(value(source(r, "clerk"), "newAccounts")).toBeNull();
    expect(source(r, "revenuecat").status).toBe("available");
    expect(value(source(r, "revenuecat"), "observedPaidSubscriptionRecords")).toBe(1);
    expect(value(source(r, "revenuecat"), "paidSubscriptions")).toBeNull();
    expect(source(r, "revenuecat").exclusionStatus).toContain("UNFILTERED");
  });
  it("labels a non-production Clerk read and never joins it to production payments", async () => {
    const d = { ...deps(), accountEnvironment: "non-production" as const };
    const r = await createFirstPartyReport(window, d);
    expect(source(r, "clerk").status).toBe("unavailable");
    expect(source(r, "revenuecat").status).toBe("available");
    expect(value(source(r, "revenuecat"), "observedPaidSubscriptionRecords")).toBe(1);
    expect(value(source(r, "revenuecat"), "paidSubscriptions")).toBeNull();
  });
  it("deduplicates the same subscription returned under two customer records", async () => {
    const d = deps();
    d.revenueCat.mockImplementation(async path => ({ items: path.includes("/subscriptions?")
      ? [sub()] : [{ id: "A" }, { id: "B" }], next_page: null }));
    const r = await createFirstPartyReport(window, d);
    expect(value(source(r, "revenuecat"), "paidSubscriptions")).toBe(1);
  });
  it("excludes a subscription seen under a later excluded alias before counting it", async () => {
    const d = deps();
    d.revenueCat.mockImplementation(async path => ({ items: path.includes("/subscriptions?")
      ? [sub()] : [{ id: "A" }, { id: "B" }], next_page: null }));
    const r = await createFirstPartyReport(window, { ...d,
      exclusions: JSON.stringify({ B: { reason: "test", evidenceRef: "synthetic alias evidence" } }) });
    expect(value(source(r, "revenuecat"), "paidSubscriptions")).toBe(0);
    expect(value(source(r, "revenuecat"), "excludedSubscriptions")).toBe(1);
  });
  it("follows only bounded same-project provider pagination", async () => {
    const d = deps();
    d.revenueCat.mockImplementation(async path => path.includes("/subscriptions?")
      ? { items: [sub()], next_page: null }
      : path.includes("starting_after")
        ? { items: [{ id: "B" }], next_page: null }
        : { items: [{ id: "A" }],
          next_page: "/v2/projects/synthetic-project/customers?limit=100&starting_after=A" });
    const r = await createFirstPartyReport(window, d);
    expect(value(source(r, "revenuecat"), "customerRecords")).toBe(2);
    expect(value(source(r, "revenuecat"), "paidSubscriptions")).toBe(1);
    expect(d.revenueCat.mock.calls.filter(([path]) => path.includes("/customers"))).toHaveLength(4);
  });
  it("keeps verified inventory zero and unfiltered revenue zero when Clerk and Firebase are unavailable", async () => {
    const d = deps([], []);
    d.accounts.mockRejectedValue(new Error("synthetic unavailable"));
    d.revenueCat.mockResolvedValue({ items: [], next_page: null });
    const r = await createFirstPartyReport(window, d);
    expect(value(source(r, "revenuecat"), "customerRecords")).toBe(0);
    expect(value(source(r, "revenuecat"), "observedPaidSubscriptionRecords")).toBe(0);
    expect(value(source(r, "revenuecat"), "paidSubscriptions")).toBeNull();
    expect(value(source(r, "revenuecat"), "firstPaidInWindow")).toBeNull();
    expect(value(source(r, "firebase"), "allEvents")).toBeNull();
  });
  it("keeps completed inventory when subscription detail fails instead of hiding all provider data", async () => {
    const d = deps();
    d.revenueCat.mockImplementation(async path => {
      if (path.includes("/subscriptions?")) throw new Error("private failure");
      return { items: [{ id: "user_synthetic" }], next_page: null };
    });
    const r = await createFirstPartyReport(window, d);
    expect(source(r, "revenuecat").status).toBe("available");
    expect(source(r, "revenuecat").coverage).toContain("PARTIAL");
    expect(value(source(r, "revenuecat"), "customerRecords")).toBe(1);
    expect(value(source(r, "revenuecat"), "observedPaidSubscriptionRecords")).toBeNull();
  });
  it.each([
    { startDate: "2026-02-30", endDate: "2026-03-01" },
    { startDate: "2026-12-05", endDate: "2026-12-01" },
    { startDate: "2026-01-01", endDate: "2026-12-01" },
  ])("rejects invalid/unbounded report window %j", dates => {
    expect(reportWindowSchema.safeParse(dates).success).toBe(false);
  });
});

describe("existing admin-only read boundary, synthetic loopback HTTP", () => {
  let server: Server | undefined;
  afterEach(async () => {
    if (server) await new Promise<void>(r => server!.close(() => r()));
    vi.unstubAllEnvs();
  });
  it("rejects unauthorized/invalid reads before provider work, returns only aggregate schema and no-store", async () => {
    vi.stubEnv("ADMIN_API_KEY", "synthetic-only-not-a-real-credential");
    const read = vi.fn(async (q: typeof window) => createFirstPartyReport(q, deps()));
    const app = express(); app.use("/report", createFirstPartyRouter(read));
    server = createServer(app);
    await new Promise<void>(r => server!.listen(0, "127.0.0.1", r));
    const url = `http://127.0.0.1:${(server.address() as any).port}/report`;
    expect((await fetch(url)).status).toBe(401);
    expect(read).not.toHaveBeenCalled();
    const headers = { "x-vx-admin-key": "synthetic-only-not-a-real-credential" };
    expect((await fetch(`${url}?startDate=bad&endDate=bad`, { headers })).status).toBe(400);
    expect(read).not.toHaveBeenCalled();
    const r = await fetch(`${url}?startDate=2026-12-01&endDate=2026-12-05`, { headers });
    expect(r.status).toBe(200); expect(r.headers.get("cache-control")).toBe("no-store");
    expect(await r.text()).not.toMatch(/user_synthetic|sub_synthetic|privateMetadata|authorization/i);
  });
});
