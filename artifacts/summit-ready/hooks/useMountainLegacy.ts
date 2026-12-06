import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";
import { useAuth } from "@clerk/expo";
import * as Crypto from "expo-crypto";
import {
  deleteLegacyPhoto, getLegacyPhotoInventory, getLegacyRouteEstimates, getMountainLegacy, syncMountainLegacy, verifyLegacyRecording,
} from "@workspace/api-client-react";
import {
  calculateLegacyStats, legacyAchievements, reconcileLegacyActivities, legacyOutingSchema, legacyGpsOutingSchema, mergeLegacyOutings,
  type LegacyOuting, type GpsLegacyOuting,
} from "@workspace/mountain-legacy";
import { useApp } from "@/context/AppContext";
import { tokenBelongsToUser } from "@/utils/authRequest";
import {
  readLegacyStore, readLegacyDeviceGps, writeLegacyStore, serializeLegacy, stageLegacyBatch, reconcileLegacyStore,
  applyLegacyConflictRefresh, resolveLegacyConflict, allocateLegacyPhotos, syncPayloadFor, deviceFileForRef, legacyPhotoIdOf, discardLegacyPhotoMapping, LegacyPhotoWalkError,
  type LegacyStore, type LegacyConflictChoice,
} from "@/utils/mountainLegacyStore";
import { advanceLegacyPhoto, ownedPhotoCheckFor, resolveLegacyPhoto, type AuthHeaders } from "@/components/legacy/legacyPhotoSync";
import {
  parseInventory, parseRouteEstimates, parseVerification,
  type LegacyInventory, type LegacyRouteEstimates, type LegacyVerification,
} from "@/components/legacy/legacyModel";

const listeners = new Set<() => void>();
const notify = () => listeners.forEach(listener => listener());
type SyncStatus = "local" | "syncing" | "synced" | "conflict" | "error";

