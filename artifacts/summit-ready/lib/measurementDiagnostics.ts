import { APPSFLYER_RELEASE_VERIFIED, APPSFLYER_CONSENT_VERSION, appsFlyerReadiness, type AppsFlyerChoice } from "../utils/appsFlyerPolicy";
import { OPENAI_MEASUREMENT_RELEASE_VERIFIED } from "../utils/openaiAttribution";
import { REDDIT_MEASUREMENT_RELEASE_VERIFIED } from "../utils/redditPolicy";
import { createAppsFlyerPreparation } from "./appsFlyerPreparation";

export type MeasurementCheck = { name: string; status: "PASS" | "FAIL" | "NOT VERIFIED" };
export const measurementSourceDisabled = () =>
  !APPSFLYER_RELEASE_VERIFIED && !OPENAI_MEASUREMENT_RELEASE_VERIFIED && !REDDIT_MEASUREMENT_RELEASE_VERIFIED;

/** Local guard exercise only. No real identity, consent/storage, SDK, API or
 * installation identifier is read. Never initialize a provider to test OFF.
 * These results are deliberately not native/network certification.
 */
export async function runMeasurementDiagnostics(): Promise<MeasurementCheck[]> {
  const checks: MeasurementCheck[] = [
    { name: "App ad-event source locks", status: measurementSourceDisabled() ? "PASS" : "FAIL" },
  ];
  if (!measurementSourceDisabled()) return checks; // Never exercise an enabled provider.
  const now = Date.now();
  const owner = "user_diagnosticA";
  const grant: AppsFlyerChoice = { version: APPSFLYER_CONSENT_VERSION, owner,
    allowed: true, generation: "synthetic-diagnostic-generation", choiceAt: now - 1000 };
  const scenarios: { name: string; choice?: AppsFlyerChoice; owner: string; online: boolean }[] = [
    { name: "No choice", owner, online: true },
    { name: "Declined", owner, online: true, choice: { ...grant, allowed: false } },
    { name: "Opted in, source still OFF", owner, online: true, choice: grant },
    { name: "Withdrawn", owner, online: true, choice: { ...grant, allowed: false, choiceAt: now, generation: "synthetic-withdrawal-generation" } },
    { name: "Offline", owner, online: false, choice: grant },
    { name: "Relaunch, source still OFF", owner, online: true, choice: grant },
    { name: "Different account", owner: "user_diagnosticB", online: true, choice: grant },
  ];
  for (const scenario of scenarios) {
    let sideEffects = 0;
    const controller = createAppsFlyerPreparation({
      now: () => now,
      // Challenge all other readiness conditions without accepting environment
      // activation: the real hard-false source lock remains authoritative.
      readiness: () => ({ ...appsFlyerReadiness, nativePrivacyVerified: true,
        erasureVerified: true, freeAllowanceVerified: true, partnerOnlyVerified: true,
        allowanceExpiresAt: now + 60000, packageName: "uk.summitready.app",
        devKey: "synthetic-not-a-provider-credential" }),
      readJournal: async () => { sideEffects++; return null; },
      writeJournal: async () => { sideEffects++; },
      loadSDK: async () => { sideEffects++; return null; },
      authorize: async () => { sideEffects++; return null; },
    });
    try {
      const result = await controller.reconcile({ ...scenario, androidInstalled: true, current: () => true });
      controller.revoke();
      checks.push({ name: scenario.name, status: result === "blocked" && sideEffects === 0 ? "PASS" : "FAIL" });
    } catch { checks.push({ name: scenario.name, status: "FAIL" }); }
  }
  checks.push({ name: "Installed SDK / network capture", status: "NOT VERIFIED" });
  checks.push({ name: "Restart / later-session paid delivery", status: "NOT VERIFIED" });
  return checks;
}
