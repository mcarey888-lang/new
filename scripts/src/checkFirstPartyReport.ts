/** Read-only operator check: prints only the validated aggregate response.
 * No SDK events, customer records, mutations or provider error bodies.
 */
import { getUncachableRevenueCatClient } from "./revenueCatClient";
import { listCustomers, listSubscriptions } from "@replit/revenuecat-sdk";
import { createFirstPartyReport } from "../../artifacts/api-server/src/services/firstPartyReport";
import { clerkReportingAccounts, ga4ReportingRead } from "../../artifacts/api-server/src/services/firstPartyConnections";

async function main() {
  const client = await getUncachableRevenueCatClient();
  const project = process.env.REVENUECAT_PROJECT_ID;
  if (!project) throw new Error("RevenueCat project unavailable");
  const endDate = process.argv[3] ?? new Date().toISOString().slice(0, 10);
  const startDate = process.argv[2] ?? endDate;
  const readTrace: Array<Record<string, unknown>> = [];
  const report = await createFirstPartyReport({ startDate, endDate }, {
    now: Date.now, project, exclusions: process.env.FIRST_PARTY_REPORT_EXCLUSIONS,
    accountEnvironment: "production",
    accounts: clerkReportingAccounts(), ga4: ga4ReportingRead(),
    revenueCat: async path => {
      if (path.startsWith(`projects/${encodeURIComponent(project)}/charts/`) ||
          path.startsWith(`projects/${encodeURIComponent(project)}/metrics/revenue?`)) {
        const r = await client.get({ url: `/${path}` });
        readTrace.push({ kind: "production-aggregate", status: r.response.status });
        if (r.error || !r.data) throw new Error("Aggregate read unavailable");
        return r.data;
      }
      if (path.startsWith(`projects/${encodeURIComponent(project)}/customers?`)) {
        const query = new URL(path, "https://api.revenuecat.com/v2/").searchParams;
        const r = await listCustomers({ client, path: { project_id: project },
          query: { limit: 100, ...(query.get("starting_after") ? { starting_after: query.get("starting_after")! } : {}) } });
        const next = r.data?.next_page ? new URL(r.data.next_page, "https://api.revenuecat.com") : null;
        readTrace.push({ kind: "customer-page", status: r.response.status, rows: r.data?.items?.length,
          hasNext: !!next, nextHostAllowed: next ? next.origin === "https://api.revenuecat.com" : null,
          nextProjectMatches: next ? next.pathname === `/v2/projects/${encodeURIComponent(project)}/customers` : null,
          nextQueryKeys: next ? [...next.searchParams.keys()] : [] });
        if (r.error || !r.data) throw new Error("Customer read unavailable");
        return r.data;
      }
      const match = path.match(/\/customers\/([^/]+)\/subscriptions\?limit=100$/);
      if (!match) throw new Error("Read path unavailable");
      const r = await listSubscriptions({ client,
        path: { project_id: project, customer_id: decodeURIComponent(match[1]) }, query: { limit: 100 } });
      readTrace.push({ kind: "subscription-page", status: r.response.status, rows: r.data?.items?.length,
        hasNext: !!r.data?.next_page });
      if (r.error || !r.data) throw new Error("Subscription read unavailable");
      return r.data;
    },
  });
  console.log(JSON.stringify({ report, readTrace }, null, 2));
}
main().catch(() => { console.log(JSON.stringify({ available: false,
  reason: "Read-only aggregate check unavailable; no provider error or customer record disclosed" })); process.exitCode = 1; });
