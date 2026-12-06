import AsyncStorage from "@react-native-async-storage/async-storage";
import { legacyOutingSchema, legacyGpsOutingSchema, type LegacyOuting, type GpsLegacyOuting } from "@workspace/mountain-legacy";
import { z } from "zod/v4";
import { serializeRecordedHikeWrite } from "./recordedHikeWrites";

/** Both sides of a 409 race, held until the owner explicitly chooses. */
const conflictSchema = z.object({
  id: z.string(),
  local: legacyOutingSchema,
  /** null means the server no longer returns this id at all. */
  server: legacyOutingSchema.nullable(),
  detectedAt: z.string(),
});
export type LegacyConflict = z.infer<typeof conflictSchema>;
export type LegacyConflictChoice = "server" | "local" | "both";

const archiveSchema = z.object({
  id: z.string(), choice: z.enum(["server", "local", "both"]), resolvedAt: z.string(),
  copyId: z.string().nullable().default(null),
  local: z.record(z.string(), z.unknown()), server: z.record(z.string(), z.unknown()).nullable(),
});
export type LegacyResolution = z.infer<typeof archiveSchema>;
export const RESOLUTION_ARCHIVE_LIMIT = 50;

/** Stable device file -> owned server photo mapping. Persisted before any
 *  network step so a retry never allocates a second photoId (no duplicate upload). */
const photoEntrySchema = z.object({
  photoId: z.string(),
  state: z.enum(["allocated", "uploaded", "ready"]),
  reference: z.string().nullable().default(null),
  sizeBytes: z.number().int().nonnegative().nullable().default(null),
  contentType: z.enum(["image/jpeg", "image/png", "image/webp"]),
});
export type LegacyPhotoEntry = z.infer<typeof photoEntrySchema>;

