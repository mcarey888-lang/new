import { parseAppsFlyerChoice } from "./appsFlyerPolicy";
import { parseRedditAppsFlyerChoice } from "./redditAppsFlyerConsent";
import type { AppsFlyerChoice } from "./appsFlyerPolicy";
import type { RedditAppsFlyerChoice } from "./redditAppsFlyerConsent";

export type MeasurementPartner = "openai" | "reddit";
export type PartnerChoice = AppsFlyerChoice | RedditAppsFlyerChoice;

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

/** Parsers deliberately return validated COPIES. Object identity is not a
 * consent fence. Compare the whole purpose/owner/generation/decision instead. */
export function partnerChoiceCurrent(
  input: Parameters<typeof partnerChoicesForOwner>[0], owner: string | null,
  partner: MeasurementPartner, expected: PartnerChoice | undefined, now: number,
) {
  const actual = partnerChoicesForOwner(input, owner, now)[partner];
  return !!expected && !!actual && actual.version === expected.version &&
    actual.owner === expected.owner && actual.allowed === expected.allowed &&
    actual.generation === expected.generation && actual.choiceAt === expected.choiceAt;
}
