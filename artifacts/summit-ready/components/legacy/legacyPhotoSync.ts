/**
 * Private legacy photo transport.
 * Upload: prepare -> uploadLegacyPhotoBytes (raw octet-stream Blob to our API) ->
 * complete -> legacy-photo:UUID reference. Each step is persisted so a retry
 * resumes rather than re-uploading. Download: authenticated generated
 * getLegacyPhoto with explicit owner headers, cached in an owner-scoped
 * native cache directory or a tracked web object URL. No public URLs and no
 * tokens in query strings.
 */
import { Platform } from "react-native";
import { completeLegacyPhotoUpload, getLegacyPhoto, prepareLegacyPhotoUpload, uploadLegacyPhotoBytes } from "@workspace/api-client-react";
import { LEGACY_PHOTO_MAX_BYTES, ownedPhotoCheck, type LegacyPhotoEntry, type OwnedPhotoCheck } from "@/utils/mountainLegacyStore";
import { legacyPhotoDir, legacyPhotoOwnerSegment } from "./legacyPhotoStorage";

export type AuthHeaders = { headers: { Authorization: string }; signal?: AbortSignal };

async function readDeviceBlob(uri: string): Promise<Blob> {
  const res = await fetch(uri);
  if (!res.ok && res.status !== 0) throw new Error("Device photo unreadable");
  return res.blob();
}

/** Advance one mapping entry as far as it can go; returns the updated entry.
 *  `persist` is called after every state change before the next network step. */
export async function advanceLegacyPhoto(
  uri: string, entry: LegacyPhotoEntry, auth: AuthHeaders,
  persist: (next: LegacyPhotoEntry) => Promise<void>,
): Promise<LegacyPhotoEntry> {
  let current = entry;
  if (current.state === "allocated") {
    const blob = await readDeviceBlob(uri);
    if (blob.size < 1 || blob.size > LEGACY_PHOTO_MAX_BYTES) throw new Error("Photo exceeds the 5 MB limit");
    const contentType = (["image/jpeg", "image/png", "image/webp"] as const).find(c => c === blob.type) ?? current.contentType;
    let prepared: { photoId: string } | null = null;
    try {
      prepared = await prepareLegacyPhotoUpload({ photoId: current.photoId, sizeBytes: blob.size, contentType }, auth);
    } catch (failure) {
      // 409: this stable id is already uploaded/ready server-side; go straight to complete.
      if ((failure as { status?: number })?.status !== 409) throw failure;
    }
    if (prepared) {
      if (prepared.photoId !== current.photoId) throw new Error("Upload identity mismatch");
      // Bytes go only to our API (bounded 5 MB raw body); prepared.uploadUrl is
      // informational and is never fetched, so owner headers never leave the API.
      await uploadLegacyPhotoBytes(current.photoId, blob, auth);
    }
    current = { ...current, contentType, state: "uploaded", sizeBytes: blob.size };
    await persist(current);
  }
  if (current.state === "uploaded") {
    const done = await completeLegacyPhotoUpload(current.photoId, auth);
    if (done.reference !== `legacy-photo:${current.photoId}`) throw new Error("Unexpected photo reference");
    current = { ...current, state: "ready", reference: done.reference };
    await persist(current);
  }
  return current;
}

/* ── Safe resolver ─────────────────────────────────────────────────────── */
const webUrls = new Map<string, Map<string, string>>();
const inflight = new Map<string, Promise<string>>();

async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Photo could not be read"));
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.readAsDataURL(blob);
  });
}

async function nativeCacheDir(owner: string): Promise<string | null> {
  const fs = await import("expo-file-system/legacy");
  const seg = legacyPhotoOwnerSegment(owner);
  if (!fs.cacheDirectory || !seg) return null;
  return `${fs.cacheDirectory}mountain-legacy-photos/${seg}/`;
}

/** Owner-scoped predicate: this owner's private documents folder and private
 *  download cache on native; session blob: URIs on web. */
