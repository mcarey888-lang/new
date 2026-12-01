import AsyncStorage from "@react-native-async-storage/async-storage";
import { handoffAnalyticsEvent } from "./analytics";
import { captureUsagePermission, usagePermissionCurrent } from "./privacy";

const pending = new Set<string>();

/** Owner-scoped milestone/receipt deduplication. Identity stays local, never in
 * marketing properties. Only non-sensitive, explicitly supplied properties go out. */
export async function onceMembershipAnalytics(
  owner: string | null | undefined, event: string, identity: string,
  emit: () => Promise<unknown>,
) {
  const permission = captureUsagePermission();
  if (permission === null) return; // Never defer/replay a pre-consent action.
  const key = `membership_analytics_${owner ?? "guest"}_${event}_${identity}`;
  if (pending.has(key)) return;
  pending.add(key);
  try {
    if (await AsyncStorage.getItem(key)) return;
    if (!usagePermissionCurrent(permission)) return;
    const sdkResolved = await emit();
    // A swallowed/blocked/failed call (or an account/consent change) is not
    // successful handoff. No automatic retry: only a fresh eligible action.
    if (sdkResolved === true && usagePermissionCurrent(permission))
      await AsyncStorage.setItem(key, "1");
  } catch {
    // Analytics must never block or invalidate an activity/purchase.
  } finally {
    pending.delete(key);
  }
}

export function logMembershipOnce(
  owner: string | null | undefined, event: string,
  properties: Record<string, string | number | boolean> = {}, identity = "first",
) {
  return onceMembershipAnalytics(owner, event, identity, () => handoffAnalyticsEvent(event, properties));
}
