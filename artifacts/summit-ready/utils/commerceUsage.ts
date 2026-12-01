/** Client funnel actions only, NEVER evidence of first payment or acquisition.
 * Drop all free-form trigger/product/error strings and monetary payloads. */
const TIERS = ["explore", "expeditions", "pro"] as const;
export function safeCommerceUsage(input: Record<string, unknown> = {}): Record<string, string> {
  const result: Record<string, string> = {};
  if (TIERS.includes(input.tier as typeof TIERS[number])) result.tier = input.tier as string;
  if (input.plan === "monthly" || input.plan === "annual") result.plan = input.plan;
  if (["email", "email_mfa", "google", "apple"].includes(input.method as string)) result.method = input.method as string;
  if (["sandbox", "production", "unverified"].includes(input.environment as string))
    result.environment = input.environment as string;
  return result;
}
