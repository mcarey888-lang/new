import { parseAppsFlyerChoice, type AppsFlyerChoice } from "./appsFlyerPolicy";
export type PrivacyChoice = { version: 1; analytics: boolean; advertising: boolean; openai?: boolean; appsFlyer?: AppsFlyerChoice;
  openaiOwner?: string; openaiGeneration?: string; openaiChoiceAt?: number };
export const PRIVACY_KEY = "summitready_privacy_choice_v1";
export function parsePrivacyChoice(raw: string | null): PrivacyChoice | null {
  try {
    const value = raw ? JSON.parse(raw) : null;
    return value?.version === 1 && typeof value.analytics === "boolean" &&
      typeof value.advertising === "boolean" ? {
        version: 1, analytics: value.analytics, advertising: value.advertising,
        // Older Reddit choices (including malformed values) never grant OpenAI permission.
        openai: value.openai === true,
        openaiOwner: typeof value.openaiOwner === "string" ? value.openaiOwner : undefined,
        openaiGeneration: typeof value.openaiGeneration === "string" ? value.openaiGeneration : undefined,
        openaiChoiceAt: typeof value.openaiChoiceAt === "number" ? value.openaiChoiceAt : undefined,
        ...(parseAppsFlyerChoice(value.appsFlyer) ? { appsFlyer: parseAppsFlyerChoice(value.appsFlyer) } : {}),
      } : null;
  } catch { return null; }
}
/** Unknown and corrupt preferences never authorise optional measurement. */
export function permits(choice: PrivacyChoice | null, purpose: "analytics" | "advertising" | "openai"): boolean {
  return choice?.[purpose] === true;
}
