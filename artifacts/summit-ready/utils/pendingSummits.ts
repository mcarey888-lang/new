import { z } from "zod/v4";
import { legacyOutingSchema, legacyPeakSchema, normalisePeakId, type LegacyOuting, type LegacyPeak } from "@workspace/mountain-legacy";
import type { OnboardingStorage } from "./onboardingContinuation";

/** Device-only selection, not mountain history or consent. Never sent to analytics. */
export const PENDING_SUMMITS_KEY = "summitready:pending-summits:v1";
export const PENDING_SUMMITS_TTL = 24 * 60 * 60 * 1000;
const draftSchema = z.object({
  id: z.string().min(1).max(128),
  owner: z.string().min(1).nullable(),
  createdAt: z.string().datetime(),
  expiresAt: z.number().finite(),
  saved: z.boolean(),
  entries: z.array(z.object({ peak: legacyPeakSchema, outingId: z.string().min(1).max(128) })).max(50),
});
export type PendingSummits = z.infer<typeof draftSchema>;
type Storage = OnboardingStorage;
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(run: () => Promise<T>): Promise<T> {
  const result = queue.then(run, run);
  queue = result.catch(() => {});
  return result;
}
export async function readPendingSummits(storage: Storage, now = Date.now()): Promise<PendingSummits | null> {
  const raw = await storage.getItem(PENDING_SUMMITS_KEY);
  if (!raw) return null;
  try {
    const draft = draftSchema.parse(JSON.parse(raw));
    if (draft.expiresAt <= now || draft.expiresAt > now + PENDING_SUMMITS_TTL
      || new Set(draft.entries.map(e => normalisePeakId(e.peak.id))).size !== draft.entries.length
      || new Set(draft.entries.map(e => e.outingId)).size !== draft.entries.length) return null;
    return draft;
  } catch { return null; }
}
export function visiblePendingSummits(draft: PendingSummits | null, owner: string | null): PendingSummits | null {
  return draft && (draft.owner === null || draft.owner === owner) ? draft : null;
}
export function writePendingSelection(storage: Storage, peaks: LegacyPeak[], owner: string | null, uuid: () => string): Promise<PendingSummits> {
  return serial(async () => {
    const previous = await readPendingSummits(storage);
    if (previous?.owner && previous.owner !== owner) throw new Error("A selection belongs to another account. Start a new selection to continue.");
    if (previous?.saved) throw new Error("These visits are already saved. Start a new selection for another visit.");
    if (peaks.length > 50) throw new Error("Choose up to 50 summits at a time.");
    const now = Date.now();
    const draft = draftSchema.parse({
      id: previous?.id ?? uuid(), owner: previous?.owner ?? owner,
      createdAt: previous?.createdAt ?? new Date(now).toISOString(),
      expiresAt: previous?.expiresAt ?? now + PENDING_SUMMITS_TTL, saved: false,
      entries: peaks.map(peak => ({
        peak, outingId: previous?.entries.find(e => normalisePeakId(e.peak.id) === normalisePeakId(peak.id))?.outingId ?? uuid(),
      })),
    });
    if (new Set(draft.entries.map(e => normalisePeakId(e.peak.id))).size !== draft.entries.length)
      throw new Error("Choose each summit once. Repeat visits can be added separately.");
    await storage.setItem(PENDING_SUMMITS_KEY, JSON.stringify(draft));
    return draft;
  });
}
/** Bind once, after normal auth. An account change can never reassign a draft. */
export function claimPendingSummits(storage: Storage, owner: string): Promise<PendingSummits | null> {
  return serial(async () => {
    const draft = await readPendingSummits(storage);
    if (!draft || (draft.owner !== null && draft.owner !== owner)) return null;
    const next = { ...draft, owner };
    await storage.setItem(PENDING_SUMMITS_KEY, JSON.stringify(next));
    return next;
  });
}
export function pendingSummitOutings(draft: PendingSummits, owner: string): LegacyOuting[] {
  if (!owner || draft.owner !== owner || draft.expiresAt <= Date.now() || draft.saved) throw new Error("Reopen your current account's selection before saving.");
  return draft.entries.map(({ peak, outingId }) => legacyOutingSchema.parse({
    id: outingId, revision: 1, peaks: [peak], date: { precision: "unknown" },
    gain: { source: "unknown" }, distanceKm: null, createdAt: draft.createdAt, updatedAt: draft.createdAt,
  }));
}
export function markPendingSummitsSaved(storage: Storage, id: string, owner: string): Promise<PendingSummits> {
  return serial(async () => {
    const draft = await readPendingSummits(storage);
    if (!draft || draft.id !== id || draft.owner !== owner) throw new Error("Your selection changed. Reopen your mountain history to check the saved visits.");
    const saved = { ...draft, saved: true };
    await storage.setItem(PENDING_SUMMITS_KEY, JSON.stringify(saved));
    return saved;
  });
}
export function clearPendingSummits(storage: Storage): Promise<void> {
  return serial(() => storage.removeItem(PENDING_SUMMITS_KEY));
}
