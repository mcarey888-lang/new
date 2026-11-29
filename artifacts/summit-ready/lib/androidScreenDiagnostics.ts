import { Platform } from "react-native";
import { nativeAnalyticsAvailable } from "./nativeAnalyticsAvailable";

/** Both public selectors are compiled into the bundle. No remote toggle,
 * consent choice or ad permission can enable these internal diagnostics.
 */
export const internalScreenDiagnosticsEnabled = () =>
  Platform.OS === "android"
  && process.env.EXPO_PUBLIC_BUILD_VARIANT === "measurement-internal"
  && process.env.EXPO_PUBLIC_SCREEN_DIAGNOSTICS === "true"
  && nativeAnalyticsAvailable();

/** Process-local internal Android control-flow counters, not receipt evidence.
 * No names, payloads, identifiers, timestamps, persistence or network access.
 */
export type ScreenBlock = "native_unavailable" | "consent_not_granted_or_unresolved"
  | "visit_no_longer_current" | "permission_changed";
export type ScreenFailureStage = "eligibility" | "setup" | "dispatch";
const empty = () => ({
  focusIntervals: 0, attempted: 0, blocked: 0, pending: 0,
  sdkInvoked: 0, sdkResolved: 0, failed: 0,
  lastBlock: null as ScreenBlock | null,
  lastFailureStage: null as ScreenFailureStage | null,
});
const state = empty();
export const androidScreenDiagnostics = () =>
  internalScreenDiagnosticsEnabled() ? { ...state } : empty();
export function screenFocusInterval() {
  if (internalScreenDiagnosticsEnabled()) state.focusIntervals += 1;
}
/** Each enabled attempt owns one terminal transition. Pending means its actual
 * awaited work has not settled, not a rejected promise left in the counter.
 */
export function beginScreenDiagnostic() {
  const enabled = internalScreenDiagnosticsEnabled();
  let terminal = !enabled;
  if (enabled) { state.attempted += 1; state.pending += 1; }
  const finish = (update: () => void) => {
    if (terminal) return;
    terminal = true;
    state.pending -= 1;
    update();
  };
  let invoked = false;
  return {
    blocked: (reason: ScreenBlock) => finish(() => {
      state.blocked += 1; state.lastBlock = reason;
    }),
    invoked: () => {
      if (!terminal && !invoked) { invoked = true; state.sdkInvoked += 1; }
    },
    resolved: () => finish(() => { state.sdkResolved += 1; }),
    failed: (stage: ScreenFailureStage) => finish(() => {
      state.failed += 1; state.lastFailureStage = stage;
    }),
  };
}