export function useMountainLegacy() {
  const { userId, getToken, isLoaded } = useAuth();
  const { exploreHikes, isLoading: appLoading } = useApp();
  const [state, setState] = useState<{ owner: string; store: LegacyStore } | null>(null);
  const [deviceState, setDeviceState] = useState<{ owner: string; gps: GpsLegacyOuting[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>("local");
  const ownerRef = useRef(userId); ownerRef.current = userId;
  useEffect(() => {
    ownerRef.current = userId;
    return () => { if (ownerRef.current === userId) ownerRef.current = null; };
  }, [userId]);
  const tokenRef = useRef(getToken); tokenRef.current = getToken;
  const store = state && state.owner === userId ? state.store : null;
  const ensureOwner = (owner: string) => {
    if (ownerRef.current !== owner) throw new Error("Your account changed. Reopen Mountain Legacy for the current account.");
  };
  /** Explicit owner-token headers; refuses a token minted for another account. */
  const authFor = useCallback(async (owner: string, signal?: AbortSignal): Promise<AuthHeaders> => {
    const token = await tokenRef.current();
    ensureOwner(owner);
    if (!token || !tokenBelongsToUser(token, owner)) throw new Error("Sign in again to reach your private history.");
    return { headers: { Authorization: `Bearer ${token}` }, ...(signal ? { signal } : {}) };
  }, []);
  const load = useCallback(async () => {
    const owner = userId;
    if (!owner) return;
    try {
      const next = await readLegacyStore(owner);
      const gps = await readLegacyDeviceGps(owner);
      if (ownerRef.current === owner) {
        setState({ owner, store: next });
        setDeviceState({ owner, gps });
        if (next.conflicts.length) setSyncStatus("conflict");
      }
    } catch {
      if (ownerRef.current === owner) setError("Your saved history could not be read. It has not been replaced. Retry or contact support.");
    }
  }, [userId]);
  useEffect(() => {
    setError(null); setSyncStatus("local"); setState(null); setDeviceState(null);
    void load();
    listeners.add(load);
    return () => { listeners.delete(load); };
  }, [load]);
  useEffect(() => { if (!appLoading) void load(); }, [appLoading, exploreHikes, load]);

  const refresh = useCallback(async () => {
    const owner = userId;
    if (!owner) return;
    await serializeLegacy(owner, async () => {
      if (ownerRef.current !== owner) return;
      setSyncStatus("syncing");
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      let options: AuthHeaders | null = null;
      let photoBacklog = 0;
      try {
        options = await authFor(owner, controller.signal);
        let local = await readLegacyStore(owner);
        // Stable photoIds are persisted before any upload is attempted.
        const owned = await ownedPhotoCheckFor(owner);
        local = allocateLegacyPhotos(local, () => Crypto.randomUUID(), owned);
        await writeLegacyStore(owner, local);
        for (const [uri, entry] of Object.entries(local.photos)) {
          if (entry.state === "ready") continue;
          if (!owned(uri)) { photoBacklog++; continue; } // never read a file outside this owner's scope
          try {
            await advanceLegacyPhoto(uri, entry, options, async next => {
              ensureOwner(owner);
              local = { ...local, photos: { ...local.photos, [uri]: next } };
              await writeLegacyStore(owner, local);
            });
          } catch (failure) {
            if (ownerRef.current !== owner) throw failure;
            photoBacklog++; // device file retained; retried next refresh
          }
        }
        const conflicted = new Set(local.conflicts.map(c => c.id));
        let archiveBlocked: string | null = null;
        const payloads = local.outings
          .filter(o => local.pending.includes(o.id) && !conflicted.has(o.id))
          .flatMap(o => {
            try { const p = syncPayloadFor(local, o, owned); if (!p) photoBacklog = Math.max(photoBacklog, 1); return p ? [p] : []; }
            catch (failure) { if (failure instanceof LegacyPhotoWalkError) { archiveBlocked = failure.message; return []; } throw failure; }
          });
        for (let index = 0; index < payloads.length; index += 100) {
          const batch = payloads.slice(index, index + 100);
          ensureOwner(owner);
          await syncMountainLegacy({ outings: batch }, options);
          batch.forEach(o => { local.acknowledged[o.id] = o.revision; });
          const acknowledgedIds = new Set(batch.map(o => o.id));
          local.pending = local.pending.filter(id => !acknowledgedIds.has(id));
          await writeLegacyStore(owner, local);
        }
        ensureOwner(owner);
        const remote = await getMountainLegacy(options);
        ensureOwner(owner);
        const outings = remote.outings.map(o => legacyOutingSchema.parse(o));
        local = reconcileLegacyStore(local, outings, legacyGpsOutingSchema.array().parse(remote.gps), remote.gpsCoverage);
        await writeLegacyStore(owner, local);
        ensureOwner(owner);
        setState({ owner, store: local });
        if (local.conflicts.length) { setSyncStatus("conflict"); setError(null); }
        else if (archiveBlocked) { setSyncStatus("error"); setError(archiveBlocked); }
        else if (photoBacklog) {
          setSyncStatus("error");
          setError(`${photoBacklog} ${photoBacklog === 1 ? "photo is" : "photos are"} still on this device waiting to back up. Outings using them stay pending; nothing was lost.`);
        } else { setError(null); setSyncStatus("synced"); }
        notify();
      } catch (failure: unknown) {
        if (ownerRef.current !== owner) return;
        const status = (failure as { status?: number })?.status;
        if (status === 409 && options) {
          // Local pending work blocks reconciliation of those ids, but we still
          // fetch the server copies so the owner can compare and choose.
          try {
            const remote = await getMountainLegacy(options);
            ensureOwner(owner);
            const outings = remote.outings.map(o => legacyOutingSchema.parse(o));
            const gps = legacyGpsOutingSchema.array().parse(remote.gps);
            const local = applyLegacyConflictRefresh(await readLegacyStore(owner), outings, gps, remote.gpsCoverage, new Date().toISOString());
            await writeLegacyStore(owner, local);
            ensureOwner(owner);
            setState({ owner, store: local });
            setSyncStatus("conflict");
            setError(local.conflicts.length
              ? null
              : "The server rejected a change but no differing copy was found. Your pending edits are preserved; retry shortly.");
            notify();
          } catch {
            if (ownerRef.current !== owner) return;
            setSyncStatus("conflict");
            setError("Another copy of this outing changed, and the server copy could not be read. Your pending edits are preserved; retry to compare.");
          }
          return;
        }
        setSyncStatus("error");
        setError("History is saved on this device. Sync is unavailable; reconnect and retry. No elevation credits were changed.");
      } finally { clearTimeout(timer); }
    });
  }, [userId, authFor]);

  useEffect(() => {
    if (!userId || !isLoaded) return;
    void refresh();
    const subscription = AppState.addEventListener("change", next => { if (next === "active") void refresh(); });
    return () => subscription.remove();
  }, [refresh, isLoaded, userId]);

  const saveMany = useCallback(async (outings: LegacyOuting[]) => {
    const owner = userId;
    if (!owner) throw new Error("Sign in to keep mountain history securely separated by account.");
    await serializeLegacy(owner, async () => {
      ensureOwner(owner);
      const local = await readLegacyStore(owner);
      const next = stageLegacyBatch(local, outings);
      await writeLegacyStore(owner, next);
      if (ownerRef.current === owner) {
        setState({ owner, store: next }); setSyncStatus(next.conflicts.length ? "conflict" : "local"); setError(null);
        notify();
      }
    });
    void refresh();
  }, [userId, refresh]);
  const save = useCallback((outing: LegacyOuting) => saveMany([outing]), [saveMany]);
  const remove = useCallback(async (id: string) => {
    const outing = store?.outings.find(o => o.id === id);
    if (!outing) throw new Error("Outing not found.");
    await save({ ...outing, deleted: true, updatedAt: new Date().toISOString() });
  }, [store, save]);
  const merge = useCallback(async (keepId: string, removeId: string) => {
    const keep = store?.outings.find(o => o.id === keepId);
    const remove = store?.outings.find(o => o.id === removeId);
    if (!keep || !remove) throw new Error("Choose two saved outings.");
    const merged = mergeLegacyOutings(keep, remove, new Date().toISOString());
    await saveMany([merged.survivor, merged.tombstone]);
  }, [store, saveMany]);
  const linkGps = useCallback(async (manualId: string, gpsId: string) => {
    const outing = store?.outings.find(o => o.id === manualId);
    const remote = store?.gps.find(g => g.id === gpsId);
    const local = deviceState && deviceState.owner === userId ? deviceState.gps.find(g => g.id === gpsId) : undefined;
    if (!outing || (!remote && !local))
      throw new Error("Choose an owned GPS recording.");
    await save({ ...outing, linkedGpsId: remote?.id ?? (local!.gainSource === "manual" ? local!.id : `recorded:${local!.sourceId}`), updatedAt: new Date().toISOString() });
  }, [store, save, deviceState, userId]);

  const resolveConflict = useCallback(async (id: string, choice: LegacyConflictChoice) => {
    const owner = userId;
    if (!owner) throw new Error("Sign in to resolve conflicts.");
    await serializeLegacy(owner, async () => {
      ensureOwner(owner);
      const next = resolveLegacyConflict(await readLegacyStore(owner), id, choice, new Date().toISOString(), () => Crypto.randomUUID());
      await writeLegacyStore(owner, next);
      ensureOwner(owner);
      setState({ owner, store: next });
      setSyncStatus(next.conflicts.length ? "conflict" : "local");
      notify();
    });
    void refresh();
  }, [userId, refresh]);

  const verifyRecording = useCallback(async (hikeId: string): Promise<LegacyVerification> => {
    const owner = userId;
    if (!owner) throw new Error("Sign in to check a recording.");
    const result = parseVerification(await verifyLegacyRecording(hikeId, await authFor(owner)));
    ensureOwner(owner);
    return result;
  }, [userId, authFor]);

  const loadInventory = useCallback(async (): Promise<LegacyInventory> => {
    const owner = userId;
    if (!owner) throw new Error("Sign in to view photo storage.");
    const inv = parseInventory(await getLegacyPhotoInventory(await authFor(owner)));
    ensureOwner(owner);
    return inv;
  }, [userId, authFor]);

  /** Only unreferenced server media; a 409 (still referenced) is surfaced, not forced. */
  const deleteServerPhoto = useCallback(async (photoId: string): Promise<"deleted" | "in-use"> => {
    const owner = userId;
    if (!owner) throw new Error("Sign in first.");
    const inUse = (store?.outings ?? []).some(o => !o.deleted && o.photos.some(p => legacyPhotoIdOf(p) === photoId
      || Object.entries(store?.photos ?? {}).some(([uri, e]) => e.photoId === photoId && uri === p)));
    if (inUse) return "in-use";
    try { await deleteLegacyPhoto(photoId, await authFor(owner)); return "deleted"; }
    catch (failure) { if ((failure as { status?: number })?.status === 409) return "in-use"; throw failure; }
  }, [userId, authFor, store]);

  /** Discard an upload that never completed: server reservation (idempotent
   *  DELETE) and the local mapping. The device original and its pending outing stay. */
  const discardPendingUpload = useCallback(async (photoId: string): Promise<"deleted" | "in-use"> => {
    const owner = userId;
    if (!owner) throw new Error("Sign in first.");
    try { await deleteLegacyPhoto(photoId, await authFor(owner)); }
    catch (failure) {
      const status = (failure as { status?: number })?.status;
      if (status === 409) return "in-use";
      if (status !== 404) throw failure;
    }
    await serializeLegacy(owner, async () => {
      ensureOwner(owner);
      const next = discardLegacyPhotoMapping(await readLegacyStore(owner), photoId);
      await writeLegacyStore(owner, next);
      ensureOwner(owner);
      setState({ owner, store: next });
    });
    return "deleted";
  }, [userId, authFor]);
  const pendingUploads = useMemo(() => Object.values(store?.photos ?? {}).filter(p => p.state !== "ready")
    .map(p => ({ photoId: p.photoId, state: p.state, sizeBytes: p.sizeBytes })), [store]);

  const routeEstimates = useCallback(async (mountainId: string): Promise<LegacyRouteEstimates> => {
    const owner = userId;
    if (!owner) throw new Error("Sign in first.");
    const res = parseRouteEstimates(await getLegacyRouteEstimates({ mountainId }, await authFor(owner)));
    ensureOwner(owner);
    return res;
  }, [userId, authFor]);

  /** The single safe resolver used by detail, form and share card. */
  const photoUri = useCallback(async (ref: string): Promise<string> => {
    const owner = userId;
    if (!owner) throw new Error("Signed out");
    const owned = await ownedPhotoCheckFor(owner);
    ensureOwner(owner);
    const photoId = legacyPhotoIdOf(ref);
    if (!photoId) {
      // Fail closed: another account's file, https:, data: or traversal never renders.
      if (!owned(ref)) throw new Error("This photo is not stored for your account.");
      return ref;
    }
    const device = store ? deviceFileForRef(store, ref, owned) : null;
    if (device) return device;
    const uri = await resolveLegacyPhoto(owner, photoId, () => authFor(owner));
    ensureOwner(owner);
    return uri;
  }, [userId, store, authFor]);

  const gps = useMemo((): GpsLegacyOuting[] => {
    // Server projections first, so the transitive alias union keeps them.
    const remote = store?.gps ?? [];
    const local = deviceState && deviceState.owner === userId ? deviceState.gps : [];
    return reconcileLegacyActivities([...remote, ...local]);
  }, [store, deviceState, userId]);
  const outings = store?.outings ?? [];
  const stats = useMemo(() => calculateLegacyStats(outings, gps), [outings, gps]);
  const badges = useMemo(() => legacyAchievements(stats, outings), [stats, outings]);
  const photoBacklog = useMemo(() => Object.values(store?.photos ?? {}).filter(p => p.state !== "ready").length, [store]);
  return {
    ready: isLoaded && !appLoading && (!userId || !!store), error, syncStatus,
    outings, gps, gpsCoverage: store?.gpsCoverage ?? "Local history only; cross-device synchronization has not loaded.",
    conflicts: store?.conflicts ?? [], resolutions: store?.resolutions ?? [], photoBacklog, pendingUploads, discardPendingUpload,
    stats, badges, save, saveMany, remove, merge, linkGps, refresh,
    resolveConflict, verifyRecording, loadInventory, deleteServerPhoto, routeEstimates, photoUri,
  };
}
