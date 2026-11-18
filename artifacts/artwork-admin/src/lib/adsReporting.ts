import { z } from "zod";

const label = z.string().trim().min(1).max(140).refine(
  v => !/@|https?:|(?:sk|pk)_(?:live|test)_|bearer\s|[\u0000-\u001f]/i.test(v),
  "Use aggregate labels/references only, never personal data, links or credentials");
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v =>
  Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v);
const timestamp = z.string().datetime({ offset: true });
const count = z.number().int().nonnegative().max(1_000_000_000).nullable();
export const journeyStages = {
  firstOpens: "First opens",
  newRegistrations: "New registrations",
  returningSignIns: "Returning sign-ins",
  onboardingStep1: "Tour 1 · Higher Every Day",
  onboardingStep2: "Tour 2 · Two Ways to Go Higher",
  onboardingStep3: "Tour 3 · Every Metre Counts",
  onboardingStep4: "Tour 4 · Your AI Mountain Coach",
  onboardingStep5: "Tour 5 · What Brings You Here",
  onboardingStep6: "Tour 6 · You're Ready to Begin",
  onboardingTourCompleted: "Six-screen tour completed",
  legacyModeSelectionCompleted: "Legacy mode selection completed (not the tour)",
  pricingViewed: "Pricing choices viewed",
  exploreSelected: "Explore (free) selected",
  expeditionsSelected: "Expeditions selected",
  proSelected: "Pro selected",
  checkoutStarted: "Checkout started",
  checkoutCancelled: "Checkout cancelled",
  checkoutFailed: "Checkout failed",
} as const;
export type JourneyStage = keyof typeof journeyStages;
const observation = z.object({
  count: count.unwrap(),
  unit: z.enum(["distinct_installations", "distinct_accounts"]),
}).strict();
const journey = z.object({
  evidenceRef: label,
  stages: z.object(Object.fromEntries(journeyStagesKeys().map(key => [key, observation.nullable()])) as
    Record<JourneyStage, z.ZodNullable<typeof observation>>).partial().strict(),
}).strict();
export function journeyStagesKeys(): JourneyStage[] {
  return Object.keys(journeyStages) as JourneyStage[];
}
export type Journey = z.infer<typeof journey>;
const appWideJourneySchema = journey.extend({
  startDate: date, endDate: date,
  sourceLabel: label, sourceUpdatedAt: timestamp, reviewedAt: timestamp,
}).strict();
export type AppWideJourney = z.infer<typeof appWideJourneySchema>;
export const adSnapshotSchema = z.object({
  id: label, platform: z.enum(["reddit", "chatgpt", "google"]),
  level: z.enum(["campaign", "ad"]), campaignId: label, campaignName: label,
  adId: label.nullable(), adName: label.nullable(),
  startDate: date, endDate: date, currency: z.literal("GBP"),
  spendGBP: z.number().finite().nonnegative().max(1_000_000_000).nullable(),
  clicks: count, reportedInstalls: count, firstOpens: count,
  verifiedFirstPayingSubscribers: count,
  paidEvidence: z.enum(["unavailable", "server_receipt_aggregate", "provider_verified_aggregate"]),
  evidenceRef: label.nullable(),
  definition: z.literal("first_gross_paid_subscription"),
  attributionWindow: label,
  source: z.literal("reviewed_snapshot"), sourceLabel: label,
  sourceUpdatedAt: timestamp, reviewedAt: timestamp,
  coverage: z.enum(["complete", "partial", "unknown"]),
  reportingDelayHours: z.number().finite().nonnegative().max(8760).nullable(),
  attributedJourney: journey.optional(),
}).strict().superRefine((s, ctx) => {
  const deny = (message: string) => ctx.addIssue({ code: "custom", message });
  if (s.startDate > s.endDate) deny("Invalid report period");
  if (s.level === "ad" && (!s.adId || !s.adName)) deny("Ad reports require ad identity");
  if (s.level === "campaign" && (s.adId !== null || s.adName !== null)) deny("Campaign reports cannot also be ad reports");
  if (s.verifiedFirstPayingSubscribers !== null && (s.paidEvidence === "unavailable" || !s.evidenceRef))
    deny("Paid counts require reviewed first-payment aggregate evidence");
  if (s.paidEvidence === "unavailable" && s.evidenceRef !== null) deny("Unavailable evidence must not claim a reference");
  if (s.attributedJourney?.stages.firstOpens != null)
    deny("Use the existing ad firstOpens field; do not supply a second attributed count");
});
export type AdSnapshot = z.infer<typeof adSnapshotSchema>;
export const adReportSchema = z.object({ version: z.literal(1),
  snapshots: z.array(adSnapshotSchema).max(500),
  consentedAppWideJourney: appWideJourneySchema.optional(),
}).strict().superRefine((doc, ctx) => {
  if (doc.snapshots.length === 0 && !doc.consentedAppWideJourney)
    ctx.addIssue({ code: "custom", message: "Include an ad snapshot or a consented app-wide journey" });
  const appWide = doc.consentedAppWideJourney;
  if (appWide && appWide.startDate > appWide.endDate)
    ctx.addIssue({ code: "custom", message: "Invalid app-wide report period" });
  const ids = new Set<string>();
  for (let i = 0; i < doc.snapshots.length; i++) {
    const s = doc.snapshots[i];
    if (ids.has(s.id)) ctx.addIssue({ code: "custom", message: "Duplicate snapshot ID" });
    ids.add(s.id);
    for (const other of doc.snapshots.slice(0, i)) {
      if (other.platform === s.platform && other.level === s.level &&
          other.campaignId === s.campaignId && other.adId === s.adId &&
          s.startDate <= other.endDate && other.startDate <= s.endDate)
        ctx.addIssue({ code: "custom", message: "Overlapping reports for the same entity must be replaced, not added" });
    }
  }
});
export function parseAdDashboardReport(text: string, reviewed: boolean, now = Date.now()) {
  if (!reviewed) throw new Error("Confirm review of the aggregate report before import");
  if (new TextEncoder().encode(text).length > 1_000_000) throw new Error("Report exceeds 1 MB");
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { throw new Error("Use a valid aggregate JSON report"); }
  const result = adReportSchema.safeParse(raw);
  if (!result.success) throw new Error(result.error.issues[0]?.code === "custom" ?
    result.error.issues[0].message : "Report fields must match the aggregate template; personal records and credentials are not accepted");
  for (const s of [...result.data.snapshots, ...(result.data.consentedAppWideJourney ? [result.data.consentedAppWideJourney] : [])]) {
    if (Date.parse(s.sourceUpdatedAt) > now || Date.parse(s.reviewedAt) > now ||
        Date.parse(s.endDate + "T00:00:00Z") > now) throw new Error("Future report dates are not accepted");
  }
  return result.data;
}
export function parseAdReport(text: string, reviewed: boolean, now = Date.now()): AdSnapshot[] {
  return parseAdDashboardReport(text, reviewed, now).snapshots;
}
export type AdSort = "paid" | "clickCost" | "installCost";
export function comparisonGroup(s: AdSnapshot) {
  return JSON.stringify([s.level, s.startDate, s.endDate, s.attributionWindow, s.definition]);
}
export function adMetrics(s: AdSnapshot, now = Date.now()) {
  const reasons: string[] = [];
  if (s.verifiedFirstPayingSubscribers === null || s.paidEvidence === "unavailable" || !s.evidenceRef)
    reasons.push("Verified first-payment evidence unavailable");
  if (s.coverage !== "complete") reasons.push("Coverage is not complete");
  if (s.reportingDelayHours === null) reasons.push("Reporting delay unavailable");
  else {
    const settledAt = Date.parse(s.endDate + "T00:00:00Z") + (24 + s.reportingDelayHours) * 3600000;
    if (now < settledAt) reasons.push("Reporting window has not settled");
    if (Date.parse(s.sourceUpdatedAt) < settledAt)
      reasons.push("Source needs an update after the reporting delay");
  }
  if (Date.parse(s.reviewedAt) < Date.parse(s.sourceUpdatedAt))
    reasons.push("The updated source has not been reviewed");
  if (s.spendGBP === null) reasons.push("Spend unavailable");
  if (s.verifiedFirstPayingSubscribers === 0) reasons.push("No verified first paying subscribers");
  const paidRankable = reasons.length === 0;
  const ratio = (n: number | null) => s.spendGBP !== null && n !== null && n > 0 ? s.spendGBP / n : null;
  return { paidRankable, reasons, costPerPayingSubscriber: paidRankable ? ratio(s.verifiedFirstPayingSubscribers) : null,
    clickCost: ratio(s.clicks), installCost: ratio(s.reportedInstalls) };
}
/** Never silently compare different periods, hierarchy levels or attribution windows.
 * Never sum campaign and ad rows, or treat missing data as zero. */
export function sortAdReports(rows: AdSnapshot[], sort: AdSort, group: string, now = Date.now()) {
  return rows.filter(s => comparisonGroup(s) === group).slice().sort((a, b) => {
    const am = adMetrics(a, now), bm = adMetrics(b, now);
    const av = sort === "paid" ? am.costPerPayingSubscriber : am[sort];
    const bv = sort === "paid" ? bm.costPerPayingSubscriber : bm[sort];
    if (av === null || bv === null) return av === bv ? a.id.localeCompare(b.id) : av === null ? 1 : -1;
    return av - bv || a.id.localeCompare(b.id);
  });
}
