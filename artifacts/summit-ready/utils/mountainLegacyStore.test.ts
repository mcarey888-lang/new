import { beforeEach, describe, expect, it, vi } from "vitest";
const { data } = vi.hoisted(() => ({ data: new Map<string, string>() }));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: vi.fn(async (key: string) => data.get(key) ?? null),
    setItem: vi.fn(async (key: string, value: string) => { data.set(key, value); }) },
}));
import { readLegacyStore, readLegacyDeviceGps, writeLegacyStore, stageLegacyBatch, reconcileLegacyStore, serializeLegacy, legacyStorageKey } from "./mountainLegacyStore";
import type { LegacyOuting } from "@workspace/mountain-legacy";
const outing: LegacyOuting = {
  id: "o", revision: 1, peaks: [{ id: "p", name: "Peak", elevationM: 1000, country: null, region: null,
    latitude: null, longitude: null, classificationCodes: [] }],
  date: { precision: "unknown" }, gain: { source: "unknown" }, distanceKm: null,
  notes: "", route: "", photos: [], createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z",
  deleted: false, mergedInto: null, linkedGpsId: null, mergedOriginals: [],
};
beforeEach(() => data.clear());
describe("private offline legacy storage", () => {
  it("isolates all records and retries by authenticated owner", async () => {
    await writeLegacyStore("alice", stageLegacyBatch(await readLegacyStore("alice"), [outing]));
    expect((await readLegacyStore("bob")).outings).toEqual([]);
    expect((await readLegacyStore("alice")).pending).toEqual(["o"]);
  });
  it("does not import unowned global summit ticks", async () => {
    data.set("summitready_summit_ticks", JSON.stringify([{ summitId: "unowned" }]));
    expect((await readLegacyStore("alice")).outings).toEqual([]);
  });
  it("reads GPS only from this owner's existing namespace, never a stale account context", async () => {
    data.set("summitready_explore_hikes_alice", JSON.stringify([{
      id: "h", date: "2025-01-01", elevationGain: 300, distance: 5, trackPoints: [{}, {}],
    }]));
    expect(await readLegacyDeviceGps("bob")).toEqual([]);
    expect(await readLegacyDeviceGps("alice")).toMatchObject([{ id: "h", ascentM: 300, validated: false }]);
  });
  it("persists a bulk operation and survives relaunch", async () => {
    const next = stageLegacyBatch(await readLegacyStore("a"), [outing, { ...outing, id: "o2" }]);
    await writeLegacyStore("a", next);
    expect((await readLegacyStore("a")).outings).toHaveLength(2);
  });
  it("collapses offline edits without skipping unacknowledged revision", async () => {
    const once = stageLegacyBatch(await readLegacyStore("a"), [outing]);
    const twice = stageLegacyBatch(once, [{ ...outing, notes: "Changed offline", revision: 2 }]);
    expect(twice.outings[0].revision).toBe(1);
    expect(twice.outings[0].notes).toBe("Changed offline");
    expect(twice.pending).toEqual(["o"]);
  });
  it("advances only from acknowledged revision after a successful handoff", async () => {
    const initial = stageLegacyBatch(await readLegacyStore("a"), [outing]);
    initial.acknowledged.o = 1; initial.pending = [];
    expect(stageLegacyBatch(initial, [{ ...outing, notes: "edit" }]).outings[0].revision).toBe(2);
  });
  it("keeps pending edits when remote history loads", async () => {
    const initial = stageLegacyBatch(await readLegacyStore("a"), [{ ...outing, notes: "pending" }]);
    expect(reconcileLegacyStore(initial, [{ ...outing, notes: "remote" }], [], "partial").outings[0].notes).toBe("pending");
  });
  it("applies remote tombstones rather than resurrecting deleted claims", async () => {
    const initial = await readLegacyStore("a");
    const remote = { ...outing, revision: 2, deleted: true };
    const merged = reconcileLegacyStore(initial, [remote], [], "partial");
    expect(merged.outings[0].deleted).toBe(true);
    expect(() => stageLegacyBatch(merged, [outing])).toThrow("Deleted outings");
  });
  it("does not silently wipe corrupt storage", async () => {
    data.set(legacyStorageKey("a"), "{broken");
    await expect(readLegacyStore("a")).rejects.toThrow();
    expect(data.get(legacyStorageKey("a"))).toBe("{broken");
  });
  it("serializes concurrent mutations without losing outings", async () => {
    await Promise.all([outing, { ...outing, id: "o2" }].map(o => serializeLegacy("a", async () => {
      const current = await readLegacyStore("a");
      await writeLegacyStore("a", stageLegacyBatch(current, [o]));
    })));
    expect((await readLegacyStore("a")).outings).toHaveLength(2);
  });
});

