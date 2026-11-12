import { createAppsFlyerMeasurement, type AppsFlyerBoundary, type VerifiedAppsFlyerInstall } from "./appsFlyerPreparation";
import { validReference } from "./openaiMeasurement";

export const REDDIT_MEASUREMENT_RELEASE_VERIFIED = false;
export const REDDIT_CONSENT_VERSION = "reddit-android-v1";
export type VerifiedRedditInstall = VerifiedAppsFlyerInstall & {
  originalAdReference: string; verifiedAt: number;
};
export type RedditBoundary = Omit<AppsFlyerBoundary, "purpose" | "delivery" | "verifiedInstall"> & {
  verifiedInstall(owner: string, uid: string): Promise<VerifiedRedditInstall | null>;
};
/** Reuse reviewed receipt, identity, consent-ordering, committed reservation and
 * erasure-fence semantics. Separate state/claims/IDs; never extend OpenAI consent.
 * No SDK-mode inference: Reddit requires actual server-verified acquisition.
 * Production has no verified install resolver yet and remains hard-off.
 */
export function createRedditMeasurement(
  b: RedditBoundary,
) {
  return createAppsFlyerMeasurement({ ...b, purpose: "reddit", delivery: undefined,
    verifiedInstall: async (owner, uid) => {
      const fact = await b.verifiedInstall(owner, uid);
      // Server/provider proof only. The HTTP consent DTO has no click/reference
      // field and cannot manufacture this fact. A media-source label alone is
      // insufficient, even if the UID looks like a genuine installation.
      if (!fact || !validReference(fact.originalAdReference) ||
          !Number.isSafeInteger(fact.verifiedAt) || fact.verifiedAt > b.now() ||
          fact.verifiedAt < b.now() - 7 * 86400_000) return null;
      return fact;
    } });
}
