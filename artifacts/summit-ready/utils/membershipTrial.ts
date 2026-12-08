import { tierForPackage } from "@workspace/membership";

/** Parse an ISO-8601 Play billing free-phase duration (e.g. P14D, P2W, P30D, P1M)
 *  into exact whole days. Returns null if missing, zero, or unrecognized. */
function parseIsoTrialDays(iso8601: unknown): number | null {
  if (typeof iso8601 !== "string") return null;
  const match = /^P(\d+)([DWM])$/.exec(iso8601.trim().toUpperCase());
  if (!match) return null;
  const count = Number(match[1]);
  if (!Number.isSafeInteger(count) || count <= 0) return null;
  const unit = match[2];
  if (unit === "D") return count;
  if (unit === "W") return count * 7;
  if (unit === "M") return count * 30;
  return null;
}

/** Advertise ONLY the actual verified, eligible free trial offer returned by the live store SDK.
 *  Supports standard 14-day intro trials and approved promotional trials (e.g. 30-day) for eligible
 *  paid tiers (Pro or Expeditions). Never hardcodes or promises a trial when store metadata disagrees
 *  or when eligibility is unconfirmed. */
export function verifiedTrialDays(
  platform: string,
  pkg: any,
  iosEligible = false,
): number | null {
  const offering = pkg?.presentedOfferingContext?.offeringIdentifier ?? pkg?.offeringIdentifier;
  const tier = tierForPackage(pkg?.identifier ?? "", offering);
  if (tier !== "pro" && tier !== "expeditions") return null;

  if (platform === "ios") {
    if (!iosEligible) return null;
    const intro = pkg?.product?.introPrice;
    if (intro?.price !== 0 || intro?.cycles !== 1) return null;
    const units = intro.periodNumberOfUnits;
    if (!Number.isSafeInteger(units) || units <= 0) return null;
    if (intro.periodUnit === "DAY") return units;
    if (intro.periodUnit === "WEEK") return units * 7;
    if (intro.periodUnit === "MONTH") return units * 30;
    return null;
  }

  if (platform === "android") {
    const period = pkg?.product?.defaultOption?.freePhase?.billingPeriod?.iso8601;
    return parseIsoTrialDays(period);
  }

  return null;
}
