import { z } from "zod/v4";
import type { FirstPartySource, FirstPartyMetric } from "@workspace/api-zod";
import { REPORT_PROPERTY, ReportingAccessError, type GaRead } from "./firstPartyConnections";

export const GA_EVENTS = ["first_open", "app_ready", "session_start", "screen_view", "registration_attempt",
  "sign_up", "login", "onboarding_step_viewed", "onboarding_completed", "onboarding_skipped",
  "mode_selection_completed", "paywall_viewed", "membership_option_selected",
  "membership_billing_period_selected", "paywall_purchase_started", "paywall_purchase_cancelled",
  "paywall_purchase_failed", "paywall_purchase_unverified", "paywall_access_confirmed", "paywall_restore"] as const;
export const GA_STEPS = ["welcome", "paths", "bank", "coach", "intent", "ready"] as const;
const header = z.object({ name: z.string() });
const response = z.object({
  dimensionHeaders: z.array(header).default([]), metricHeaders: z.array(header),
  rows: z.array(z.object({
    dimensionValues: z.array(z.object({ value: z.string() })).default([]),
    metricValues: z.array(z.object({ value: z.string() })),
  })).default([]),
  rowCount: z.number().int().nonnegative().default(0),
  metadata: z.object({
    timeZone: z.string().min(1), subjectToThresholding: z.boolean().optional(),
    dataLossFromOtherRow: z.boolean().optional(), emptyReason: z.string().optional(),
    samplingMetadatas: z.array(z.unknown()).optional(),
    dataTruncationReasons: z.array(z.unknown()).optional(),
    schemaRestrictionResponse: z.object({ activeMetricRestrictions: z.array(z.unknown()).optional() }).optional(),
  }),
});
function number(raw: string) {
  if (!/^\d+$/.test(raw) || !Number.isSafeInteger(Number(raw))) throw new Error("Invalid aggregate");
  return Number(raw);
}
const reported = (n: number | undefined, limited: boolean) =>
  n === undefined ? (limited ? null : 0) : limited && n === 0 ? null : n;
function parse(raw: unknown, dimensions: string[]) {
  const r = response.parse(raw);
  if (r.metricHeaders.map(h => h.name).join() !== "eventCount,totalUsers" ||
      r.dimensionHeaders.map(h => h.name).join() !== dimensions.join() ||
      r.rows.some(row => row.dimensionValues.length !== dimensions.length || row.metricValues.length !== 2))
    throw new Error("Unexpected reporting schema");
  new Intl.DateTimeFormat("en", { timeZone: r.metadata.timeZone }); // Validate, never render arbitrary provider text.
  const limited = r.metadata.subjectToThresholding || r.metadata.dataLossFromOtherRow ||
    !!r.metadata.emptyReason || !!r.metadata.samplingMetadatas?.length ||
    !!r.metadata.dataTruncationReasons?.length ||
    !!r.metadata.schemaRestrictionResponse?.activeMetricRestrictions?.length || r.rowCount !== r.rows.length;
  const rows = r.rows.map(row => ({ dimensions: row.dimensionValues.map(v => v.value),
    events: number(row.metricValues[0].value), users: number(row.metricValues[1].value) }));
  return { rows, limited: !!limited, timeZone: r.metadata.timeZone };
}
const metric = (key: string, label: string, value: number | null,
  unit: FirstPartyMetric["unit"], scope: string): FirstPartyMetric => ({ key, label, value, unit, scope });
const unfiltered = "UNFILTERED identities: existing GA4 property filters only; no independent owner/family/reviewer/test exclusion. Aggregate receipt cannot audit consent.";

