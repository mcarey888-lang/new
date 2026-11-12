type CompletedResource = { status?: string | null; createdSessionId?: string | null } | null | undefined;
export type SocialAuthOutcome = "login" | "sign_up" | null;

/** Inspect the result BEFORE activation can clear the resources. Both legacy
 * resources may exist; only a completed resource for THIS session is evidence.
 * Unknown/ambiguous results never inherit the screen's label. */
export function completedSSOOutcome(
  sessionId: string, signIn: CompletedResource, signUp: CompletedResource,
): SocialAuthOutcome {
  const completed = (r: CompletedResource) =>
    !!sessionId && r?.status === "complete" && r.createdSessionId === sessionId;
  const existing = completed(signIn), created = completed(signUp);
  if (existing === created) return null;
  return created ? "sign_up" : "login";
}
