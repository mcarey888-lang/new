import { z } from "zod/v4";
import type { FirstPartyMetric, FirstPartySource, FirstPartyReport } from "@workspace/api-zod";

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
};
const listSchema = z.object({
  items: z.array(z.record(z.string(), z.unknown())),
  next_page: z.string().nullish(),
});
function metric(key: string, label: string, value: number | null,
  unit: FirstPartyMetric["unit"], scope: string): FirstPartyMetric {
  return { key, label, value, unit, scope };
}
const rcMetrics = (records: number | null, paid: number | null, excluded: number | null) => [
  metric("customerRecords", "RevenueCat customer records", records, "distinct_customers",
    "Current provider inventory; includes anonymous/free records, NOT installs or paying people"),
  metric("paidSubscriptions", "Subscriptions with verified positive production revenue", paid, "subscriptions",
    "Lifetime gross-payment evidence as of refresh, NOT first payments in the selected dates or net revenue"),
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
  const excluded = reportExclusions(d.exclusions);
  const sources: FirstPartySource[] = [];
  let accountsReady = false;
  try {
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
      reason: `Clerk instance: ${d.accountEnvironment ?? "unknown"}. Provider account creation dates; not installs, active users, consented Firebase events or ad attribution.`,
      metrics: [
        metric("newAccounts", "Clerk registrations in date window", inWindow.filter(u => !excluded.has(u.id)).length,
          "distinct_accounts", "UTC account createdAt; only evidenced exclusions removed; unclassified accounts are not confirmed customers"),
        metric("excludedAccounts", "Evidenced non-customer registrations excluded", inWindow.filter(u => excluded.has(u.id)).length,
          "distinct_accounts", "Explicit owner/family/reviewer/test classification with an evidence reference"),
      ] });
    accountsReady = true;
  } catch {
    sources.push({ provider: "clerk", status: "unavailable", checkedAt: new Date(d.now()),
      reason: "Clerk read access, stable complete inventory (maximum 1,000 accounts), or response validation unavailable.",
      metrics: [metric("newAccounts", "Clerk registrations in date window", null,
        "distinct_accounts", "Unavailable is not verified zero")] });
  }

  let revenueReason = "Production Clerk read/exclusion coverage and the RevenueCat project must be available in the same report.";
  try {
    if (!d.project || !accountsReady || d.accountEnvironment !== "production")
      throw new Error("Production identity exclusion coverage unavailable");
    const prefix = `projects/${encodeURIComponent(d.project)}`;
    revenueReason = "RevenueCat complete customer inventory unavailable (maximum 500 records / 45-second read budget).";
    const customerItems: Array<Record<string, unknown>> = [];
    let next: string | null = `${prefix}/customers?limit=100`;
    const visited = new Set<string>();
    for (let page = 0; next && page < 5; page++) {
      if (visited.has(next) || d.now() - now > 45_000) throw new Error("Read budget");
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
    const customers = new Set<string>();
    const subscriptions = new Map<string, { sub: Record<string, unknown>; excluded: boolean }>();
    let paid = 0, omitted = 0;
    revenueReason = "RevenueCat complete subscription/revenue evidence unavailable (100 subscriptions per record / 45-second read budget); no partial totals returned.";
    for (const customer of customerItems) {
      if (d.now() - now > 45_000) throw new Error("Read budget");
      if (typeof customer.id !== "string" || customers.has(customer.id)) throw new Error("Invalid customer");
      customers.add(customer.id);
      // BOTH environments are inspected. A store environment is never inferred
      // from entitlement access, app user ID, device, or last-seen app version.
      const page = listSchema.parse(await d.revenueCat(
        `${prefix}/customers/${encodeURIComponent(customer.id)}/subscriptions?limit=100`));
      if (page.next_page) throw new Error("Incomplete subscription history");
      for (const sub of page.items) {
        if (typeof sub.id !== "string") throw new Error("Invalid subscription");
        const omit = sub.environment === "sandbox" || sub.store === "promotional" || sub.store === "test_store" ||
            sub.ownership === "family_shared" || excluded.has(customer.id) ||
            typeof sub.customer_id === "string" && excluded.has(sub.customer_id) ||
            typeof sub.original_customer_id === "string" && excluded.has(sub.original_customer_id);
        const previous = subscriptions.get(sub.id);
        if (previous && JSON.stringify([previous.sub.environment, previous.sub.store, previous.sub.total_revenue_in_usd]) !==
            JSON.stringify([sub.environment, sub.store, sub.total_revenue_in_usd]))
          throw new Error("Subscription changed during inventory");
        subscriptions.set(sub.id, { sub, excluded: omit || previous?.excluded === true });
      }
    }
    // Exclusions are evaluated across every observed alias BEFORE counting.
    for (const { sub, excluded: omit } of subscriptions.values()) {
        if (omit) { omitted++; continue; }
        if (sub.environment !== "production" ||
            !["play_store", "app_store", "mac_app_store", "amazon", "stripe", "rc_billing"].includes(String(sub.store)) ||
            sub.ownership !== "purchased") throw new Error("Unclassified subscription");
        const revenue = sub.total_revenue_in_usd as { gross?: unknown } | undefined;
        if (!revenue || typeof revenue.gross !== "number" || !Number.isFinite(revenue.gross) || revenue.gross < 0)
          throw new Error("Missing revenue evidence");
        // Trial/access status alone never counts as payment. Positive historical
        // revenue may belong to an expired or renewed subscription, not a new payer.
        if (revenue.gross > 0) paid++;
    }
    sources.push({ provider: "revenuecat", status: "available", checkedAt: new Date(d.now()),
      reason: "Read-only RevenueCat inventory. Lifetime paid-subscription evidence is deliberately separate from the selected registration period.",
      metrics: rcMetrics(customers.size, paid, omitted) });
  } catch {
    sources.push({ provider: "revenuecat", status: "unavailable", checkedAt: new Date(d.now()),
      reason: revenueReason,
      metrics: rcMetrics(null, null, null) });
  }
  sources.push({ provider: "firebase", status: "unavailable", checkedAt: new Date(d.now()),
    reason: "No authenticated GA4 Data API/reporting connection is configured here. Use reviewed consented aggregate exports; historical missing events cannot be backfilled.",
    metrics: [metric("consentedFunnelUsers", "Consented Firebase funnel users", null, "distinct_customers",
      "Requires one evidenced ordered cohort and event/user definitions; independent account/payment totals cannot establish drop-off"),
      ...[
        ["onboarding_step_viewed.welcome", "Onboarding: welcome"],
        ["onboarding_step_viewed.paths", "Onboarding: paths"],
        ["onboarding_step_viewed.bank", "Onboarding: elevation bank"],
        ["onboarding_step_viewed.coach", "Onboarding: coach"],
        ["onboarding_step_viewed.intent", "Onboarding: intent"],
        ["onboarding_step_viewed.ready", "Onboarding: ready"],
        ["onboarding_completed", "Six-screen onboarding completed"],
        ["mode_selection_completed", "Legacy mode selection completed"],
        ["registration_attempt", "Registration attempts"],
        ["sign_up", "Successful new-account activation events"],
        ["login", "Returning sign-in events"],
        ["paywall_viewed", "Pricing visits"],
        ["membership_option_selected", "Paid or free plan choices"],
        ["paywall_purchase_started", "Checkout started"],
        ["paywall_purchase_cancelled", "Checkout cancelled"],
        ["paywall_purchase_failed", "Checkout failed"],
        ["paywall_access_confirmed", "Access confirmed, not payment evidence"],
      ].map(([key, label]) => metric(key, label, null, "events",
        "Unavailable event count, NOT unique users. Repeated events and unrelated cohorts cannot establish drop-off.")),
    ] });
  return { ...window, timeZone: "UTC", refreshedAt: new Date(d.now()), sources, limitations: [
    "These are separate provider populations, not a joined acquisition or drop-off funnel; no cross-provider conversion percentages.",
    "Account counts and RevenueCat anonymous/free customer records are not installs or genuine customers.",
    "Only explicit evidenced exclusions are removed; unclassified owner/family/reviewer/test identities are never guessed.",
    "Lifetime subscription revenue proves neither first-charge date nor unique first-paying people; first-payment ranking is unchanged.",
    "Refresh is manual, read-only and uncached; provider changes during pagination may require retry. No historical tracking backfill.",
  ] };
}
