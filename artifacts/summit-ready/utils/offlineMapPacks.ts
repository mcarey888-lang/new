import { CACHE_WINDOW_MS, isFresh, tilesForRoute, tileFor, tileKey, type CachedTile, type TileAddress } from "./dayCache";
import { osRouteSupported } from "./osDayCacheStore";
import type { RoutePoint } from "./offRoute";

export interface OfflineMapPack {
  id: string;
  name: string;
  owner: string;
  route: RoutePoint[];
  createdAt: number;
  state: "downloading" | "saved" | "failed";
}
export interface PackCoverage {
  ready: boolean; total: number; available: number; bytes: number; expiresAt: number | null;
}
const required = new WeakMap<readonly RoutePoint[], TileAddress[]>();
export function requiredOfflineTiles(route: readonly RoutePoint[]): TileAddress[] {
  const held = required.get(route);
  if (held) return held;
  if (!Array.isArray(route) || route.length < 2 || !osRouteSupported(route))
    throw Error("Choose a route with valid geometry in Great Britain. No global offline provider is configured.");
  // Bound span enumeration before invoking the existing corridor planner.
  let span = 0;
  for (let i = 1; i < route.length; i++) {
    const a = tileFor(route[i - 1], 17), b = tileFor(route[i], 17);
    span += Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
    if (span > 4000) throw Error("This route is too large. Download a shorter stage.");
  }
  const addresses = tilesForRoute(route);
  if (addresses.length > 4000) throw Error("This route is too large. Download a shorter stage.");
  required.set(route, addresses);
  return addresses;
}
export function validateOfflineRoute(route: readonly RoutePoint[]): void {
  requiredOfflineTiles(route);
}
export function offlineCoverage(route: readonly RoutePoint[], cache: ReadonlyMap<string, CachedTile>, now: number): PackCoverage {
  let addresses: TileAddress[];
  try { addresses = requiredOfflineTiles(route); }
  catch { return { ready: false, total: 0, available: 0, bytes: 0, expiresAt: null }; }
  let available = 0, bytes = 0, expiresAt = Infinity;
  for (const address of addresses) {
    const tile = cache.get(tileKey(address.z, address.x, address.y));
    if (tile && tile.bytes > 0 && isFresh(tile, now)) {
      available++; bytes += tile.bytes;
      expiresAt = Math.min(expiresAt, tile.fetchedAt + CACHE_WINDOW_MS);
    }
  }
  return { ready: addresses.length > 0 && available === addresses.length, total: addresses.length,
    available, bytes, expiresAt: available ? expiresAt : null };
}
export interface PackFiles {
  read(path: string): Promise<string>;
  write(path: string, value: string): Promise<void>;
  mkdir(path: string): Promise<void>;
  list(path: string): Promise<string[]>;
  remove(path: string): Promise<void>;
  move(from: string, to: string): Promise<void>;
}
/** Geometry is private; public raster tiles may be shared across owners. No token is stored. */
export class OfflineMapPacks {
  constructor(private root: string, private files: PackFiles) {}
  private directory(owner: string) {
    if (!/^user_[A-Za-z0-9]+$/.test(owner)) throw Error("A local recording owner is required.");
    return `${this.root}${owner}/`;
  }
  async list(owner: string): Promise<OfflineMapPack[]> {
    const path = this.directory(owner);
    const out: OfflineMapPack[] = [];
    const names = await this.files.list(path);
    const ids = [...new Set(names.filter(n => /^[a-f0-9]{64}\.(json|pending)$/.test(n)).map(n => n.split(".")[0]))];
    for (const id of ids) {
      let text: string | null = null;
      let pending = false;
      // Recover a complete pending write, but don't replace a good old record
      // with a torn write after a process interruption.
      for (const suffix of ["pending", "json"]) {
        if (!names.includes(`${id}.${suffix}`)) continue;
        const candidate = await this.files.read(`${path}${id}.${suffix}`);
        try { JSON.parse(candidate); text = candidate; pending = suffix === "pending"; break; }
        catch { /* Try the last complete record; no geometry is invented. */ }
      }
      if (text === null) throw Error("Offline route metadata is damaged. Remove the download and retry.");
      if (text.length > 2_000_000) throw Error("Offline route metadata exceeds its storage limit.");
      let pack: OfflineMapPack;
      try { pack = JSON.parse(text); } catch { throw Error("Offline route metadata is damaged. Remove the download and retry."); }
      if (pack.owner !== owner || pack.id !== id) throw Error("Offline route owner mismatch.");
      validateOfflineRoute(pack.route);
      if (typeof pack.name !== "string" || pack.name.length > 160 || !Number.isFinite(pack.createdAt) ||
          !["saved", "failed", "downloading"].includes(pack.state)) throw Error("Invalid offline route metadata.");
      out.push(pack);
      if (pending) {
        await this.files.remove(`${path}${id}.json`);
        await this.files.move(`${path}${id}.pending`, `${path}${id}.json`);
      } else if (names.includes(`${id}.pending`)) await this.files.remove(`${path}${id}.pending`);
    }
    return out.sort((a, b) => b.createdAt - a.createdAt);
  }
  async save(pack: OfflineMapPack): Promise<void> {
    const path = this.directory(pack.owner);
    if (!/^[a-f0-9]{64}$/.test(pack.id)) throw Error("Invalid offline route identity.");
    validateOfflineRoute(pack.route);
    if (pack.name.length > 160) throw Error("Route name is too long.");
    const records = await this.list(pack.owner);
    if (!records.some(p => p.id === pack.id) && records.length >= 10)
      throw Error("Ten routes are already saved. Remove a route before downloading another.");
    const value = JSON.stringify(pack);
    if (value.length > 2_000_000) throw Error("Offline route is too large.");
    await this.files.mkdir(path);
    const temp = `${path}${pack.id}.pending`;
    await this.files.write(temp, value);
    // Complete pending geometry is recoverable if a platform cannot atomically replace.
    await this.files.remove(`${path}${pack.id}.json`);
    await this.files.move(temp, `${path}${pack.id}.json`);
  }
  async remove(owner: string, id: string) {
    if (!/^[a-f0-9]{64}$/.test(id)) throw Error("Invalid offline route identity.");
    await this.files.remove(`${this.directory(owner)}${id}.json`);
    await this.files.remove(`${this.directory(owner)}${id}.pending`);
  }
  async clearOwner(owner: string) { await this.files.remove(this.directory(owner)); }
}

export function mercator(point: RoutePoint, z: number) {
  const lat = Math.max(-85.05112878, Math.min(85.05112878, point.latitude)) * Math.PI / 180;
  const world = 256 * 2 ** z;
  return { x: (point.longitude + 180) / 360 * world,
    y: (1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2 * world };
}
/** Bounded visible raster addresses; never substitutes network URLs for absent files. */
export function visibleOfflineTiles(center: { x: number; y: number }, z: number, width: number, height: number) {
  const out: { z: number; x: number; y: number; left: number; top: number }[] = [];
  const left = center.x - width / 2, top = center.y - height / 2;
  for (let x = Math.floor(left / 256); x <= Math.floor((left + width) / 256); x++)
    for (let y = Math.floor(top / 256); y <= Math.floor((top + height) / 256); y++) {
      if (out.length >= 100) return out;
      if (x >= 0 && y >= 0 && x < 2 ** z && y < 2 ** z)
        out.push({ z, x, y, left: x * 256 - left, top: y * 256 - top });
    }
  return out;
}
