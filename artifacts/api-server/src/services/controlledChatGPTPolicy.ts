import { z } from "zod";

export const SUPERVISED_REVIEW_MAX_MS = 60 * 60_000;
export const SUPERVISED_ENROLLMENT_FRESH_MS = 15 * 60_000;
const inventory = z.object({
  reviewedAt: z.number().int().positive(),
  expiresAt: z.number().int().positive(),
  allowanceEndsAt: z.number().int().positive(),
  remainingUnits: z.number().int().positive(),
  integrations: z.array(z.enum(["openai_int", "reddit_int"])).length(2),
  testDefinitionsReviewed: z.literal(true),
  testDefinitionsExcludedFromCampaignGoals: z.literal(true),
  noValuesOrRevenue: z.literal(true),
  partnerOnlyScope: z.literal(true),
}).strict();

/** Operator readback, not a provider API assertion. No key or customer data in
 * this document. Any change in active partners/mappings invalidates the review.
 * Both the API service flag AND this distinct, default-off route flag are needed.
 */
export function supervisedChatGPTConfiguration(env: NodeJS.ProcessEnv, now: number) {
  const closed = {
    reviewed: false, integrations: [] as string[], inventoryExpiresAt: 0,
    allowanceExpiresAt: 0, allowedBuild: "105", allowedPartners: ["openai"] as ["openai"],
    enrollmentReviewedAt: 0, reviewRequired: true,
    devKey: undefined as string | undefined,
  };
  if (env.CONTROLLED_CHATGPT_TEST_ENABLED !== "true") return closed;
  try {
    const r = inventory.parse(JSON.parse(env.CONTROLLED_CHATGPT_TEST_REVIEW ?? ""));
    if (!Number.isSafeInteger(now) || r.reviewedAt > now || r.expiresAt <= now ||
        r.expiresAt <= r.reviewedAt || r.expiresAt - r.reviewedAt > SUPERVISED_REVIEW_MAX_MS ||
        r.allowanceEndsAt < r.expiresAt || new Set(r.integrations).size !== 2) return closed;
    return { ...closed, reviewed: true, integrations: [...r.integrations],
      inventoryExpiresAt: r.expiresAt, allowanceExpiresAt: r.expiresAt,
      enrollmentReviewedAt: r.reviewedAt, devKey: env.APPSFLYER_DEV_KEY };
  } catch { return closed; }
}
