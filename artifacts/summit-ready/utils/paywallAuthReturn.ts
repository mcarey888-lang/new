import { router, useLocalSearchParams } from "expo-router";
import { onboardingSignupSubtitle, safeStartingPoint } from "./onboardingSteps";

type PaywallReturnParams = {
  startingPoint?: string;
  returnTo?: string;
  next?: string;
  tier?: string;
  trigger?: string;
  score?: string;
  mountain?: string;
  expeditionId?: string;
  imageUri?: string;
  goal?: string;
  fromQuestionnaire?: string;
  plan?: string;
};

/** Only these post-paywall intents may be carried through sign-in. */
export const SAFE_PAYWALL_RETURN = ["questionnaire", "training_basecamp"] as const;
const SAFE_TRIGGER = /^[a-z0-9_]{1,40}$/;
const SAFE_EXPEDITION_ID = /^[a-zA-Z0-9_-]{1,80}$/;

function safeImageUri(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > 500) return undefined;
  if (trimmed.startsWith("https://") || trimmed.startsWith("/api/")) return trimmed;
  return undefined;
}

export function sanitisePaywallParams(params: PaywallReturnParams): Record<string, string> {
  const intent = params.next ?? params.returnTo;
  const imageUri = safeImageUri(params.imageUri);
  return {
    ...((params.tier === "expeditions" || params.tier === "pro") && { tier: params.tier }),
    ...(params.trigger && SAFE_TRIGGER.test(params.trigger) && { trigger: params.trigger }),
    ...(intent && (SAFE_PAYWALL_RETURN as readonly string[]).includes(intent) && { returnTo: intent }),
    ...(params.score && /^\d{1,3}$/.test(params.score) && { score: params.score }),
    ...(params.mountain && { mountain: params.mountain.slice(0, 120) }),
    ...(params.expeditionId && SAFE_EXPEDITION_ID.test(params.expeditionId) && { expeditionId: params.expeditionId }),
    ...(imageUri && { imageUri }),
    ...(params.goal && { goal: params.goal.slice(0, 120) }),
    ...(params.fromQuestionnaire === "true" && { fromQuestionnaire: "true" }),
    ...((params.plan === "annual" || params.plan === "monthly") && { plan: params.plan }),
  };
}

export function usePaywallAuthReturn() {
  const params = useLocalSearchParams<PaywallReturnParams>();
  const isPaywall = params.returnTo === "paywall";
  const paywallParams = isPaywall ? sanitisePaywallParams({ ...params, returnTo: undefined }) : {};
  // Auth screens use returnTo="paywall"; the paywall's own intent travels as `next`.
  const { returnTo: next, ...rest } = paywallParams;
  const authParams: Record<string, string> = isPaywall
    ? { returnTo: "paywall", ...rest, ...(next && { next }) }
    : params.returnTo === "summit-selection" ? { returnTo: "summit-selection" }
      : safeStartingPoint(params.startingPoint) ? { startingPoint: safeStartingPoint(params.startingPoint)! } : {};

  function finishAuthentication(outcome?: "login" | "sign_up" | null) {
    if (isPaywall) {
      router.replace({ pathname: "/paywall", params: paywallParams });
    } else if (params.returnTo === "summit-selection") {
      router.replace("/add-summits?review=1");
    } else if (outcome === "sign_up") {
      // Only a completed NEW registration gets the optional personal-history
      // invitation. A restored session/returning login is never a signup.
      // The pending starting point remains intact until the invitation ends.
      router.replace("/welcome-mountains");
    } else {
      router.replace("/");
    }
  }

  return { authParams, finishAuthentication,
    signupSubtitle: onboardingSignupSubtitle(isPaywall ? null : params.startingPoint, !isPaywall && params.returnTo === "summit-selection") };
}
