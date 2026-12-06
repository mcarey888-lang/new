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
