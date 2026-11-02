import type { PointBatch } from "./hikeReliability";

export type GpsFailureCode = "background-task-error" | "point-storage-error" | "checkpoint-read-error";
export type GpsWarning = { codes: GpsFailureCode[]; firstAt: number; dismissed: boolean };
type Store = {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<unknown>;
  removeItem(key: string): Promise<unknown>;
};
type Owner = { userId?: string; routeId?: string; status?: string };
type Fix = { timestamp: number; coords: {
  latitude: number; longitude: number; altitude: number | null;
  speed: number | null; accuracy: number | null; altitudeAccuracy?: number | null;
} };
const codes: GpsFailureCode[] = ["background-task-error", "point-storage-error", "checkpoint-read-error"];
const scope = (owner: string, route: string) => JSON.stringify([owner, route]);
export const gpsWarningKey = (owner: string, route: string) =>
  `summitready_gps_warning_v1_${scope(owner, route)}`;
export const GPS_WARNING_TEXT =
  "A background GPS or saving problem occurred. Your recording may have gaps. " +
  "Previously saved points are kept; unsaved points are retried while this process is running. " +
  "Recovery has not been verified.";

/** No coordinates, owner IDs, route IDs or provider error strings reach diagnostics.
 * Pending batches are PRIVATE recording data, not diagnostic payloads.
 * Memory is only a best-effort fallback; process death can still lose unsaved points.
 */
export function createBackgroundGpsDiagnostics(
  store: Store,
  report: (code: GpsFailureCode) => void,
  now = Date.now,
) {
  const warnings = new Map<string, GpsWarning>();
  const pending = new Map<string, Map<string, { key: string; batch: PointBatch }>>();
  const locks = new Map<string, Promise<unknown>>();
  const reported = new Set<string>();
  async function serial<T>(key: string, action: () => Promise<T>): Promise<T> {
    const result = (locks.get(key) ?? Promise.resolve()).catch(() => {}).then(action);
    locks.set(key, result);
    try { return await result; }
    finally { if (locks.get(key) === result) locks.delete(key); }
  }
  async function load(owner: string, route: string): Promise<GpsWarning | null> {
    const key = scope(owner, route);
    if (warnings.has(key)) return warnings.get(key)!;
    try {
      const raw = await store.getItem(gpsWarningKey(owner, route));
      if (!raw) return null;
      const value = JSON.parse(raw) as GpsWarning;
      if (!Array.isArray(value.codes) || !value.codes.every(code => codes.includes(code)) ||
          !Number.isFinite(value.firstAt) || typeof value.dismissed !== "boolean") return null;
      warnings.set(key, value);
      return value;
    } catch { return null; }
  }
  async function failure(owner: string, route: string, code: GpsFailureCode) {
    await serial(`warning:${scope(owner, route)}`, async () => {
      const previous = await load(owner, route);
      if (previous?.codes.includes(code)) return;
      const value: GpsWarning = {
        codes: [...(previous?.codes ?? []), code],
        firstAt: previous?.firstAt ?? now(), dismissed: false,
      };
      warnings.set(scope(owner, route), value);
      // Only a fixed, allowlisted code is logged, once per code/recording.
      report(code);
      try { await store.setItem(gpsWarningKey(owner, route), JSON.stringify(value)); }
      catch { /* Memory warning remains visible if the device store itself fails. */ }
    });
  }
  async function flush(owner: string, route: string, owns: () => Promise<boolean>) {
    const retained = pending.get(scope(owner, route));
    if (!retained) return;
    for (const [id, value] of retained) {
      if (!await owns()) return;
      try {
        await store.setItem(value.key, JSON.stringify(value.batch));
        // A delayed write must not recreate recovery data after discard/switch.
        if (!await owns()) {
          await store.removeItem(value.key);
          return;
        }
        retained.delete(id);
      } catch { await failure(owner, route, "point-storage-error"); return; }
    }
    if (!retained.size) pending.delete(scope(owner, route));
  }
  return {
    async retained(owner: string, route: string, readActive: () => Promise<Owner | null>) {
      const active = await readActive();
      if (active?.userId !== owner || active.routeId !== route) return [];
      return [...(pending.get(scope(owner, route))?.values() ?? [])].map(value => value.batch);
    },
    async acknowledgeRetained(owner: string, route: string, ids: readonly string[]) {
      await serial(`points:${scope(owner, route)}`, async () => {
        const values = pending.get(scope(owner, route));
        ids.forEach(id => values?.delete(id));
        if (!values?.size) pending.delete(scope(owner, route));
      });
    },
    async read(owner: string, route: string) {
      const value = await load(owner, route);
      return value && !value.dismissed ? { ...value, codes: [...value.codes] } : null;
    },
    async dismiss(owner: string, route: string) {
      await serial(`warning:${scope(owner, route)}`, async () => {
        const value = await load(owner, route);
        if (!value) return;
        const dismissed = { ...value, dismissed: true };
        warnings.set(scope(owner, route), dismissed);
        try { await store.setItem(gpsWarningKey(owner, route), JSON.stringify(dismissed)); }
        catch { /* Dismissal is process-local if storage is unavailable. */ }
      });
    },
    async retry(owner: string, route: string, readActive: () => Promise<Owner | null>) {
      await serial(`points:${scope(owner, route)}`, () => flush(owner, route, async () => {
        const active = await readActive();
        return active?.userId === owner && active.routeId === route &&
          (active.status === "tracking" || active.status === "paused");
      })).catch(() => failure(owner, route, "checkpoint-read-error"));
    },
    async handle(
      input: { data?: { locations?: Fix[] }; error?: unknown },
      readActive: () => Promise<Owner | null>,
      keyForBatch: (route: string, at: number, id: string) => string,
    ) {
      let active: Owner | null;
      try { active = await readActive(); }
      catch {
        // Unknown ownership is not permission to warn the next signed-in user.
        if (!reported.has("checkpoint-read-error")) {
          reported.add("checkpoint-read-error"); report("checkpoint-read-error");
        }
        return;
      }
      if (!active?.userId || !active.routeId || active.status !== "tracking") return;
      const owner = active.userId, route = active.routeId;
      if (input.error) await failure(owner, route, "background-task-error");
      const locations = input.data?.locations;
      if (!Array.isArray(locations)) {
        if (locations !== undefined) await failure(owner, route, "background-task-error");
        return;
      }
      const valid = locations.filter(loc => loc?.coords &&
        Number.isFinite(loc.timestamp) && Number.isFinite(loc.coords.latitude) &&
        Number.isFinite(loc.coords.longitude));
      if (valid.length !== locations.length) await failure(owner, route, "background-task-error");
      if (!valid.length) return;
      const id = `${valid[0].timestamp}_${Math.random().toString(36).slice(2, 9)}`;
      const batch: PointBatch = { id, routeId: route, points: valid.map(loc => ({
        lat: loc.coords.latitude, lon: loc.coords.longitude, alt: loc.coords.altitude,
        ts: loc.timestamp, speed: loc.coords.speed, acc: loc.coords.accuracy,
        altAcc: loc.coords.altitudeAccuracy,
      })) };
      await serial(`points:${scope(owner, route)}`, async () => {
        const key = scope(owner, route);
        const retained = pending.get(key) ?? new Map();
        retained.set(id, { key: keyForBatch(route, now(), id), batch });
        pending.set(key, retained);
        await flush(owner, route, async () => {
          const latest = await readActive();
          return latest?.userId === owner && latest.routeId === route && latest.status === "tracking";
        });
      }).catch(() => failure(owner, route, "checkpoint-read-error"));
    },
  };
}
