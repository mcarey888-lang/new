/** Read-only operator check: prints only the validated aggregate response.
 * No SDK events, customer records, mutations or provider error bodies.
 */
import { createRequire } from "node:module";
import { getUncachableRevenueCatClient } from "./revenueCatClient";
import { listCustomers, listSubscriptions } from "@replit/revenuecat-sdk";
import { createFirstPartyReport } from "../../artifacts/api-server/src/services/firstPartyReport";

const requireAPI = createRequire(new URL("../../artifacts/api-server/package.json", import.meta.url));
async function main() {
  const { createClerkClient } = requireAPI("@clerk/express");
  const secret = process.env.CLERK_SECRET_KEY || process.env.CLERK_DEV_SECRET_KEY;
  if (!secret) throw new Error("Clerk read credential unavailable");
  const clerk = createClerkClient({ secretKey: secret });
  const client = await getUncachableRevenueCatClient();
  const project = process.env.REVENUECAT_PROJECT_ID;
  if (!project) throw new Error("RevenueCat project unavailable");
  const endDate = process.argv[3] ?? new Date().toISOString().slice(0, 10);
  const startDate = process.argv[2] ?? endDate;
  const report = await createFirstPartyReport({ startDate, endDate }, {
    now: Date.now, project, exclusions: process.env.FIRST_PARTY_REPORT_EXCLUSIONS,
    accountEnvironment: secret.startsWith("sk_live_") ? "production" : "non-production",
    accounts: offset => clerk.users.getUserList({ limit: 100, offset, orderBy: "+created_at" }),
    revenueCat: async path => {
      if (path.startsWith(`projects/${encodeURIComponent(project)}/customers?`)) {
        const query = new URL(path, "https://api.revenuecat.com/v2/").searchParams;
        const r = await listCustomers({ client, path: { project_id: project },
          query: { limit: 100, ...(query.get("starting_after") ? { starting_after: query.get("starting_after")! } : {}) } });
        if (r.error || !r.data) throw new Error("Customer read unavailable");
        return r.data;
      }
      const match = path.match(/\/customers\/([^/]+)\/subscriptions\?limit=100$/);
      if (!match) throw new Error("Read path unavailable");
      const r = await listSubscriptions({ client,
        path: { project_id: project, customer_id: decodeURIComponent(match[1]) }, query: { limit: 100 } });
      if (r.error || !r.data) throw new Error("Subscription read unavailable");
      return r.data;
    },
  });
  // This mode identifies the queried instance, not installed-app linkage proof.
  console.log(JSON.stringify({ credentialMode: secret.startsWith("sk_live_") ? "production" : "non-production",
    report }, null, 2));
}
main().catch(() => { console.log(JSON.stringify({ available: false,
  reason: "Read-only aggregate check unavailable; no provider error or customer record disclosed" })); process.exitCode = 1; });
