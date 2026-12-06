/** Read-only provider aggregates/options, no customer records or raw errors. */
import { getUncachableRevenueCatClient } from "./revenueCatClient";
import { getOverviewMetrics, getChartOptions } from "@replit/revenuecat-sdk";
async function main() {
  const client = await getUncachableRevenueCatClient();
  const project = process.env.REVENUECAT_PROJECT_ID;
  if (!project) throw new Error("Missing project");
  const overview = await getOverviewMetrics({ client, path: { project_id: project } });
  const options = await getChartOptions({ client, path: { project_id: project, chart_name: "revenue" } });
  const aggregateReads = [];
  for (const suffix of [
    "charts/revenue?start_date=2026-11-29&end_date=2026-12-05&resolution=0&currency=USD&realtime=true",
    "charts/actives?start_date=2026-11-29&end_date=2026-12-05&resolution=0&realtime=true",
    "metrics/revenue?start_date=2026-11-29&end_date=2026-12-05&currency=USD&revenue_type=revenue",
  ]) {
    const result = await client.get({ url: `/projects/${encodeURIComponent(project)}/${suffix}` });
    aggregateReads.push({ kind: suffix.split("?")[0], status: result.response.status, data: result.data });
  }
  console.log(JSON.stringify({ checkedAt: new Date().toISOString(), overviewStatus: overview.response.status,
    metrics: overview.data?.metrics, optionsStatus: options.response.status,
    filters: options.data?.filters, selectors: options.data?.user_selectors,
    resolutions: options.data?.resolutions, aggregateReads }, null, 2));
}
main().catch(() => { console.log(JSON.stringify({ status: "unavailable", details: "Private provider error omitted" })); process.exitCode = 1; });
