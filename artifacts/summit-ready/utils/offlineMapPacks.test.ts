import { afterEach, beforeEach, describe, expect, it } from "vitest";
import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { OfflineMapPacks, offlineCoverage, validateOfflineRoute, mercator, visibleOfflineTiles, type OfflineMapPack, type PackFiles } from "./offlineMapPacks";
import { CACHE_WINDOW_MS, tileKey, tilesForRoute, type CachedTile } from "./dayCache";
const route = [{ latitude: 54.55, longitude: -3.1 }, { latitude: 54.551, longitude: -3.101 }];
const now = 1_800_000_000_000;
const record = (n: number, owner = "user_A"): OfflineMapPack =>
  ({ id: n.toString(16).padStart(64, "0"), name: "Synthetic route", owner, route, createdAt: now, state: "saved" });
let root: string, files: PackFiles, packs: OfflineMapPacks;
beforeEach(async () => {
  root = `${await fs.mkdtemp(join(tmpdir(), "summit-offline-packs-"))}/`;
  files = {
    read: p => fs.readFile(p, "utf8"), write: (p, value) => fs.writeFile(p, value),
    mkdir: async p => { await fs.mkdir(p, { recursive: true }); },
    list: async p => { try { return await fs.readdir(p); } catch (e: any) { if (e.code === "ENOENT") return []; throw e; } },
    remove: p => fs.rm(p, { recursive: true, force: true }), move: (a, b) => fs.rename(a, b),
  };
  packs = new OfflineMapPacks(root, files);
});
afterEach(async () => { await fs.rm(root, { recursive: true, force: true }); });
describe("private route packs / coverage", () => {
  it("persists exact route geometry and restores it without network after process recreation", async () => {
    await packs.save(record(1));
    expect(await new OfflineMapPacks(root, files).list("user_A")).toEqual([record(1)]);
  });
  it("does not read account A's private routes as B", async () => {
    await packs.save(record(1));
    expect(await packs.list("user_B")).toEqual([]);
  });
  it("rejects owner path traversal before filesystem access", async () => {
    await expect(packs.list("../user_A")).rejects.toThrow("owner");
  });
  it("rejects a copied file whose embedded owner differs", async () => {
    await packs.save(record(1));
    await files.mkdir(root + "user_B/");
    await fs.copyFile(`${root}user_A/${record(1).id}.json`, `${root}user_B/${record(1).id}.json`);
    await expect(packs.list("user_B")).rejects.toThrow("owner mismatch");
  });
  it("enforces ten routes while allowing an existing download to resume", async () => {
    for (let i = 1; i <= 10; i++) await packs.save(record(i));
    await expect(packs.save(record(11))).rejects.toThrow("Ten routes");
    await expect(packs.save(record(1))).resolves.toBeUndefined();
  });
  it("recovers complete pending geometry after interruption in replacement", async () => {
    await packs.save(record(1));
    await files.write(`${root}user_A/${record(1).id}.pending`, JSON.stringify({ ...record(1), state: "downloading" }));
    await files.remove(`${root}user_A/${record(1).id}.json`);
    expect((await new OfflineMapPacks(root, files).list("user_A"))[0].state).toBe("downloading");
  });
  it("keeps the last complete geometry when a pending write was torn", async () => {
    await packs.save(record(1));
    await files.write(`${root}user_A/${record(1).id}.pending`, "{torn");
    expect(await packs.list("user_A")).toEqual([record(1)]);
  });
  it("reports filesystem deletion failure rather than claiming cleanup succeeded", async () => {
    const broken = new OfflineMapPacks(root, { ...files, remove: async () => { throw Error("disk failure"); } });
    await expect(broken.remove("user_A", record(1).id)).rejects.toThrow("disk failure");
  });
  it("clears only the selected owner's private route files", async () => {
    await packs.save(record(1)); await packs.save(record(2, "user_B"));
    await packs.clearOwner("user_A");
    expect(await packs.list("user_A")).toEqual([]);
    expect(await packs.list("user_B")).toEqual([record(2, "user_B")]);
  });
  it.each([[], [{ latitude: 45.8, longitude: 6.8 }, { latitude: 45.81, longitude: 6.81 }],
    [{ latitude: NaN, longitude: -3 }, route[0]]])("refuses absent/invalid/unsupported geometry %#", invalid => {
    expect(() => validateOfflineRoute(invalid)).toThrow();
    expect(offlineCoverage(invalid, new Map(), now).ready).toBe(false);
  });
  it("bounds very long sparse geometry before corridor enumeration", () => {
    expect(() => validateOfflineRoute([{ latitude: 49, longitude: -9 }, { latitude: 61, longitude: 2 }])).toThrow("too large");
  });
  const fullCache = (): Map<string, CachedTile> => new Map(tilesForRoute(route).map(t =>
    [tileKey(t.z, t.x, t.y), { ...t, fetchedAt: now, bytes: 100 }]));
  it("requires every corridor tile at every downloaded zoom, not just waypoint tiles", () => {
    const cache = fullCache();
    expect(offlineCoverage(route, cache, now).ready).toBe(true);
    cache.delete([...cache.keys()][0]);
    expect(offlineCoverage(route, cache, now).ready).toBe(false);
  });
  it("uses earliest immutable fetch deadline and real byte totals", () => {
    const cache = fullCache();
    const first = [...cache.values()][0]; first.fetchedAt = now - 3600_000;
    expect(offlineCoverage(route, cache, now).expiresAt).toBe(now - 3600_000 + CACHE_WINDOW_MS);
    expect(offlineCoverage(route, cache, now).bytes).toBe(cache.size * 100);
  });
  it("denies expired, future-clock or missing-byte tiles without deleting geometry", async () => {
    await packs.save(record(1)); const cache = fullCache();
    expect(offlineCoverage(route, cache, now + CACHE_WINDOW_MS).ready).toBe(false);
    expect(offlineCoverage(route, cache, now - 1).ready).toBe(false);
    [...cache.values()][0].bytes = 0;
    expect(offlineCoverage(route, cache, now).ready).toBe(false);
    expect((await packs.list("user_A"))[0].route).toEqual(route);
  });
  it("projects route/GPS consistently and only enumerates a bounded visible grid", () => {
    const center = mercator(route[0], 14);
    const tiles = visibleOfflineTiles(center, 14, 400, 600);
    expect(tiles.length).toBeGreaterThan(0);
    expect(tiles.length).toBeLessThan(20);
    expect(visibleOfflineTiles(center, 14, 100000, 100000).length).toBeLessThanOrEqual(100);
    expect(mercator({ latitude: 0, longitude: 0 }, 1)).toEqual({ x: 256, y: 256 });
  });
});
