/** Process-local, bounded diagnostics. Never store event fields, identity or errors. */
type Failure = "consent_read_failed" | "native_setup_failed" | "event_failed" | "screen_failed";
const state = {
  native: "not_started" as "not_started" | "ready" | "failed",
  eventsHandedToSDK: 0,
  screensHandedToSDK: 0,
  failures: 0,
  lastFailure: null as Failure | null,
};
export const usageDiagnostics = () => ({ ...state });
export function usageNativeReady() { state.native = "ready"; }
export function usageHandedToSDK(kind: "event" | "screen") {
  // SDK resolution is not Firebase/GA receipt.
  if (kind === "event") state.eventsHandedToSDK += 1;
  else state.screensHandedToSDK += 1;
}
export function usageFailure(code: Failure) {
  state.failures += 1;
  state.lastFailure = code;
  if (code === "native_setup_failed") state.native = "failed";
  console.warn(`[usage analytics] ${code}`);
}
