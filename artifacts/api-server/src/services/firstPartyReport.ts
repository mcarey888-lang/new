import { z } from "zod/v4";
import type { FirstPartyMetric, FirstPartySource, FirstPartyReport } from "@workspace/api-zod";
import { firebaseReport } from "./ga4Report";
import { REPORT_CLERK_INSTANCE, ReportingAccessError, type GaRead } from "./firstPartyConnections";
import { revenueCatAggregates } from "./revenueCatReport";

const DAY = 86_400_000;
const exclusion = z.object({
  reason: z.enum(["owner", "family", "reviewer", "test"]),
  evidenceRef: z.string().trim().min(1).max(160),
}).strict();
const exclusions = z.record(z.string().min(1).max(1500), exclusion);
export function reportExclusions(raw?: string): Set<string> {
  // Invalid exclusion configuration must never silently include known tests.
  return new Set(Object.keys(exclusions.parse(JSON.parse(raw || "{}"))));
}
export const reportWindowSchema = z.object({
  startDate: z.iso.date(), endDate: z.iso.date(),
}).strict().refine(v => {
  const a = Date.parse(v.startDate), b = Date.parse(v.endDate);
  return a <= b && b - a < 31 * DAY;
}, "Use an inclusive UTC date window of at most 31 days");
export type AccountObservation = {
  id: string; createdAt: number;
  privateMetadata?: Record<string, unknown>;
};
type Dependencies = {
  now(): number;
  accounts(offset: number): Promise<{ data: AccountObservation[]; totalCount: number }>;
  revenueCat(path: string): Promise<unknown>;
  project?: string;
  exclusions?: string;
  accountEnvironment?: "production" | "non-production" | "unknown";
  ga4?: GaRead;
};
const listSchema = z.object({
  items: z.array(z.record(z.string(), z.unknown())),
  next_page: z.string().nullish(),
});
function metric(key: string, label: string, value: number | null,
  unit: FirstPartyMetric["unit"], scope: string): FirstPartyMetric {
  return { key, label, value, unit, scope };
}
const rcMetrics = (records: number | null, observed: number | null, paid: number | null, excluded: number | null,
  identityCoverage: boolean) => [
  metric("customerRecords", "RevenueCat customer inventory records", records, "records",
    "Current provider inventory; includes anonymous/free records, NOT installs or paying people"),
  metric("observedPaidSubscriptionRecords", "Production subscription records reporting positive lifetime gross revenue — UNFILTERED identities",
    observed, "subscriptions", "Production purchased store records only; sandbox/test/promotional/family-share removed. Owner/family/reviewer/test identities may remain. Not active paying people, dated payments or net revenue."),
  metric("paidSubscriptions", "Positive-revenue subscription records after evidenced identity exclusions", paid, "subscriptions",
    identityCoverage ? "Observed aliases and explicit production Clerk/exclusion evidence only; unclassified identities remain. NOT verified genuine customers or first payments." :
      "Unavailable identity exclusion coverage; independent UNFILTERED production observation remains above."),
  metric("excludedSubscriptions", "Evidenced non-customer subscriptions excluded", excluded, "subscriptions",
    "Sandbox, promotional/test stores, family sharing or explicitly evidenced excluded accounts"),
  metric("firstPaidInWindow", "Genuinely first paying subscribers in date window", null, "distinct_customers",
    "Unavailable: full priced transaction history, alias reconciliation and first-charge dates are required"),
];

/** Read-only provider adapter. No customer identifiers, metadata or raw errors
 * leave this boundary; no records are written or joined into a funnel cohort.
 */