export async function ownedPhotoCheckFor(owner: string): Promise<OwnedPhotoCheck> {
  if (Platform.OS === "web") return ownedPhotoCheck({ web: true, roots: [] });
  const fs = await import("expo-file-system/legacy");
  const roots: string[] = [];
  if (fs.documentDirectory && legacyPhotoOwnerSegment(owner)) roots.push(legacyPhotoDir(fs.documentDirectory, owner));
  const cache = await nativeCacheDir(owner);
  if (cache) roots.push(cache);
  return ownedPhotoCheck({ web: false, roots });
}

/** Per-owner cache generation. Purge bumps it synchronously, so any download
 *  that started earlier is discarded (revoked/deleted) when it lands. */
const generations = new Map<string, number>();
const generationOf = (owner: string) => generations.get(owner) ?? 0;
const staleError = () => new Error("Your account changed while this photo was loading.");

/** Returns a renderable local URI for a private photo owned by `owner`. */
export function resolveLegacyPhoto(owner: string, photoId: string, auth: () => Promise<AuthHeaders>): Promise<string> {
  const gen = generationOf(owner);
  const key = `${owner}:${gen}:${photoId}`;
  const cached = webUrls.get(owner)?.get(photoId);
  if (cached) return Promise.resolve(cached);
  const existing = inflight.get(key);
  if (existing) return existing;
  const job: Promise<string> = (async () => {
    const live = () => generationOf(owner) === gen;
    if (Platform.OS !== "web") {
      const fs = await import("expo-file-system/legacy");
      const dir = await nativeCacheDir(owner);
      if (!dir) throw new Error("No private cache");
      const path = `${dir}${photoId}`;
      if (!live()) throw staleError();
      if ((await fs.getInfoAsync(path)).exists) {
        if (!live()) throw staleError();
        return path;
      }
      const blob = await getLegacyPhoto(photoId, await auth());
      if (!live()) throw staleError();
      await fs.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
      const data = await blobToBase64(blob);
      if (!live()) throw staleError();
      await fs.writeAsStringAsync(path, data, { encoding: fs.EncodingType.Base64 });
      if (!live()) {
        await fs.deleteAsync(path, { idempotent: true }).catch(() => {});
        throw staleError();
      }
      return path;
    }
    const blob = await getLegacyPhoto(photoId, await auth());
    if (!live()) throw staleError();
    const url = URL.createObjectURL(blob);
    if (!live()) { try { URL.revokeObjectURL(url); } catch { /* ignore */ } throw staleError(); }
    const bucket = webUrls.get(owner) ?? new Map<string, string>();
    bucket.set(photoId, url); webUrls.set(owner, bucket);
    return url;
  })().finally(() => { if (inflight.get(key) === job) inflight.delete(key); });
  inflight.set(key, job);
  return job;
}

/** Account change: synchronously invalidate in-flight loads, revoke every
 *  object URL and drop the native download cache for that owner. Device
 *  originals in documents are not touched. */
export async function purgeLegacyPhotoCache(owner: string | null): Promise<void> {
  const owners = owner ? [owner] : [...new Set([...webUrls.keys(), ...generations.keys()])];
  for (const o of owners) {
    generations.set(o, generationOf(o) + 1);
    for (const k of [...inflight.keys()]) if (k.startsWith(`${o}:`)) inflight.delete(k);
    webUrls.get(o)?.forEach(url => { try { URL.revokeObjectURL(url); } catch { /* already revoked */ } });
    webUrls.delete(o);
  }
  if (Platform.OS !== "web" && owner) {
    const dir = await nativeCacheDir(owner).catch(() => null);
    if (dir) { const fs = await import("expo-file-system/legacy"); await fs.deleteAsync(dir, { idempotent: true }).catch(() => {}); }
  }
}
export const __legacyPhotoCacheSize = (owner: string) => webUrls.get(owner)?.size ?? 0;
