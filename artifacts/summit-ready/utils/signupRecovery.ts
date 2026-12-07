/** Pinned Clerk v3 resource fields only; never persists email/password/code.
 * A pending email attempt can resume; a complete session is never replayed. */
export function pendingEmailVerification(resource: {
  status?: string | null; emailAddress?: string | null; unverifiedFields?: string[];
} | null | undefined): string | null {
  if (resource?.status !== "missing_requirements" || !resource.unverifiedFields?.includes("email_address"))
    return null;
  return typeof resource.emailAddress === "string" && resource.emailAddress.length <= 254
    ? resource.emailAddress : null;
}
