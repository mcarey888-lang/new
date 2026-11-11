import { originalOpenAIReference } from "./openaiAttribution";

/** Pure setup helper, NOT a redirect service or invented Ads Manager macro.
 * Input must already be the original OpenAI-issued click reference.
 * Two query layers are intentionally encoded; never concatenate raw strings.
 */
export function playLinkForOriginalOpenAIReference(original: string): string | null {
  const referrer = new URLSearchParams({ oppref: original }).toString();
  if (originalOpenAIReference(referrer) !== original) return null;
  const play = new URL("https://play.google.com/store/apps/details");
  play.searchParams.set("id", "uk.summitready.app");
  play.searchParams.set("referrer", referrer);
  return play.toString();
}
