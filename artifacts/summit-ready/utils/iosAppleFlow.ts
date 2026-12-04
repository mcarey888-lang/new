/** iOS Apple orchestration only. No tokens, emails or provider errors are logged. */
export type AppleProfileField = "firstName" | "lastName" | "username";
type Attempt = {
  status: string | null;
  createdSessionId?: string | null;
  missingFields?: string[];
  unverifiedFields?: string[];
  update?: (fields: Partial<Record<AppleProfileField, string>>) => Promise<unknown>;
};
export type AppleFlowResult = {
  createdSessionId: string | null;
  signIn?: Attempt;
  signUp?: Attempt;
  setActive?: (params: { session: string; navigate: (context: {
    session?: { currentTask?: unknown } | null;
  }) => Promise<void> }) => Promise<void>;
};
const fields: AppleProfileField[] = ["firstName", "lastName", "username"];
class AppleStepError extends Error {
  constructor(readonly step: "session_task") {
    super("Apple authentication needs attention");
  }
}
/** Bounded local categories only. Never interpolate provider messages/fields. */
export function appleIncompleteMessage(result: AppleFlowResult): string {
  if (result.signIn?.status === "needs_second_factor" || result.signIn?.status === "needs_client_trust")
    return "Your account needs additional verification. Use email sign-in to continue securely. Reference AP-VERIFICATION.";
  if (result.signIn?.status === "needs_new_password")
    return "Your account needs a new password. Use email sign-in and the password reset option, then try again. Reference AP-PASSWORD.";
  if (result.signUp?.status === "missing_requirements") {
    if (result.signUp.unverifiedFields?.length)
      return "Apple sign-up needs additional verification. Use email sign-up or sign-in to continue; no verification will be skipped. Reference AP-VERIFICATION.";
    return "Apple sign-up needs account details this screen cannot complete. Use email sign-up or contact support with reference AP-PROFILE.";
  }
  // The pinned hook swallows cancellation and exposes the same null-session
  // shape for not-ready/incomplete results. Do not label all of these cancelled.
  return "Apple sign-in was not completed. If you cancelled, you can choose another sign-in option. Otherwise try Apple again; if it repeats, report reference AP-INCOMPLETE.";
}
export function appleMissingProfile(result: AppleFlowResult): AppleProfileField[] | null {
  const attempt = result.signUp;
  if (attempt?.status !== "missing_requirements") return null;
  const missing = attempt.missingFields ?? [];
  if (!missing.length || (attempt.unverifiedFields?.length ?? 0) > 0 ||
      missing.some(field => !fields.includes(field as AppleProfileField))) return null;
  return missing as AppleProfileField[];
}
export function appleFailureMessage(error: unknown, stage: "native" | "profile" | "activation" | "navigation" = "native"): string {
  const code = (error as { code?: string } | null)?.code;
  if (code === "ERR_REQUEST_CANCELED") return "";
  if (error instanceof AppleStepError) {
    if (error.step === "session_task")
      return "Apple accepted the sign-in, but the account still requires a session verification step. Access is not ready. Contact support with reference AP-SESSION-TASK.";
    return "Apple returned an incomplete session. Try again or use email sign-in. Reference AP-SESSION.";
  }
  if (code === "ERR_NETWORK" || code === "network_error" || code === "api_request_failed")
    return "Apple sign-in could not reach the sign-in service. Check your connection and retry. Reference AP-NETWORK.";
  if (stage === "profile")
    return "Your Apple profile could not be saved. Check the required fields and retry, or cancel and use email sign-up. Reference AP-PROFILE-SAVE.";
  if (stage === "activation")
    return "Apple sign-in could not activate your session. Try again or use email sign-in. Reference AP-ACTIVATE.";
  if (stage === "navigation")
    return "Your session was activated, but the next screen could not open. Close and reopen the app. Reference AP-NAVIGATION.";
  return "Apple sign-in could not finish. Try again, or use email sign-in. If it repeats, report reference AP-APPLE.";
}
export async function activateAppleSession(result: AppleFlowResult): Promise<"login" | "sign_up" | null> {
  const id = result.createdSessionId;
  if (!id || !result.setActive) return null;
  const fromLogin = result.signIn?.status === "complete" && result.signIn.createdSessionId === id;
  const fromSignup = result.signUp?.status === "complete" && result.signUp.createdSessionId === id;
  if (fromLogin === fromSignup) return null;
  let pendingTask = false;
  await result.setActive({
    session: id,
    navigate: async ({ session }) => { pendingTask = !!session?.currentTask; },
  });
  if (pendingTask) throw new AppleStepError("session_task");
  return fromSignup ? "sign_up" : "login";
}