export async function createFirstPartyReport(input: { startDate: string; endDate: string },
  d: Dependencies): Promise<FirstPartyReport> {
  const window = reportWindowSchema.parse(input);
  const now = d.now();
  const from = Date.parse(window.startDate), until = Date.parse(window.endDate) + DAY;
  if (from > now || Date.parse(window.endDate) > now) throw new Error("Future report dates");
  let exclusionConfigurationValid = true;
  const excluded = (() => { try { return reportExclusions(d.exclusions); }
    catch { exclusionConfigurationValid = false; return new Set<string>(); } })();
  const sources: FirstPartySource[] = [];
  let accountsReady = false;
  try {
    if (d.accountEnvironment !== "production") throw new ReportingAccessError("wrong_instance");
    // Full bounded inventory allows evidenced exclusions to carry to RevenueCat.
    // No email/name/device-model heuristics or inferred family relationships.
    const accounts = new Map<string, AccountObservation>();
    let expected: number | undefined;
    for (let offset = 0; offset < 1000; offset += 100) {
      const page = await d.accounts(offset);
      if (!Number.isSafeInteger(page.totalCount) || page.totalCount < 0 ||
          page.totalCount > 1000 || page.data.length > 100 ||
          expected !== undefined && expected !== page.totalCount)
        throw new Error("Incomplete inventory");
      expected = page.totalCount;
      for (const user of page.data) {
        if (!user.id || !Number.isFinite(user.createdAt) || accounts.has(user.id))
          throw new Error("Invalid account observation");
        accounts.set(user.id, user);
        if (exclusion.safeParse(user.privateMetadata?.measurementExclusion).success)
          excluded.add(user.id);
      }
      if (accounts.size === expected) break;
      if (page.data.length < 100 || offset === 900) throw new Error("Incomplete inventory");
    }
    if (accounts.size !== expected) throw new Error("Incomplete inventory");
    const inWindow = [...accounts.values()].filter(u => u.createdAt >= from && u.createdAt < until);
    sources.push({ provider: "clerk", status: "available", checkedAt: new Date(d.now()),
      reason: `Production Clerk reporting, expected instance ${REPORT_CLERK_INSTANCE}. Provider account creation dates; not installs, active users, consented Firebase events or ad attribution.`,
      timeZone: "UTC", coverage: "Complete bounded account inventory at read time.",
      exclusionStatus: exclusionConfigurationValid
        ? "Explicit evidenced exclusions only; unclassified accounts are UNFILTERED, not confirmed customers."
        : "INVALID private exclusion configuration: filtered figures withheld; independently observed UNFILTERED accounts remain usable.",
      metrics: [
        metric("observedNewAccounts", "Production Clerk registrations in date window — UNFILTERED", inWindow.length,
          "distinct_accounts", "UTC createdAt; all observed accounts, NOT installs, active users or genuine customer acquisition"),
        metric("newAccounts", "Clerk registrations after evidenced exclusions", exclusionConfigurationValid ? inWindow.filter(u => !excluded.has(u.id)).length : null,
          "distinct_accounts", "UTC account createdAt; only evidenced exclusions removed; unclassified accounts are not confirmed customers"),
        metric("excludedAccounts", "Evidenced non-customer registrations excluded", exclusionConfigurationValid ? inWindow.filter(u => excluded.has(u.id)).length : null,
          "distinct_accounts", "Explicit owner/family/reviewer/test classification with an evidence reference"),
      ] });
    accountsReady = true;
  } catch (error) {
    const code = error instanceof ReportingAccessError ? error.code : "provider";
    sources.push({ provider: "clerk", status: "unavailable", checkedAt: new Date(d.now()),
      reason: `Production Clerk report unavailable (${code}); development is never substituted for production.`,
      timeZone: "UTC", coverage: "No verified production account count for this request.",
      requiredAction: `Connect the existing Clerk integration to production instance ${REPORT_CLERK_INSTANCE}. This reporting adapter exposes only GET /instance and GET /users; do not change sign-in keys/settings. An existing dedicated FIRST_PARTY_CLERK_SECRET_KEY is also supported through Secrets. Wrong-instance or rejected credentials fail closed.`,
      metrics: [metric("newAccounts", "Clerk registrations in date window", null,
        "distinct_accounts", "Unavailable is not verified zero")] });
  }

  const identityCoverage = accountsReady && d.accountEnvironment === "production" && exclusionConfigurationValid;
  const aggregate = d.project ? await revenueCatAggregates(window, d.revenueCat, d.project, d.now) : undefined;
  let revenueReason = "RevenueCat project or authenticated read access unavailable.";
  let customerCount: number | null = null, observedPaid: number | null = null;
  let paidAfterExclusions: number | null = null, excludedCount: number | null = null;
  const revenueStarted = d.now(); // Clerk latency cannot spend RevenueCat's independent budget.
  if (!aggregate) { try {
    if (!d.project) throw new Error("RevenueCat project unavailable");
    const prefix = `projects/${encodeURIComponent(d.project)}`;
    revenueReason = "RevenueCat complete customer inventory unavailable (maximum 500 records / 45-second read budget).";
    const customerItems: Array<Record<string, unknown>> = [];
    let next: string | null = `${prefix}/customers?limit=100`;
    const visited = new Set<string>();
    for (let page = 0; next && page < 5; page++) {
      if (visited.has(next) || d.now() - revenueStarted > 45_000) throw new Error("Read budget");
      visited.add(next);
      const result = listSchema.parse(await d.revenueCat(next));
      if (result.items.length > 100) throw new Error("Invalid inventory");
      customerItems.push(...result.items);
      next = null;
      if (result.next_page) {
        const url = new URL(result.next_page, "https://api.revenuecat.com");
        if (url.origin !== "https://api.revenuecat.com" ||
            url.pathname !== `/v2/${prefix}/customers` ||
            [...url.searchParams.keys()].some(k => !["limit", "starting_after"].includes(k)))
          throw new Error("Untrusted pagination");
        next = `${prefix}/customers${url.search}`;
      }
    }
    if (next) throw new Error("Incomplete inventory");
    // Inventory remains useful even if subscription-level evidence later fails.
    if (new Set(customerItems.map(c => c.id)).size !== customerItems.length ||
        customerItems.some(c => typeof c.id !== "string" || !c.id)) throw new Error("Invalid customer");
    customerCount = customerItems.length;
    const customers = new Set<string>();
    const subscriptions = new Map<string, { sub: Record<string, unknown>; technical: boolean; excluded: boolean }>();
    let paid = 0, observed = 0, omitted = 0, index = 0, failed = false;
    revenueReason = "RevenueCat complete subscription/revenue evidence unavailable (100 subscriptions per record / 45-second read budget); no partial totals returned.";
    const worker = async () => { while (!failed && index < customerItems.length) {
      const customer = customerItems[index++];
      try {
      if (d.now() - revenueStarted > 45_000) throw new Error("Read budget");
      if (typeof customer.id !== "string" || customers.has(customer.id)) throw new Error("Invalid customer");
      customers.add(customer.id);
      // BOTH environments are inspected. A store environment is never inferred
      // from entitlement access, app user ID, device, or last-seen app version.
      const page = listSchema.parse(await d.revenueCat(
        `${prefix}/customers/${encodeURIComponent(customer.id)}/subscriptions?limit=100`));
      if (page.next_page) throw new Error("Incomplete subscription history");
      for (const sub of page.items) {
        if (typeof sub.id !== "string") throw new Error("Invalid subscription");
        const technical = sub.environment === "sandbox" || sub.store === "promotional" || sub.store === "test_store" ||
            sub.ownership === "family_shared";
        const omit = excluded.has(customer.id) ||
            typeof sub.customer_id === "string" && excluded.has(sub.customer_id) ||
            typeof sub.original_customer_id === "string" && excluded.has(sub.original_customer_id);
        const previous = subscriptions.get(sub.id);
        if (previous && JSON.stringify([previous.sub.environment, previous.sub.store, previous.sub.ownership, previous.sub.total_revenue_in_usd]) !==
            JSON.stringify([sub.environment, sub.store, sub.ownership, sub.total_revenue_in_usd]))
          throw new Error("Subscription changed during inventory");
        subscriptions.set(sub.id, { sub, technical: technical || previous?.technical === true,
          excluded: omit || previous?.excluded === true });
      }
      } catch (error) { failed = true; throw error; }
    }};
    // Four bounded read-only workers; wait for all to settle before returning.
    // Stops scheduling new work on failure; never returns a partial paid total.
    const settled = await Promise.allSettled(Array.from({ length: Math.min(4, customerItems.length) }, worker));
    if (settled.some(s => s.status === "rejected")) throw new Error("Incomplete subscription evidence");
    // Exclusions are evaluated across every observed alias BEFORE counting.
    for (const { sub, technical, excluded: omit } of subscriptions.values()) {
        if (technical) { omitted++; continue; }
        if (sub.environment !== "production" ||
            !["play_store", "app_store", "mac_app_store", "amazon", "stripe", "rc_billing"].includes(String(sub.store)) ||
            sub.ownership !== "purchased") throw new Error("Unclassified subscription");
        const revenue = sub.total_revenue_in_usd as { gross?: unknown } | undefined;
        if (!revenue || typeof revenue.gross !== "number" || !Number.isFinite(revenue.gross) || revenue.gross < 0)
          throw new Error("Missing revenue evidence");
        // Trial/access status alone never counts as payment. Positive historical
        // revenue may belong to an expired or renewed subscription, not a new payer.
        if (omit) omitted++;
        if (revenue.gross > 0) { observed++; if (!omit) paid++; }
    }
    observedPaid = observed; paidAfterExclusions = identityCoverage ? paid : null; excludedCount = omitted;
    revenueReason = "Production charts unavailable; independent bounded inventory fallback. Positive production gross-revenue records are lifetime evidence, not first payments or unique people.";
  } catch {
    // A provider/identity failure never manufactures zero or discards completed
    // independent inventory evidence. Incomplete paid evidence remains null.
  } }
  sources.push(aggregate ?? { provider: "revenuecat", status: customerCount !== null ? "available" : "unavailable",
    checkedAt: new Date(d.now()), reason: revenueReason, timeZone: "UTC (inventory as of refresh, NOT date-window transactions)",
    coverage: observedPaid === null ? "PARTIAL or unavailable subscription evidence; any completed inventory count remains usable." :
      "Complete bounded inventory/subscription read; 500 customer records, 100 subscriptions per record, 45-second read budget.",
    exclusionStatus: identityCoverage ? "Explicit production Clerk/config evidence removed in filtered metric only; unclassified identities still remain. UNFILTERED observation is separately labelled." :
      "UNFILTERED identity coverage: production Clerk exclusions unavailable. Raw production subscription evidence is independent and may include owner/family/reviewer/test.",
    metrics: rcMetrics(customerCount, observedPaid, paidAfterExclusions, excludedCount, identityCoverage) });
  sources.push(await firebaseReport(window, d.ga4, d.now));
  return { ...window, timeZone: "UTC", refreshedAt: new Date(d.now()), sources, limitations: [
    ...(exclusionConfigurationValid ? [] : ["Private exclusion configuration is invalid. Only explicitly UNFILTERED observations are usable; identity-filtered figures are withheld."]),
    "These are separate provider populations, not a joined acquisition or drop-off funnel; no cross-provider conversion percentages.",
    "Account counts and RevenueCat anonymous/free customer records are not installs or genuine customers.",
    "Only explicit evidenced exclusions are removed; unclassified owner/family/reviewer/test identities are never guessed.",
    "Lifetime subscription revenue proves neither first-charge date nor unique first-paying people; first-payment ranking is unchanged.",
    "Firebase dates use its property timezone; Clerk dates use UTC; RevenueCat inventory is lifetime/as-of, not selected-window transactions.",
    "Refresh is manual and read-only; provider changes during pagination may require retry. No historical tracking backfill.",
  ] };
}