import { applyLegacyConflictRefresh, resolveLegacyConflict, allocateLegacyPhotos, syncPayloadFor, RESOLUTION_ARCHIVE_LIMIT } from "./mountainLegacyStore";
describe("conflict resolution, photos and manual history", () => {
  const seeded = async () => {
    const s = await readLegacyStore("alice");
    return { ...s, outings: [{ ...outing, notes: "mine" }], acknowledged: { o: 1 }, pending: ["o"] };
  };
  it("keep server adopts the server copy and archives both", async () => {
    const s = applyLegacyConflictRefresh(await seeded(), [{ ...outing, revision: 3, notes: "theirs" }], [], "c", "2026-02-01T00:00:00Z");
    expect(s.conflicts).toHaveLength(1);
    const r = resolveLegacyConflict(s, "o", "server", "2026-02-02T00:00:00Z", () => "n");
    expect(r.outings[0].notes).toBe("theirs");
    expect(r.pending).toEqual([]);
    expect(r.resolutions[0].local.notes).toBe("mine");
  });
  it("keep local rebases on the server revision and stays pending", async () => {
    const s = applyLegacyConflictRefresh(await seeded(), [{ ...outing, revision: 3, notes: "theirs" }], [], "c", "t");
    const r = resolveLegacyConflict(s, "o", "local", "2026-02-02T00:00:00Z", () => "n");
    expect(r.outings[0]).toMatchObject({ notes: "mine", revision: 4 });
    expect(r.acknowledged.o).toBe(3);
    expect(r.pending).toEqual(["o"]);
  });
  it("server vanishing is a deletion race: no same-id resurrection", async () => {
    const s = applyLegacyConflictRefresh(await seeded(), [], [], "c", "t");
    expect(s.conflicts[0].server).toBeNull();
    expect(() => resolveLegacyConflict(s, "o", "local", "t", () => "n")).toThrow();
    const r = resolveLegacyConflict(s, "o", "server", "2026-02-02T00:00:00Z", () => "n");
    expect(r.outings[0].deleted).toBe(true);
  });
  it("bounds the resolution archive", async () => {
    let s = await seeded();
    for (let i = 0; i < RESOLUTION_ARCHIVE_LIMIT + 5; i++) {
      s = applyLegacyConflictRefresh({ ...s, pending: ["o"] }, [{ ...outing, revision: i + 5 }], [], "c", "t");
      s = resolveLegacyConflict(s, "o", "server", "2026-02-02T00:00:00Z", () => "n");
    }
    expect(s.resolutions).toHaveLength(RESOLUTION_ARCHIVE_LIMIT);
  });
  it("allocates stable photo ids once and withholds outings until photos are ready", async () => {
    const s0 = { ...(await seeded()), outings: [{ ...outing, photos: ["file:///a.jpg"] }] };
    let n = 0;
    const s1 = allocateLegacyPhotos(s0, () => `id${n++}`);
    const s2 = allocateLegacyPhotos(s1, () => `id${n++}`);
    expect(s2.photos["file:///a.jpg"].photoId).toBe("id0");
    expect(syncPayloadFor(s2, s2.outings[0])).toBeNull();
    const ready = { ...s2, photos: { "file:///a.jpg": { ...s2.photos["file:///a.jpg"], state: "ready" as const, reference: "legacy-photo:00000000-0000-4000-8000-000000000000" } } };
    expect(syncPayloadFor(ready, ready.outings[0])!.photos).toEqual(["legacy-photo:00000000-0000-4000-8000-000000000000"]);
    expect(ready.outings[0].photos).toEqual(["file:///a.jpg"]);
  });
  it("reads explicit manual entries as manual with stable aliases, never GPS", async () => {
    data.set("summitready_explore_hikes_alice", JSON.stringify([
      { id: "m1", manualEntryId: "me-1", date: "2024-05-01", elevationGain: 400 },
      { id: "x", date: "2024-05-01", elevationGain: 400 },
    ]));
    const rows = await readLegacyDeviceGps("alice");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ id: "manual:me-1", gainSource: "manual", context: "unclassified" });
    expect(rows[0].aliases).toContain("m1");
    expect(await readLegacyDeviceGps("bob")).toEqual([]);
  });
});

import { ownedPhotoCheck as __owned, syncPayloadFor as __payload, LegacyPhotoWalkError as __WalkErr, PHOTO_WALK_MAX_DEPTH as __D } from "./mountainLegacyStore";
it("rejects mixed and double encoded traversal out of an owned native photo directory",()=>{
  const owned=__owned({web:false,roots:["file:///private/owner-b/"]});
  for(const path of ["%2e./owner-a/photo.jpg",".%2E/owner-a/photo.jpg","%252e%252e/owner-a/photo.jpg","..%2fowner-a/photo.jpg"])
    expect(owned(`file:///private/owner-b/${path}`)).toBe(false);
  expect(owned("file:///private/owner-b/legitimate.jpg")).toBe(true);
});
describe("owner-scoped photo paths", () => {
  const owned = __owned({ web: false, roots: ["file:///docs/mountain-legacy/alice/", "file:///cache/mountain-legacy-photos/alice/"] });
  it("accepts only this owner's private folders", () => {
    expect(owned("file:///docs/mountain-legacy/alice/a.jpg")).toBe(true);
    expect(owned("file:///cache/mountain-legacy-photos/alice/x")).toBe(true);
    for (const bad of ["file:///docs/mountain-legacy/bob/a.jpg", "file:///docs/mountain-legacy/alice/../bob/a.jpg",
      "file:///docs/mountain-legacy/alicex/a.jpg", "https://x/a.jpg", "data:image/png;base64,AA", "legacy-photo:11111111-1111-1111-1111-111111111111"])
      expect(owned(bad)).toBe(false);
  });
  it("fails explicitly on archives nested beyond the bound", () => {
    let o: any = { id: "x", photos: [] };
    for (let i = 0; i < __D + 2; i++) o = { photos: [], mergedOriginals: [o] };
    const store: any = { photos: {} };
    expect(() => __payload(store, { id: "o", photos: [], mergedOriginals: [o] } as any)).toThrow(__WalkErr);
  });
});
