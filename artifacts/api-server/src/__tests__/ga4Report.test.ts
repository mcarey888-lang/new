import { describe, it, expect, vi } from "vitest";
import { firebaseReport, GA_EVENTS } from "../services/ga4Report";
import { ReportingAccessError, productionAccounts, clerkReportingAccounts,
  REPORT_CLERK_INSTANCE, ga4ReportingRead } from "../services/firstPartyConnections";
const google = vi.hoisted(() => ({ construct: vi.fn(), request: vi.fn() }));
vi.mock("google-auth-library", () => ({ JWT: class {
  request = google.request;
  constructor(options: unknown) { google.construct(options); }
} }));
const now = () => Date.parse("2026-12-06T12:00:00Z");
const window = { startDate: "2026-11-29", endDate: "2026-12-05" };
function report(dimensions: string[], rows: Array<[string[], number, number]>, metadata: Record<string, unknown> = {}) {
  return { dimensionHeaders: dimensions.map(name => ({ name })), metricHeaders: [{ name: "eventCount" }, { name: "totalUsers" }],
    rowCount: rows.length, rows: rows.map(([values, events, users]) => ({
      dimensionValues: values.map(value => ({ value })), metricValues: [{ value: String(events) }, { value: String(users) }],
    })), metadata: { timeZone: "Europe/London", ...metadata } };
}
const total = () => report([], [[[], 24, 5]]);
const named = () => report(["eventName"], [[["screen_view"], 19, 5], [["login"], 2, 2], [["paywall_viewed"], 3, 3]]);
function reader() {
  return vi.fn(async (body: Record<string, unknown>) => {
    const dimensions = body.dimensions as unknown[] | undefined;
    if (dimensions?.length === 2) return report(["eventName", "customEvent:step"], [
      [["onboarding_step_viewed", "welcome"], 2, 1],
    ]);
    return dimensions ? named() : total();
  });
}
const val = (r: Awaited<ReturnType<typeof firebaseReport>>, key: string) => r.metrics.find(m => m.key === key)?.value;

describe("real GA4 report orchestration with synthetic authenticated transport", () => {
  it("requests exact dates and distinguishes event counts, users and property-timezone coverage", async () => {
    const read = reader(), r = await firebaseReport(window, read, now);
    expect(r.status).toBe("available");
    expect(val(r, "screen_view.events")).toBe(19);
    expect(val(r, "screen_view.users")).toBe(5);
    expect(val(r, "allUsers")).toBe(5); // NOT 5 + 2 + 3.
    expect(val(r, "sign_up.events")).toBe(0); // No observed row in complete report, not zero actions.
    expect(val(r, "step.welcome.events")).toBe(2);
    expect(r.timeZone).toBe("Europe/London"); expect(r.exclusionStatus).toContain("UNFILTERED");
    for (const [body] of read.mock.calls) {
      expect(body.dateRanges).toEqual([window]);
      expect(body).not.toHaveProperty("userId");
    }
    expect(JSON.stringify(r)).not.toMatch(/conversionRate|dropoffRate|customer_id|@/);
    expect(GA_EVENTS).toContain("paywall_purchase_failed");
  });
  it("keeps core data when the optional custom step dimension is not registered", async () => {
    const read = reader();
    read.mockImplementation(async body => {
      const dims = body.dimensions as unknown[] | undefined;
      if (dims?.length === 2) throw new ReportingAccessError("provider");
      return dims ? named() : total();
    });
    const r = await firebaseReport(window, read, now);
    expect(r.status).toBe("available"); expect(val(r, "screen_view.events")).toBe(19);
    expect(r.coverage).toContain("unavailable"); expect(r.requiredAction).toContain("custom dimension step");
    expect(val(r, "step.welcome.events")).toBeUndefined();
  });
  it.each([
    { subjectToThresholding: true }, { dataLossFromOtherRow: true },
    { samplingMetadatas: [{}] }, { dataTruncationReasons: [{}] },
    { emptyReason: "Provider suppression" },
    { schemaRestrictionResponse: { activeMetricRestrictions: [{}] } },
  ])("does not replace suppressed/missing rows with zero under %j", async metadata => {
    const read = reader();
    read.mockImplementation(async body => body.dimensions
      ? report(["eventName"], [[["screen_view"], 19, 5]], metadata) : total());
    const r = await firebaseReport(window, read, now);
    expect(r.status).toBe("available"); expect(r.coverage).toContain("PARTIAL");
    expect(val(r, "sign_up.events")).toBeNull();
    expect(val(r, "screen_view.events")).toBe(19);
  });
  it("does not call truncated returned rows a complete report or invent zeros", async () => {
    const read = reader();
    read.mockImplementation(async body => body.dimensions ? { ...named(), rowCount: 1001 } : total());
    const r = await firebaseReport(window, read, now);
    expect(val(r, "sign_up.events")).toBeNull(); expect(r.coverage).toContain("PARTIAL");
  });
  it("shows known zero only from complete successful empty reports", async () => {
    const read = reader();
    read.mockImplementation(async body => report((body.dimensions as Array<{ name: string }> | undefined)?.map(d => d.name) ?? [], []));
    const r = await firebaseReport(window, read, now);
    expect(r.status).toBe("available"); expect(val(r, "allEvents")).toBe(0);
    expect(val(r, "allUsers")).toBe(0); expect(val(r, "sign_up.events")).toBe(0);
  });
  it.each(["missing", "unauthorized", "forbidden", "configuration", "quota", "provider"] as const)(
    "reports actionable %s without private upstream errors", async code => {
      const r = await firebaseReport(window, async () => { throw new ReportingAccessError(code); }, now);
      expect(r.status).toBe("unavailable"); expect(val(r, "allEvents")).toBeNull();
      expect(r.requiredAction!.length).toBeGreaterThan(10);
      expect(r.reason).toContain(code);
    });
  it.each(["headers", "negative", "duplicate", "wrong-timezone"] as const)("rejects corrupt %s reporting data", async fault => {
    const read = reader();
    read.mockImplementation(async body => {
      if (!body.dimensions) return total();
      const r = named();
      if (fault === "headers") r.metricHeaders[0].name = "purchaseRevenue";
      if (fault === "negative") r.rows[0].metricValues[0].value = "-1";
      if (fault === "duplicate") { r.rows.push(r.rows[0]); r.rowCount++; }
      if (fault === "wrong-timezone") r.metadata.timeZone = "UTC";
      return r;
    });
    const r = await firebaseReport(window, read, now);
    expect(r.status).toBe("unavailable"); expect(val(r, "allUsers")).toBeNull();
  });
  it("redacts arbitrary provider errors instead of disclosing response payloads", async () => {
    const r = await firebaseReport(window, async () => { throw new Error("synthetic private-token person@example.invalid"); }, now);
    expect(JSON.stringify(r)).not.toMatch(/private-token|example.invalid/);
  });
});