const storeSchema = z.object({
  version: z.literal(1),
  outings: z.array(legacyOutingSchema),
  acknowledged: z.record(z.string(), z.number().int().nonnegative()),
  pending: z.array(z.string()),
  gps: z.array(legacyGpsOutingSchema).default([]),
  gpsCoverage: z.string().default("Synchronized GPS history has not loaded. Your device history remains available."),
  conflicts: z.array(conflictSchema).default([]),
  resolutions: z.array(archiveSchema).default([]),
  photos: z.record(z.string(), photoEntrySchema).default({}),
});
export type LegacyStore = z.infer<typeof storeSchema>;
export const legacyStorageKey = (owner: string) => `summitready_mountain_legacy_v1_${owner}`;
const empty = (): LegacyStore => ({
  version: 1, outings: [], acknowledged: {}, pending: [], gps: [],
  gpsCoverage: "Synchronized GPS history has not loaded. No cross-device lifetime completeness is assumed.",
  conflicts: [], resolutions: [], photos: {},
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

const CONTEXTS = ["outdoor", "indoor", "virtual", "unclassified"] as const;
type Context = (typeof CONTEXTS)[number];
const readContext = (value: unknown, fallback: Context): Context =>
  typeof value === "string" && (CONTEXTS as readonly string[]).includes(value) ? value as Context : fallback;

/** Read only the authenticated account's existing hike namespace. AppContext
 * may still be hydrating another owner during an account transition.
 * Recorded hikes (>=2 track points) are GPS; rows carrying an explicit
 * manualEntryId are the owner's manual entries and are never labelled GPS. */
export async function readLegacyDeviceGps(owner: string): Promise<GpsLegacyOuting[]> {
  const raw = await AsyncStorage.getItem(`summitready_explore_hikes_${owner}`);
  if (!raw) return [];
  const rows: unknown = JSON.parse(raw);
  if (!Array.isArray(rows)) throw new Error("Owned hike history is unreadable.");
  return rows.flatMap((entry: unknown): GpsLegacyOuting[] => {
    if (!entry || typeof entry !== "object") return [];
    const h = entry as Record<string, unknown>;
    if (typeof h.id !== "string" || typeof h.date !== "string" || !Number.isFinite(Date.parse(h.date))) return [];
    const manualEntryId = typeof h.manualEntryId === "string" && h.manualEntryId ? h.manualEntryId : null;
    const recorded = Array.isArray(h.trackPoints) && h.trackPoints.length >= 2;
    if (!manualEntryId && !recorded) return [];
    const isManual = !!manualEntryId && !recorded;
    const id = typeof h.activityId === "string" && h.activityId ? h.activityId : isManual ? `manual:${manualEntryId}` : h.id;
    const aliases = [...new Set([h.id, `recorded:${h.id}`, ...(manualEntryId ? [`manual:${manualEntryId}`] : []),
      ...(typeof h.activityId === "string" && h.activityId ? [h.activityId] : [])])].filter(a => a !== id);
    return [{
      id, sourceId: h.id, date: h.date, peaks: [],
      ascentM: typeof h.elevationGain === "number" && Number.isFinite(h.elevationGain) && h.elevationGain >= 0 ? h.elevationGain : null,
      distanceKm: typeof h.distance === "number" && Number.isFinite(h.distance) && h.distance >= 0 ? h.distance : null,
      validated: false,
      gainSource: isManual ? "manual" : "gps",
      // Manual history has no recorder evidence of where it happened.
      context: readContext(h.context ?? h.activityContext, isManual ? "unclassified" : "outdoor"),
      aliases,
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

/** A pending local edit conflicts when the server moved past the revision we
 *  based it on, or deleted the record underneath us. Existing unresolved
 *  conflicts are refreshed with the latest server copy, never dropped. */
export function detectLegacyConflicts(local: LegacyStore, remote: LegacyOuting[], now: string): LegacyConflict[] {
  const byId = new Map(remote.map(o => [o.id, o]));
  const prior = new Map(local.conflicts.map(c => [c.id, c]));
  const found: LegacyConflict[] = [];
  for (const id of local.pending) {
    const mine = local.outings.find(o => o.id === id);
    if (!mine) continue;
    const server = byId.get(id) ?? null;
    const base = local.acknowledged[id] ?? 0;
    const moved = server ? server.revision > base : false;
    const vanished = !server && base > 0;
    if (moved || vanished || prior.has(id)) {
      found.push({ id, local: mine, server: server ?? prior.get(id)?.server ?? null, detectedAt: prior.get(id)?.detectedAt ?? now });
    }
  }
  return found;
}

/** Apply a 409 refresh: non-pending records reconcile, pending ones stay
 *  exactly as staged and are surfaced as conflicts. */
export function applyLegacyConflictRefresh(
  local: LegacyStore, remote: LegacyOuting[], gps: GpsLegacyOuting[], gpsCoverage: string, now: string,
): LegacyStore {
  const next = reconcileLegacyStore(local, remote, gps, gpsCoverage);
  return { ...next, conflicts: detectLegacyConflicts(next, remote, now) };
}

const snapshot = (o: LegacyOuting | null) => (o ? { ...o, mergedOriginals: [] } as Record<string, unknown> : null);
const boundedOriginals = (existing: Record<string, unknown>[], add: Record<string, unknown>[]) =>
  [...existing, ...add].slice(-100);

export function canKeepLocal(c: LegacyConflict) { return !(c.server?.deleted || (!c.server && !c.local.deleted)); }
export function canKeepBoth(c: LegacyConflict) { return !c.local.deleted; }

/**
 * Explicit owner resolution. Every choice archives both snapshots (bounded),
 * a server tombstone is never revived under the same id, and keep-both forks
 * the local copy under a fresh id.
 */
export function resolveLegacyConflict(
  store: LegacyStore, id: string, choice: LegacyConflictChoice, now: string, newId: () => string,
): LegacyStore {
  const conflict = store.conflicts.find(c => c.id === id);
  if (!conflict) throw new Error("This conflict is no longer open.");
  const { local, server } = conflict;
  const outings = new Map(store.outings.map(o => [o.id, o]));
  const pending = new Set(store.pending);
  const acknowledged = { ...store.acknowledged };
  let copyId: string | null = null;
  const adoptServer = () => {
    pending.delete(id);
    if (server) { outings.set(id, server); acknowledged[id] = server.revision; }
    else if (local.deleted) { outings.set(id, local); }
    else {
      // Server dropped the record: keep a local tombstone rather than resurrecting.
      outings.set(id, legacyOutingSchema.parse({ ...local, deleted: true, updatedAt: now }));
    }
  };
  if (choice === "server") adoptServer();
  else if (choice === "local") {
    if (!canKeepLocal(conflict)) throw new Error("The other copy was deleted. Keep both to save your version as a new outing.");
    const base = server?.revision ?? acknowledged[id] ?? 0;
    acknowledged[id] = base;
    outings.set(id, legacyOutingSchema.parse({
      ...local, revision: base + 1, updatedAt: now,
      mergedOriginals: boundedOriginals(local.mergedOriginals, server ? [snapshot(server)!] : []),
    }));
    pending.add(id);
  } else {
    if (!canKeepBoth(conflict)) throw new Error("Your copy is a deletion; choose keep server or keep deletion.");
    adoptServer();
    copyId = newId();
    outings.set(copyId, legacyOutingSchema.parse({
      ...local, id: copyId, revision: 1, createdAt: now, updatedAt: now, deleted: false, mergedInto: null,
      mergedOriginals: boundedOriginals(local.mergedOriginals, [snapshot(local)!, ...(server ? [snapshot(server)!] : [])]),
    }));
    pending.add(copyId);
  }
  const resolutions = [...store.resolutions, {
    id, choice, resolvedAt: now, copyId, local: snapshot(local)!, server: snapshot(server),
  }].slice(-RESOLUTION_ARCHIVE_LIMIT);
  return {
    ...store, outings: [...outings.values()], pending: [...pending], acknowledged,
    conflicts: store.conflicts.filter(c => c.id !== id), resolutions,
  };
}

/* ── Photos ─────────────────────────────────────────────────────────────── */
export const LEGACY_PHOTO_MAX_BYTES = 5 * 1024 * 1024;
export const LEGACY_PHOTO_REF = /^legacy-photo:([0-9a-f-]{36})$/i;
export const isLegacyPhotoRef = (value: string) => LEGACY_PHOTO_REF.test(value);
export const legacyPhotoIdOf = (value: string) => LEGACY_PHOTO_REF.exec(value)?.[1] ?? null;
export function photoContentType(uri: string): LegacyPhotoEntry["contentType"] | null {
  const ext = uri.split("?")[0].split(".").pop()?.toLowerCase();
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  if (ext === "png") return "image/png";
  if (ext === "webp") return "image/webp";
  return null;
}
/** Owner-scoped device photo predicate. Native: only files under this owner's
 *  private documents folder (or private download cache). Web: only session
 *  blob: URIs. Everything else (other owners' files, https:, data:, content:,
 *  traversal) fails closed. */
export type OwnedPhotoCheck = (uri: string) => boolean;
export function ownedPhotoCheck(opts: { web: boolean; roots: string[] }): OwnedPhotoCheck {
  return uri => {
    if (typeof uri !== "string" || !uri || uri.length > 2048 || isLegacyPhotoRef(uri)) return false;
    // Reject mixed/double encoded traversal as well as literal "..". Native URI
    // decoders must never turn an apparently owned prefix into another account.
    if (/(^|\/)\.\.(\/|$)|%(?:2e|2f|5c|25)|\\/i.test(uri)) return false;
    if (opts.web) return /^blob:/i.test(uri);
    return opts.roots.some(root => !!root && uri.startsWith(root) && uri.length > root.length);
  };
}

/* Nested photo arrays (mergedOriginals snapshots) are bounded and fail explicitly. */
export const PHOTO_WALK_MAX_DEPTH = 8;
export const PHOTO_WALK_MAX_VISITS = 5000;
export class LegacyPhotoWalkError extends Error {}
function walkPhotos(value: unknown, depth: number, budget: { visits: number }, onPhotos: (photos: unknown[]) => unknown[] | null): unknown {
  if (++budget.visits > PHOTO_WALK_MAX_VISITS) throw new LegacyPhotoWalkError("This outing's archived history is too large to back up safely. It stays pending on this device.");
  if (depth > PHOTO_WALK_MAX_DEPTH) throw new LegacyPhotoWalkError("This outing's archived history is nested too deeply to back up safely. It stays pending on this device.");
  if (Array.isArray(value)) return value.map(v => walkPhotos(v, depth + 1, budget, onPhotos));
  if (!value || typeof value !== "object") return value;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (k === "photos" && Array.isArray(v)) {
      const mapped = onPhotos(v);
      if (!mapped) throw new LegacyPhotoUnready();
      out[k] = mapped;
    } else out[k] = walkPhotos(v, depth + 1, budget, onPhotos);
  }
  return out;
}
class LegacyPhotoUnready extends Error {}
/** Every device photo string anywhere in an outing (current + archived snapshots). */
export function allPhotoStrings(outing: LegacyOuting): string[] {
  const found: string[] = [];
  walkPhotos(outing, 0, { visits: 0 }, photos => { photos.forEach(p => { if (typeof p === "string") found.push(p); }); return photos; });
  return found;
}

/** Allocate (once) a stable photoId for each owned device file of pending outings,
 *  including photos held in archived mergedOriginals snapshots. */
export function allocateLegacyPhotos(store: LegacyStore, newId: () => string, owned: OwnedPhotoCheck = () => true): LegacyStore {
  const photos = { ...store.photos };
  for (const o of store.outings) {
    if (!store.pending.includes(o.id)) continue;
    let all: string[];
    try { all = allPhotoStrings(o); } catch { continue; }
    for (const uri of all) {
      if (isLegacyPhotoRef(uri) || photos[uri] || !owned(uri)) continue;
      // Web picks are blob/data URIs; the real type is confirmed from the Blob at upload.
      const contentType = photoContentType(uri) ?? "image/jpeg";
      photos[uri] = { photoId: newId(), state: "allocated", reference: null, sizeBytes: null, contentType };
    }
  }
  return { ...store, photos };
}
/** Payload refs only: device files become ready legacy-photo refs; an outing
 *  with any photo not yet ready returns null and stays pending. */
/** Snapshots (mergedOriginals) are normalized recursively too, so no raw local
 *  path ever reaches the synchronized archive. Throws LegacyPhotoWalkError when
 *  the bounded walk is exceeded; the caller keeps the outing pending. */
export function syncPayloadFor(store: LegacyStore, outing: LegacyOuting, owned: OwnedPhotoCheck = () => true): LegacyOuting | null {
  const map = (photos: unknown[]): unknown[] | null => {
    const refs: string[] = [];
    for (const uri of photos) {
      if (typeof uri !== "string") return null;
      if (isLegacyPhotoRef(uri)) { refs.push(uri); continue; }
      const entry = owned(uri) ? store.photos[uri] : undefined;
      if (!entry || entry.state !== "ready" || !entry.reference || !isLegacyPhotoRef(entry.reference)) return null;
      refs.push(entry.reference);
    }
    return refs;
  };
  try {
    return legacyOutingSchema.parse(walkPhotos(outing, 0, { visits: 0 }, map));
  } catch (failure) {
    if (failure instanceof LegacyPhotoUnready) return null;
    throw failure;
  }
}
/** Owner-local reverse map so a ready reference still renders from the device
 *  file, only when that file is owned by this account. */
export function deviceFileForRef(store: LegacyStore, ref: string, owned: OwnedPhotoCheck = () => true): string | null {
  for (const [uri, entry] of Object.entries(store.photos)) if (entry.reference === ref && owned(uri)) return uri;
  return null;
}
/** Drop a not-yet-ready local mapping (the device original is untouched;
 *  the outing keeps its file and stays pending). */
export function discardLegacyPhotoMapping(store: LegacyStore, photoId: string): LegacyStore {
  const photos = Object.fromEntries(Object.entries(store.photos).filter(([, e]) => !(e.photoId === photoId && e.state !== "ready")));
  return { ...store, photos };
}
