/** A NEW purpose/version: legacy OpenAI, Reddit and Firebase grants do not apply. */
export const APPSFLYER_CONSENT_VERSION = "appsflyer-openai-android-v1";
export const APPSFLYER_NATIVE_VERSION = "7.0.4";
export const APPSFLYER_CORE_VERSION = "7.1.0";
export const APPSFLYER_RELEASE_VERIFIED = false;
export type AppsFlyerChoice = {
  version: typeof APPSFLYER_CONSENT_VERSION; owner: string; allowed: boolean;
  generation: string; choiceAt: number;
};
export type AppsFlyerPurposeChoice = Omit<AppsFlyerChoice, "version"> & {
  version: typeof APPSFLYER_CONSENT_VERSION | "appsflyer-reddit-android-v1";
};
export function parseAppsFlyerChoice(value: unknown): AppsFlyerChoice | undefined {
  if (!value || typeof value !== "object") return;
  const c = value as AppsFlyerChoice;
  if (c.version !== APPSFLYER_CONSENT_VERSION || typeof c.owner !== "string" ||
      !/^user_[A-Za-z0-9]+$/.test(c.owner) || typeof c.allowed !== "boolean" ||
      typeof c.generation !== "string" || c.generation.length < 16 ||
      !Number.isSafeInteger(c.choiceAt) || c.choiceAt <= 0) return;
  return { version: c.version, owner: c.owner, allowed: c.allowed, generation: c.generation, choiceAt: c.choiceAt };
}
export type AppsFlyerReadiness = {
  releaseVerified: boolean; nativePrivacyVerified: boolean; erasureVerified: boolean;
  freeAllowanceVerified: boolean; partnerOnlyVerified: boolean;
  allowanceExpiresAt: number; devKey?: string; packageName?: string;
};
/** No provider values are guessed. This cannot be enabled by an env flag. */
export const appsFlyerReadiness: AppsFlyerReadiness = Object.freeze({
  releaseVerified: APPSFLYER_RELEASE_VERIFIED, nativePrivacyVerified: false,
  erasureVerified: false, freeAllowanceVerified: false, partnerOnlyVerified: false,
  allowanceExpiresAt: 0,
});
export function appsFlyerMayStart(r: AppsFlyerReadiness, c: AppsFlyerPurposeChoice | undefined,
  owner: string | null, now: number): boolean {
  return r.releaseVerified === true && r.nativePrivacyVerified === true && r.erasureVerified === true &&
    r.freeAllowanceVerified === true && r.partnerOnlyVerified === true &&
    Number.isSafeInteger(r.allowanceExpiresAt) && r.allowanceExpiresAt > now &&
    r.packageName === "uk.summitready.app" && typeof r.devKey === "string" && r.devKey.trim().length > 0 &&
    !!owner && c?.owner === owner &&
    [APPSFLYER_CONSENT_VERSION, "appsflyer-reddit-android-v1"].includes(c.version) &&
    c.allowed === true && typeof c.generation === "string" && c.generation.length >= 16 &&
    Number.isSafeInteger(c.choiceAt) && c.choiceAt > 0 && c.choiceAt <= now;
}
/** SDK callback data is only a client hint, NEVER server-verified attribution. */
export function openaiFirstInstallHint(data: Record<string, unknown>): boolean {
  return data.is_first_launch === true && data.af_status === "Non-organic" &&
    data.media_source === "openai_int" && data.is_retargeting !== true &&
    data.is_retargeting !== "true";
}
/** Preserve an actual provider-generated destination. Never generate a direct
 * Play macro, resolve a URL, or substitute an arbitrary destination/redirect.
 * Host MUST be independently approved from the provider dashboard first.
 */
export function approvedAppsFlyerLink(link: string, approvedHost: string): string | null {
  try {
    const u = new URL(link);
    if (!approvedHost || approvedHost !== approvedHost.toLowerCase() ||
        u.protocol !== "https:" || u.username || u.password || u.port || u.hash ||
        u.hostname !== approvedHost ||
        !(approvedHost === "app.appsflyer.com" || /^[a-z0-9-]+\.onelink\.me$/.test(approvedHost))) return null;
    if (u.searchParams.getAll("pid").length !== 1 || u.searchParams.get("pid") !== "openai_int") return null;
    if (approvedHost === "app.appsflyer.com" && u.pathname !== "/uk.summitready.app") return null;
    if (u.searchParams.has("af_r") || u.searchParams.has("af_ios_url") ||
        u.searchParams.has("af_android_url") || u.searchParams.has("af_web_dp") ||
        u.searchParams.get("is_retargeting") === "true") return null; // needs separate review
    return link; // exact bytes; macros belong in Ads Manager Tracking parameters
  } catch { return null; }
}
