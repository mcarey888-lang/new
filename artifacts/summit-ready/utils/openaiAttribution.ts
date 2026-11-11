/** Intentionally NOT a public env flag: credentials alone cannot activate this release. */
export const OPENAI_MEASUREMENT_RELEASE_VERIFIED = false;
export const OPENAI_CONSENT_VERSION = "openai-android-v1";

/** Only the original Play referrer parameter is accepted, never UTMs or a fabricated ID. */
export function originalOpenAIReference(referrer: string): string | null {
  if (!referrer || referrer.length > 4096) return null;
  try {
    const params = new URLSearchParams(referrer);
    const refs = params.getAll("oppref");
    if (refs.length !== 1) return null;
    const ref = refs[0];
    return ref.length > 0 && ref.length <= 1024 && !/[\s\u0000-\u001f\u007f]/.test(ref) ? ref : null;
  } catch { return null; }
}
