import { handoffAnalyticsEvent } from "./analytics";
import { onceMembershipAnalytics } from "./membershipAnalytics";
import { captureUsagePermission, usagePermissionCurrent } from "./privacy";

/** SDK client actions only. Even production completion is NOT first-paid proof.
 * Sandbox/unknown environments never use the production purchase event names.
 * Entitlement access is deliberately not decided here.
 */
export async function reportPurchaseUsage(
  owner: string | null | undefined,
  entitlement: { productIdentifier: string; latestPurchaseDate: string; periodType: string; isSandbox?: boolean },
  tier: "explore" | "expeditions" | "pro",
  upgrade: boolean,
) {
  const permission = captureUsagePermission();
  if (!owner || permission === null || !entitlement.latestPurchaseDate) return;
  const environment = entitlement.isSandbox === true ? "sandbox"
    : entitlement.isSandbox === false ? "production" : "unverified";
  const trial = entitlement.periodType === "TRIAL";
  const events = environment === "sandbox" ? [trial ? "test_trial_started" : "test_purchase_completed"]
    : environment === "unverified" ? ["purchase_environment_unverified"]
    : trial ? ["trial_started"] : ["subscription_purchase_completed", "purchase_completed"];
  events.push("subscription_access_confirmed");
  if (upgrade) events.push("expeditions_to_pro_upgrade");
  const identity = `${entitlement.productIdentifier}_${entitlement.latestPurchaseDate}_${environment}`;
  for (const event of events) {
    if (!usagePermissionCurrent(permission)) return;
    await onceMembershipAnalytics(owner, event, identity, () =>
      handoffAnalyticsEvent(event, { tier, environment }));
  }
}
