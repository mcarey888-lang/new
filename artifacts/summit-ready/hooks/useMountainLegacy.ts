import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";
import { useAuth } from "@clerk/expo";
import { getMountainLegacy, syncMountainLegacy } from "@workspace/api-client-react";
import {
  calculateLegacyStats, legacyAchievements, legacyOutingSchema, legacyGpsOutingSchema, mergeLegacyOutings,
  type LegacyOuting, type GpsLegacyOuting,
} from "@workspace/mountain-legacy";
import { useApp } from "@/context/AppContext";
import { tokenBelongsToUser } from "@/utils/authRequest";
import {
  readLegacyStore, readLegacyDeviceGps, writeLegacyStore, serializeLegacy, stageLegacyBatch, reconcileLegacyStore,
  type LegacyStore,
} from "@/utils/mountainLegacyStore";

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
  const load = useCallback(async () => {
    const owner = userId;
    if (!owner) return;
    try {
      const next = await readLegacyStore(owner);
      const gps = await readLegacyDeviceGps(owner);
      if (ownerRef.current === owner) {
        setState({ owner, store: next });
        setDeviceState({ owner, gps });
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
  // Existing app history changes trigger a re-read of the owner-keyed storage;
  // no shared-context payload can leak across an account transition.
  useEffect(() => { if (!appLoading) void load(); }, [appLoading, exploreHikes, load]);

  const refresh = useCallback(async () => {
    const owner = userId;
    if (!owner) return;
    await serializeLegacy(owner, async () => {
      if (ownerRef.current !== owner) return;
      setSyncStatus("syncing");
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 12000);
      try {
        const token = await tokenRef.current();
        ensureOwner(owner);
        if (!token || !tokenBelongsToUser(token, owner)) throw new Error("Sign in again to synchronize your private history.");
        const options = { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal };
        let local = await readLegacyStore(owner);
        const pending = local.outings.filter(o => local.pending.includes(o.id));
        for (let index = 0; index < pending.length; index += 100) {
          const batch = pending.slice(index, index + 100);
          ensureOwner(owner);
          await syncMountainLegacy({ outings: batch }, options);
          // Persist receipts under the same owner lock before allowing edits.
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
        setState({ owner, store: local }); setError(null); setSyncStatus("synced");
        notify();
      } catch (failure: unknown) {
        if (ownerRef.current !== owner) return;
        const status = (failure as { status?: number })?.status;
        setSyncStatus(status === 409 ? "conflict" : "error");
        setError(status === 409
          ? "Another copy of this outing changed. Your pending edits are preserved; resolve the conflict before syncing."
          : "History is saved on this device. Sync is unavailable; reconnect and retry. No elevation credits were changed.");
      } finally { clearTimeout(timer); }
    });
  }, [userId]);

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
        setState({ owner, store: next }); setSyncStatus("local"); setError(null);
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
    await save({ ...outing, linkedGpsId: remote?.id ?? `recorded:${local!.sourceId}`, updatedAt: new Date().toISOString() });
  }, [store, save, deviceState, userId]);
  const gps = useMemo((): GpsLegacyOuting[] => {
    const remote = store?.gps ?? [];
    const seen = new Set(remote.flatMap(g => [g.id, ...(g.sourceId ? [g.sourceId] : [])]));
    const local = (deviceState && deviceState.owner === userId ? deviceState.gps : [])
      .filter(h => !seen.has(h.id) && !seen.has(h.sourceId ?? h.id));
    return [...remote, ...local];
  }, [store, deviceState, userId]);
  const outings = store?.outings ?? [];
  const stats = useMemo(() => calculateLegacyStats(outings, gps), [outings, gps]);
  const badges = useMemo(() => legacyAchievements(stats, outings), [stats, outings]);
  return {
    ready: isLoaded && !appLoading && (!userId || !!store), error, syncStatus,
    outings, gps, gpsCoverage: store?.gpsCoverage ?? "Local history only; cross-device synchronization has not loaded.",
    stats, badges, save, saveMany, remove, merge, linkGps, refresh,
  };
}
