/** Aggregate usage only. Never forward caller-provided identifiers or content. */
export const ONBOARDING_USAGE_STEPS = ["welcome", "paths", "bank", "coach", "intent", "ready"] as const;
export type UsageMilestone =
  | "onboarding_step_viewed" | "onboarding_completed" | "onboarding_skipped"
  | "history_invitation_viewed" | "history_completed" | "history_skipped"
  | "onboarding_starting_point_selected"
  | "route_viewed" | "route_selected" | "workout_started";
export type UsageSurface = "explore" | "community" | "expedition" | "training";
export type UsageFields = { step?: string; surface?: UsageSurface };

export function safeUsageFields(name: UsageMilestone, input: UsageFields = {}): Record<string, string> | null {
  if (["history_invitation_viewed", "history_completed", "history_skipped"].includes(name)) return {};
  if (name === "onboarding_starting_point_selected")
    return ["explore", "expedition", "training"].includes(input.surface ?? "") ? { surface: input.surface! } : null;
  if (["onboarding_step_viewed", "onboarding_completed", "onboarding_skipped"].includes(name)) {
    if (!(ONBOARDING_USAGE_STEPS as readonly string[]).includes(input.step ?? "")) return null;
    return { step: input.step! };
  }
  if (["route_viewed", "route_selected"].includes(name)) {
    if (!["explore", "community", "expedition"].includes(input.surface ?? "")) return null;
    return { surface: input.surface! };
  }
  if (name === "workout_started") return { surface: "training" };
  return null;
}
