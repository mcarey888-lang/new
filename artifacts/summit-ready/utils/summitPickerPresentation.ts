import type { LegacyPeak } from "@workspace/mountain-legacy";

/** Presentation only; never rewrite canonical region/identity stored on a peak. */
export function summitPickerPlace(peak: Pick<LegacyPeak, "region" | "country">): string {
  const region = peak.region?.replace(/^\d{1,3}[A-Za-z]?:\s*/, "").trim();
  // The supplied catalogue explicitly names Lake District in these sections.
  // Collapse its section suffix, not an inferred location from coordinates/name.
  const place = region && /^Lake District(?:\s+(?:E|C&W))?$/i.test(region) ? "Lake District" : region;
  return [...new Set([place, peak.country?.trim()].filter(Boolean))].join(", ");
}

/** One bounded retry for transient HTTP/network failures, never auth/validation. */
export function retrySummitSearch(failureCount: number, error: unknown): boolean {
  if (failureCount >= 1) return false;
  if (error instanceof Error && error.name === "AbortError") return false;
  const status = error && typeof error === "object" && "status" in error ? Number(error.status) : null;
  return status === null || status === 408 || status === 429 || (status >= 500 && status <= 599);
}
