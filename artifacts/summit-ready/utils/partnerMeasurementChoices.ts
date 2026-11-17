import { parseAppsFlyerChoice } from "./appsFlyerPolicy";
import { parseRedditAppsFlyerChoice } from "./redditAppsFlyerConsent";

/** Purpose-specific, owner-bound preparation. No SDK, routing switch or delivery.
 * Return explicit denials too, so the caller can propagate withdrawals.
 * Consent age is NOT conversion-event freshness. Old valid choices do not expire. */
export function partnerChoicesForOwner(
  input: { appsFlyer?: unknown; redditAppsFlyer?: unknown } | null | undefined,
  owner: string | null, now: number,
) {
  const openai = parseAppsFlyerChoice(input?.appsFlyer);
  const reddit = parseRedditAppsFlyerChoice(input?.redditAppsFlyer);
  const valid = (c: { owner: string; choiceAt: number } | undefined) =>
    !!owner && Number.isSafeInteger(now) && now > 0 && c?.owner === owner && c.choiceAt <= now;
  return {
    openai: valid(openai) ? openai : undefined,
    reddit: valid(reddit) ? reddit : undefined,
  };
}
