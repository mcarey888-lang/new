import { normalisePeakId, type GpsLegacyOuting, type LegacyOuting, type LegacyPeak } from "@workspace/mountain-legacy";
import type { OnboardingStorage } from "./onboardingContinuation";

export interface FirstSummitMilestoneRecord {
  celebratedAt: string;
  peakIds: string[];
  peakNames: string[];
  outingIds: string[];
}

export type LegacySyncState = "local" | "syncing" | "synced" | "conflict" | "error";

export const firstSummitMilestoneKey = (owner: string) =>
  `summitready:first-summit-milestone:v1:${owner}`;

const queues = new Map<string, Promise<unknown>>();
function serialForOwner<T>(owner: string, run: () => Promise<T>): Promise<T> {
  const prev = queues.get(owner) ?? Promise.resolve();
  const next = prev.then(run, run);
  queues.set(owner, next.catch(() => {}));
  return next;
}

export function uniqueMilestonePeaks<T extends Pick<LegacyPeak, "id" | "name">>(peaks: readonly T[]): T[] {
  const seen = new Set<string>();
  const unique: T[] = [];
  for (const peak of peaks) {
    const id = normalisePeakId(peak.id);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    unique.push(peak);
  }
  return unique;
}

/** True when this account already has at least one non-deleted manual summit or verified GPS summit. */
export function hasPriorSummitHistory(
  outings: readonly LegacyOuting[],
  gps: readonly GpsLegacyOuting[] = [],
): boolean {
  if (outings.some(o => !o.deleted && o.peaks.length > 0)) return true;
  if (gps.some(g => g.peaks.length > 0)) return true;
  return false;
}

export async function readFirstSummitMilestone(
  storage: Pick<OnboardingStorage, "getItem">,
  owner: string | null,
): Promise<FirstSummitMilestoneRecord | null> {
  if (!owner) return null;
  try {
    const raw = await storage.getItem(firstSummitMilestoneKey(owner));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<FirstSummitMilestoneRecord> | null;
    if (!parsed || typeof parsed.celebratedAt !== "string" || !Array.isArray(parsed.peakIds)) return null;
    return {
      celebratedAt: parsed.celebratedAt,
      peakIds: parsed.peakIds.filter((v): v is string => typeof v === "string"),
      peakNames: Array.isArray(parsed.peakNames) ? parsed.peakNames.filter((v): v is string => typeof v === "string") : [],
      outingIds: Array.isArray(parsed.outingIds) ? parsed.outingIds.filter((v): v is string => typeof v === "string") : [],
    };
  } catch {
    return null;
  }
}

/**
 * Records the owner's first-summit milestone at most once.
 * Returns the newly written record when this is the first genuine save,
 * or null if this account already celebrated or has no valid peaks.
 */
export async function recordFirstSummitMilestone(
  storage: Pick<OnboardingStorage, "getItem" | "setItem">,
  owner: string | null,
  peaks: readonly Pick<LegacyPeak, "id" | "name">[],
  outingIds: readonly string[],
  now = new Date().toISOString(),
): Promise<FirstSummitMilestoneRecord | null> {
  if (!owner) return null;
  const unique = uniqueMilestonePeaks(peaks);
  if (!unique.length) return null;
  return serialForOwner(owner, async () => {
    const existing = await readFirstSummitMilestone(storage, owner);
    if (existing) return null;
    const record: FirstSummitMilestoneRecord = {
      celebratedAt: now,
      peakIds: unique.map(p => normalisePeakId(p.id)),
      peakNames: unique.map(p => p.name),
      outingIds: [...new Set(outingIds.filter(Boolean))],
    };
    await storage.setItem(firstSummitMilestoneKey(owner), JSON.stringify(record));
    return record;
  });
}

export function firstSummitHeadline(peaks: readonly Pick<LegacyPeak, "id" | "name">[]): string {
  const unique = uniqueMilestonePeaks(peaks);
  if (unique.length === 1) return `${unique[0].name} is in your summit log`;
  if (unique.length > 1) return `${unique.length} summits are in your summit log`;
  return "Your summit is in your summit log";
}

export function firstSummitBatchSummary(peaks: readonly Pick<LegacyPeak, "id" | "name">[]): string | null {
  const unique = uniqueMilestonePeaks(peaks);
  if (unique.length <= 1) return null;
  if (unique.length === 2) return `${unique[0].name} and ${unique[1].name}`;
  return `${unique[0].name}, ${unique[1].name} and ${unique.length - 2} more`;
}

export function firstSummitSyncNotice(syncStatus: LegacySyncState): string {
  switch (syncStatus) {
    case "synced":
      return "Synced to your account across devices.";
    case "syncing":
      return "Saved on this device. Syncing to your account…";
    case "conflict":
      return "Saved on this device. Review sync changes in Mountain Legacy.";
    case "error":
    case "local":
      return "Saved on this device. Cloud sync is pending and will complete when online.";
  }
}