describe("production Clerk identity and read-only connection boundaries", () => {
  it("verifies the exact instance once before paginated account reads", async () => {
    const read = vi.fn(async (path: string) => path === "/instance" ? { id: REPORT_CLERK_INSTANCE } :
      { data: [{ id: "synthetic-user", created_at: 1, email_addresses: ["never returned"],
        private_metadata: {} }], total_count: 1 });
    const accounts = productionAccounts(read);
    expect(await accounts(0)).toEqual({ data: [{ id: "synthetic-user", createdAt: 1, privateMetadata: {} }], totalCount: 1 });
    await accounts(100);
    expect(read.mock.calls.map(([p]) => p)).toEqual(["/instance",
      "/users?limit=100&offset=0&order_by=%2Bcreated_at", "/users?limit=100&offset=100&order_by=%2Bcreated_at"]);
  });
  it("blocks wrong/development instances BEFORE customer reads", async () => {
    const read = vi.fn(async () => ({ id: "synthetic-other-instance" }));
    await expect(productionAccounts(read)(0)).rejects.toMatchObject({ code: "wrong_instance" });
    expect(read).toHaveBeenCalledTimes(1);
  });
  it("uses the reporting credential without modifying the sign-in configuration or outputting credentials", async () => {
    const env = { FIRST_PARTY_CLERK_SECRET_KEY: "synthetic-private-report-key", CLERK_SECRET_KEY: "synthetic-app-key" };
    const original = { ...env };
    const http = vi.fn(async (url: string | URL | Request) => new Response(JSON.stringify(String(url).endsWith("/instance")
      ? { id: REPORT_CLERK_INSTANCE } : { data: [], total_count: 0 }), { status: 200 }));
    const r = await clerkReportingAccounts(env, http as typeof fetch)(0);
    expect(r).toEqual({ data: [], totalCount: 0 }); expect(env).toEqual(original);
    for (const [, options] of http.mock.calls as unknown as [string, RequestInit][]) expect(options.method).toBe("GET");
    expect(JSON.stringify(r)).not.toContain("synthetic-private-report-key");
  });
  it("never reads users after an authentication refusal", async () => {
    const http = vi.fn(async () => new Response("sensitive provider body", { status: 403 }));
    await expect(clerkReportingAccounts({ FIRST_PARTY_CLERK_SECRET_KEY: "synthetic" }, http as typeof fetch)(0))
      .rejects.toMatchObject({ code: "forbidden" });
    expect(http).toHaveBeenCalledTimes(1);
  });
  it("uses the existing connector when only a development sign-in key is present", async () => {
    const http = vi.fn();
    const proxy = vi.fn(async (_connector: string, path: string) =>
      new Response(JSON.stringify(path === "/instance" ? { id: REPORT_CLERK_INSTANCE } : { data: [], total_count: 0 })));
    const r = await clerkReportingAccounts({ CLERK_SECRET_KEY: "sk_test_SYNTHETIC" }, http as typeof fetch, { proxy } as any)(0);
    expect(r.totalCount).toBe(0); expect(http).not.toHaveBeenCalled();
    expect(proxy.mock.calls.every(([name]) => name === "clerk")).toBe(true);
  });
  it("does not use ambient Google/storage credentials or make requests without an authorized GA credential", async () => {
    await expect(ga4ReportingRead("")({})).rejects.toMatchObject({ code: "missing" });
    await expect(ga4ReportingRead('{"type":"arbitrary","token":"never"}')({})).rejects.toMatchObject({ code: "configuration" });
  });
  it("uses only Analytics readonly OAuth scope and the fixed property reporting RPC, not collection", async () => {
    google.request.mockResolvedValue({ data: { synthetic: "aggregate" } });
    const read = ga4ReportingRead(JSON.stringify({ type: "service_account", client_email: "synthetic@example.invalid",
      private_key: "SYNTHETIC-NOT-A-PRIVATE-KEY-00000000000000000",
      token_uri: "https://untrusted.example.invalid/do-not-use" }));
    expect(await read({ dateRanges: [window] })).toEqual({ synthetic: "aggregate" });
    expect(google.construct.mock.calls[0][0].scopes).toEqual(["https://www.googleapis.com/auth/analytics.readonly"]);
    expect(google.request.mock.calls[0][0]).toMatchObject({
      url: "https://analyticsdata.googleapis.com/v1beta/properties/539385512:runReport",
      method: "POST", data: { dateRanges: [window] }, retry: false,
    });
    expect(JSON.stringify(google.request.mock.calls)).not.toContain("untrusted.example");
  });
});
