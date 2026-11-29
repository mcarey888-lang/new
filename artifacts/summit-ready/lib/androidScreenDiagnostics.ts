/** Process-local Android control-flow counters, not analytics or receipt evidence.
 * No names, payloads, identifiers, timestamps, persistence or network access.
 */
export type ScreenBlock = "native_unavailable" | "consent_not_granted_or_unresolved"
  | "visit_no_longer_current" | "permission_changed";
export type ScreenFailureStage = "setup" | "dispatch";
const state = {
  focusIntervals: 0, attempted: 0, blocked: 0, pending: 0,
  sdkInvoked: 0, sdkResolved: 0, failed: 0,
  lastBlock: null as ScreenBlock | null,
  lastFailureStage: null as ScreenFailureStage | null,
};
export const androidScreenDiagnostics = () => ({ ...state });
export function screenFocusInterval() { state.focusIntervals += 1; }
export function screenAttempt() { state.attempted += 1; state.pending += 1; }
export function screenBlocked(reason: ScreenBlock) {
  state.pending -= 1; state.blocked += 1; state.lastBlock = reason;
}
export function screenSDKInvoked() { state.sdkInvoked += 1; }
export function screenSDKResolved() { state.pending -= 1; state.sdkResolved += 1; }
export function screenFailed(stage: ScreenFailureStage) {
  state.pending -= 1; state.failed += 1; state.lastFailureStage = stage;
}
