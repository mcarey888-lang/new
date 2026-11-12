import { APPSFLYER_CONSENT_VERSION, parseAppsFlyerChoice, type AppsFlyerChoice } from "./appsFlyerPolicy";

/** Separate purpose. Neither a legacy Reddit grant nor ChatGPT consent widens it. */
export const REDDIT_APPSFLYER_CONSENT_VERSION = "appsflyer-reddit-android-v1";
export type RedditAppsFlyerChoice = Omit<AppsFlyerChoice, "version"> & {
  version: typeof REDDIT_APPSFLYER_CONSENT_VERSION;
};
export function parseRedditAppsFlyerChoice(value: unknown): RedditAppsFlyerChoice | undefined {
  if (!value || typeof value !== "object" || (value as RedditAppsFlyerChoice).version !== REDDIT_APPSFLYER_CONSENT_VERSION) return;
  const parsed = parseAppsFlyerChoice({ ...value, version: APPSFLYER_CONSENT_VERSION });
  return parsed ? { ...parsed, version: REDDIT_APPSFLYER_CONSENT_VERSION } : undefined;
}
