import AsyncStorage from "@react-native-async-storage/async-storage";
import { legacyOutingSchema, legacyGpsOutingSchema, type LegacyOuting, type GpsLegacyOuting } from "@workspace/mountain-legacy";
import { z } from "zod/v4";
import { serializeRecordedHikeWrite } from "./recordedHikeWrites";

const storeSchema = z.object({
  version: z.literal(1),
  outings: z.array(legacyOutingSchema),
  acknowledged: z.record(z.string(), z.number().int().nonnegative()),
  pending: z.array(z.string()),
  gps: z.array(legacyGpsOutingSchema).default([]),
  gpsCoverage: z.string().default("Synchronized GPS history has not loaded. Your device history remains available."),
});
export type LegacyStore = z.infer<typeof storeSchema>;
export const legacyStorageKey = (owner: string) => `summitready_mountain_legacy_v1_${owner}`;
const empty = (): LegacyStore => ({
  version: 1, outings: [], acknowledged: {}, pending: [], gps: [],
  gpsCoverage: "Synchronized GPS history has not loaded. No cross-device lifetime completeness is assumed.",
});
/** Fail explicitly on unreadable storage: never replace it with an empty save. */
export async function readLegacyStore(owner: string): Promise<LegacyStore> {
  const raw = await AsyncStorage.getItem(legacyStorageKey(owner));
  return raw ? storeSchema.parse(JSON.parse(raw)) : empty();
}
export const writeLegacyStore = (owner: string, store: LegacyStore) =>
  AsyncStorage.setItem(legacyStorageKey(owner), JSON.stringify(storeSchema.parse(store)));
export const serializeLegacy = <T>(owner: string, work: () => Promise<T>) =>
  serializeRecordedHikeWrite(legacyStorageKey(owner), work);

/** Read only the authenticated account's existing hike namespace. AppContext
 * may still be hydrating another owner during an account transition. */
export async function readLegacyDeviceGps(owner: string): Promise<GpsLegacyOuting[]> {
  const raw = await AsyncStorage.getItem(`summitready_explore_hikes_${owner}`);
  if (!raw) return [];
  const rows: unknown = JSON.parse(raw);
  if (!Array.isArray(rows)) throw new Error("Owned hike history is unreadable.");
  return rows.flatMap((entry: unknown) => {
    if (!entry || typeof entry !== "object") return [];
    const h = entry as Record<string, unknown>;
    if (typeof h.id !== "string" || typeof h.date !== "string" || !Number.isFinite(Date.parse(h.date)) ||
        !Array.isArray(h.trackPoints) || h.trackPoints.length < 2) return [];
    return [{
      id: typeof h.activityId === "string" ? h.activityId : h.id, sourceId: h.id, date: h.date, peaks: [],
      ascentM: typeof h.elevationGain === "number" && Number.isFinite(h.elevationGain) && h.elevationGain >= 0 ? h.elevationGain : null,
      distanceKm: typeof h.distance === "number" && Number.isFinite(h.distance) && h.distance >= 0 ? h.distance : null,
      validated: false,
    }];
  });
}

/** Collapse multiple offline edits into the next unacknowledged revision.
 * Entire multi-peak/bulk/merge batch lives in one durable storage write. */
export function stageLegacyBatch(store: LegacyStore, incoming: LegacyOuting[]): LegacyStore {
  const outings = new Map(store.outings.map(o => [o.id, o]));
  const pending = new Set(store.pending);
  for (const record of incoming) {
    const existing = outings.get(record.id);
    if (existing?.deleted) throw new Error("Deleted outings cannot be silently restored.");
    const revision = (store.acknowledged[record.id] ?? 0) + 1;
    outings.set(record.id, legacyOutingSchema.parse({
      ...record, revision, createdAt: existing?.createdAt ?? record.createdAt,
    }));
    pending.add(record.id);
  }
  return { ...store, outings: [...outings.values()], pending: [...pending] };
}

export function reconcileLegacyStore(
  local: LegacyStore, remote: LegacyOuting[], gps: GpsLegacyOuting[], gpsCoverage: string,
): LegacyStore {
  const pending = new Set(local.pending);
  const outings = new Map(local.outings.map(o => [o.id, o]));
  const acknowledged = { ...local.acknowledged };
  for (const record of remote) {
    if (pending.has(record.id)) continue;
    outings.set(record.id, record);
    acknowledged[record.id] = record.revision;
  }
  return { ...local, outings: [...outings.values()], acknowledged, gps, gpsCoverage };
}
