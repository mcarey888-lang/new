import type { PrivacyChoice } from "../utils/privacyConsent";
import { OPENAI_CONSENT_VERSION, OPENAI_MEASUREMENT_RELEASE_VERIFIED, originalOpenAIReference } from "../utils/openaiAttribution";

export type MeasurementContext = {
  owner: string | null; choice: PrivacyChoice | null; signal: AbortSignal;
  current(): boolean; getToken(): Promise<string | null>;
};
type Dependencies = {
  enabled: boolean; android: boolean; installed: boolean;
  referrer(): Promise<string>; installationTime(): Promise<Date>;
  post(body: { action: "grant" | "withdraw"; generation: string; choiceAt: number;
    consentVersion?: "openai-android-v1"; oppref?: string; installedAt?: number },
    token: string, signal: AbortSignal): Promise<unknown>;
};
/** Failures are optional: never await from sign-in, purchases or recording.
 * No local referrer/event queue or cross-account credential cache exists. */
export async function reconcileOpenAIMeasurement(c: MeasurementContext, d: Dependencies): Promise<void> {
  try {
    if (!d.enabled || !d.android || !d.installed || !c.owner || !c.current() || c.signal.aborted) return;
    const choice = c.choice;
    if (!choice || choice.openaiOwner !== c.owner || !choice.openaiGeneration || !choice.openaiChoiceAt) return;
    const active = () => c.current() && !c.signal.aborted;
    const body: Parameters<Dependencies["post"]>[0] = {
      action: choice.openai === true ? "grant" : "withdraw",
      generation: choice.openaiGeneration, choiceAt: choice.openaiChoiceAt,
    };
    if (choice.openai === true) {
      const ref = originalOpenAIReference(await d.referrer());
      if (!active()) return;
      // No reference, no attributed install/registration/payment. No GAID fallback.
      if (!ref) return;
      const time = await d.installationTime();
      if (!active()) return;
      body.oppref = ref; body.installedAt = time.getTime(); body.consentVersion = OPENAI_CONSENT_VERSION;
    }
    if (!active()) return;
    const token = await c.getToken();
    if (!active() || !token) return;
    await d.post(body, token, c.signal);
  } catch {
    // Deliberately no raw provider/credential/referrer logging and no rejection.
  }
}
export async function runOpenAIMeasurement(c: MeasurementContext) {
  // Disabled release does not evaluate a native module, get a token or make a request.
  if (!OPENAI_MEASUREMENT_RELEASE_VERIFIED) return;
  try {
    const [{ Platform }, { nativeAnalyticsAvailable }, app, api] = await Promise.all([
      import("react-native"), import("./nativeAnalyticsAvailable"),
      import("expo-application"), import("@workspace/api-client-react"),
    ]);
    await reconcileOpenAIMeasurement(c, {
      enabled: OPENAI_MEASUREMENT_RELEASE_VERIFIED, android: Platform.OS === "android",
      installed: nativeAnalyticsAvailable(), referrer: app.getInstallReferrerAsync,
      installationTime: app.getInstallationTimeAsync,
      post: (body, token, signal) => api.updateOpenaiMeasurement(body, {
        // Capture this owner's token explicitly. The shared client must not
        // substitute another account's current token after an account switch.
        headers: { Authorization: `Bearer ${token}` }, signal, redirect: "error",
      }),
    });
  } catch { /* Optional capability absence never affects the app. */ }
}
