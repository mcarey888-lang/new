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
export function appleMissingProfile(result: AppleFlowResult): AppleProfileField[] | null {
  const attempt = result.signUp;
  if (attempt?.status !== "missing_requirements") return null;
  const missing = attempt.missingFields ?? [];
  if (!missing.length || (attempt.unverifiedFields?.length ?? 0) > 0 ||
      missing.some(field => !fields.includes(field as AppleProfileField))) return null;
  return missing as AppleProfileField[];
}
export function appleFailureMessage(error: unknown): string {
  const code = (error as { code?: string } | null)?.code;
  if (code === "ERR_REQUEST_CANCELED") return "";
  return "Apple sign-in could not finish. Try again, or use email sign-in.";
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
  if (pendingTask) throw new Error("Apple session requires another verification step. Use email sign-in to continue.");
  return fromSignup ? "sign_up" : "login";
}
