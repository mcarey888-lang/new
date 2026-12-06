import { z } from "zod/v4";
import type { FirstPartyMetric, FirstPartySource } from "@workspace/api-zod";
const DAY = 86_400_000;
const stamp = (n: number) => n < 1e12 ? n * 1000 : n; // Provider charts currently return epoch seconds.
const chart = z.object({
  object: z.literal("chart_data"), category: z.string(), resolution: z.literal("day"),
  start_date: z.number(), end_date: z.number(), last_computed_at: z.number().nullable().optional(),
  measures: z.array(z.object({ display_name: z.string(), unit: z.string() })),
  values: z.array(z.object({ cohort: z.number(), measure: z.number().int(), value: z.number().finite(),
    incomplete: z.boolean() })),
  segments: z.array(z.unknown()).nullable().optional(),
  unsupported_params: z.unknown().optional(),
  yaxis_currency: z.string().optional(), user_selectors: z.record(z.string(), z.unknown()).optional(),
});
export function chartMeasure(raw: unknown, window: { startDate: string; endDate: string },
  category: "revenue" | "actives", measureName: string): { value: number | null; computedAt: string } {
  const c = chart.parse(raw), from = Date.parse(window.startDate), end = Date.parse(window.endDate);
  if (c.category !== category || stamp(c.start_date) !== from || stamp(c.end_date) !== end ||
      c.segments?.length || c.unsupported_params && JSON.stringify(c.unsupported_params) !== "[]")
    throw new Error("Unverified chart scope");
  if (category === "revenue" && (c.yaxis_currency !== "USD" || c.user_selectors?.revenue_type !== "revenue"))
    throw new Error("Wrong revenue definition");
  const ix = c.measures.findIndex(m => m.display_name === measureName && m.unit === "#");
  if (ix < 0) throw new Error("Transaction-backed count missing");
  const points = c.values.filter(v => v.measure === ix);
  const byDay = new Map(points.map(p => [stamp(p.cohort), p]));
  if (byDay.size !== points.length || points.some(p => stamp(p.cohort) < from || stamp(p.cohort) > end ||
      !Number.isSafeInteger(p.value) || p.value < 0)) throw new Error("Invalid chart points");
  let complete = true, sum = 0;
  for (let date = from; date <= end; date += DAY) {
    const p = byDay.get(date);
    if (!p || p.incomplete) complete = false;
    else sum += p.value;
  }
  return { value: complete ? (category === "actives" ? byDay.get(end)!.value : sum) : null,
    computedAt: c.last_computed_at == null ? "provider did not supply a computation timestamp" :
      new Date(stamp(c.last_computed_at)).toISOString() };
}
const money = z.object({ object: z.literal("revenue_metric"), start_date: z.string(), end_date: z.string(),
  currency: z.literal("USD"), revenue_type: z.literal("revenue"), value: z.number().finite() });
const metric = (key: string, label: string, value: number | null, unit: FirstPartyMetric["unit"],
  scope: string): FirstPartyMetric => ({ key, label, value, unit, scope });
/** RevenueCat documents Charts as production transactions only, UTC:
 * https://www.revenuecat.com/docs/dashboard-and-metrics/charts
 * These are provider aggregates, NOT identity-filtered people or first payers.
 */
export async function revenueCatAggregates(window: { startDate: string; endDate: string },
  read: (path: string) => Promise<unknown>, project: string, now: () => number): Promise<FirstPartySource | undefined> {
  const prefix = `projects/${encodeURIComponent(project)}`;
  const dates = new URLSearchParams({ start_date: window.startDate, end_date: window.endDate });
  let transactions: number | null = null, actives: number | null = null, revenue: number | null = null;
  let available = 0;
  const freshness: string[] = [];
  try {
    const result = chartMeasure(await read(`${prefix}/charts/revenue?${dates}&resolution=0&realtime=true&currency=USD`),
      window, "revenue", "Transactions");
    transactions = result.value; available++; freshness.push(`Transactions: ${result.computedAt}.`);
  } catch { /* Independent count/revenue/snapshot availability; never fabricate zero. */ }
  try {
    const r = money.parse(await read(`${prefix}/metrics/revenue?${dates}&currency=USD&revenue_type=revenue`));
    if (r.start_date !== window.startDate || r.end_date !== window.endDate) throw new Error("Wrong revenue dates");
    revenue = r.value; available++;
  } catch { /* A permission/timeout/unsupported endpoint leaves only this amount unknown. */ }
  try {
    const result = chartMeasure(await read(`${prefix}/charts/actives?${dates}&resolution=0&realtime=true`),
      window, "actives", "Actives");
    actives = result.value; available++; freshness.push(`Active snapshot: ${result.computedAt}.`);
  } catch { /* No sum of daily stock counts and no inference from free entitlements. */ }
  if (!available) return undefined;
  const scope = `${window.startDate}–${window.endDate}, inclusive UTC. RevenueCat production transaction-backed provider aggregates, UNFILTERED identities.`;
  return { provider: "revenuecat", status: "available", checkedAt: new Date(now()), timeZone: "UTC",
    reason: "Independent authenticated RevenueCat production Charts/Metrics API; not dependent on Clerk.",
    coverage: `${scope} ${freshness.join(" ")} Current-day data may still arrive; no individual-transaction or owner/test identity reconciliation. ${transactions === null || revenue === null || actives === null ? "PARTIAL: one or more metrics unavailable/incomplete." : "All three requested aggregates returned."}`,
    exclusionStatus: "UNFILTERED owner/family/reviewer/test identities, even if Clerk is connected. Production charts exclude sandbox. Provider chart definitions exclude free entitlements/family sharing from Actives; these are subscription records, not unique people.",
    metrics: [
      metric("productionTransactions", "Production paid transactions in date window — UNFILTERED", transactions, "transactions",
        `${scope} Paid subscription and one-time transaction count; renewals included, ad revenue excluded, refunds do not reduce count. NOT unique or first-paying subscribers.`),
      metric("productionRevenueUSD", "Production revenue in date window (USD) — UNFILTERED", revenue, "USD",
        `${scope} Provider revenue definition: includes refunds/payment adjustments and may include ad revenue; NOT proceeds, not first-payment count. Taken from date-echoed authoritative revenue metric, never inferred from entitlement/price.`),
      metric("productionActiveSubscriptions", "Production active paid subscription records at window end — UNFILTERED", actives, "subscriptions",
        `${scope} End-of-day snapshot, never a sum of daily stock values. Billing recovery/auto-renew-off access may remain; not unique people or new payments.`),
      metric("firstPaidInWindow", "Genuinely first paying subscribers in date window", null, "distinct_customers",
        "Unavailable without first-charge/alias/identity reconciliation; production transactions include renewals and repeat purchases."),
    ] };
}