export async function firebaseReport(window: { startDate: string; endDate: string },
  read: GaRead | undefined, now: () => number): Promise<FirstPartySource> {
  const base = { provider: "firebase" as const, exclusionStatus: unfiltered };
  try {
    if (!read) throw new ReportingAccessError("missing");
    const common = { dateRanges: [window], metrics: [{ name: "eventCount" }, { name: "totalUsers" }],
      limit: "1000", returnPropertyQuota: true };
    const totals = parse(await read(common), []);
    const events = parse(await read({ ...common, dimensions: [{ name: "eventName" }],
      dimensionFilter: { filter: { fieldName: "eventName", inListFilter: { values: [...GA_EVENTS] } } } }), ["eventName"]);
    if (totals.timeZone !== events.timeZone || totals.rows.length > 1) throw new Error("Inconsistent reporting");
    const byEvent = new Map<string, { events: number; users: number }>();
    for (const row of events.rows) {
      const name = row.dimensions[0];
      if (!(GA_EVENTS as readonly string[]).includes(name) || byEvent.has(name)) throw new Error("Unexpected event aggregate");
      byEvent.set(name, row);
    }
    const scope = `${window.startDate}–${window.endDate}, inclusive in GA4 property timezone ${totals.timeZone}. Reported counts, not ordered cohort/drop-off. Missing rows are zero only in a complete response; provider processing lag still applies.`;
    const metrics = [
      metric("allEvents", "All property events", reported(totals.rows[0]?.events, totals.limited), "events", scope),
      metric("allUsers", "Property totalUsers", reported(totals.rows[0]?.users, totals.limited), "distinct_users",
        `${scope} GA4 reporting identity, not accounts, people or installs. Never sum users across event rows.`),
      ...GA_EVENTS.flatMap(name => [
        metric(`${name}.events`, `${name}: eventCount`, reported(byEvent.get(name)?.events, events.limited), "events", scope),
        metric(`${name}.users`, `${name}: totalUsers`, reported(byEvent.get(name)?.users, events.limited), "distinct_users", scope),
      ]),
    ];
    let stepsAvailable = false, stepsLimited = true;
    try {
      const steps = parse(await read({ ...common,
        dimensions: [{ name: "eventName" }, { name: "customEvent:step" }],
        dimensionFilter: { filter: { fieldName: "eventName",
          stringFilter: { matchType: "EXACT", value: "onboarding_step_viewed" } } },
      }), ["eventName", "customEvent:step"]);
      if (steps.timeZone !== totals.timeZone) throw new Error("Inconsistent timezone");
      stepsLimited = steps.limited;
      const stepMetrics: FirstPartyMetric[] = [];
      for (const step of GA_STEPS) {
        const matching = steps.rows.filter(r => r.dimensions[0] === "onboarding_step_viewed" && r.dimensions[1] === step);
        if (matching.length > 1) throw new Error("Duplicate step");
        stepMetrics.push(metric(`step.${step}.events`, `Onboarding ${step}: eventCount`,
          reported(matching[0]?.events, stepsLimited), "events", scope),
        metric(`step.${step}.users`, `Onboarding ${step}: totalUsers`,
          reported(matching[0]?.users, stepsLimited), "distinct_users", scope));
      }
      metrics.push(...stepMetrics); stepsAvailable = true;
    } catch { /* Optional custom dimension unavailable: keep successful core reports. */ }
    return { ...base, status: "available", checkedAt: new Date(now()), metrics,
      timeZone: totals.timeZone,
      reason: `Authenticated GA4 Data API, property ${REPORT_PROPERTY}. Reported events/users only, never a matched funnel.`,
      coverage: `${totals.limited || events.limited ? "PARTIAL: thresholding/sampling/restrictions/truncation; absent rows are unknown." :
        "Complete returned core aggregate rows; no cohort ordering or consent audit."} Onboarding step dimension: ${stepsAvailable ? (stepsLimited ? "partial" : "available") : "unavailable"}. Provider processing lag and historical instrumentation gaps remain.`,
      requiredAction: stepsAvailable ? "" : "For onboarding step detail, verify event-scoped custom dimension step is registered in this property; it cannot backfill older unregistered detail. Event totals/users above remain usable.",
    };
  } catch (error) {
    const code = error instanceof ReportingAccessError ? error.code : "provider";
    const actions: Record<string, string> = {
      missing: `No authorized GA4 connection is installed. Grant an existing Google service account Viewer on property ${REPORT_PROPERTY}, enable Analytics Data API in its existing project, then save its JSON privately as FIRST_PARTY_GA4_SERVICE_ACCOUNT_JSON in workspace Secrets. No billing/BigQuery is needed.`,
      configuration: "FIRST_PARTY_GA4_SERVICE_ACCOUNT_JSON is present but not valid service-account JSON; replace it through workspace Secrets, never chat.",
      unauthorized: "Google rejected authentication; verify the saved service-account credential privately.",
      forbidden: `Google refused report access. Verify Viewer access on property ${REPORT_PROPERTY} and that Analytics Data API is enabled in the credential's Google project.`,
      quota: "GA4 reporting quota reached; wait and refresh manually. No automatic polling is enabled.",
      provider: "GA4 reporting failed response/schema/timeout validation; retry manually. No provider response body is exposed.",
    };
    return { ...base, status: "unavailable", checkedAt: new Date(now()), reason: `GA4 read unavailable (${code}), not zero.`,
      requiredAction: actions[code], coverage: "No authenticated aggregate result available for this request.",
      metrics: [metric("allEvents", "All property events", null, "events", "Unavailable is not zero"),
        metric("allUsers", "Property totalUsers", null, "distinct_users", "Unavailable is not zero")] };
  }
}
