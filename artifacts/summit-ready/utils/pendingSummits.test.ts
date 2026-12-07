import { beforeEach, describe, expect, it } from "vitest";
import {
  claimPendingSummits, clearPendingSummits, markPendingSummitsSaved, pendingSummitOutings,
  PENDING_SUMMITS_KEY, PENDING_SUMMITS_TTL, readPendingSummits, visiblePendingSummits, writePendingSelection,
} from "./pendingSummits";
import { calculateLegacyStats } from "@workspace/mountain-legacy";
const values = new Map<string, string>();
let id = 0;
const uuid = () => `fixture-${++id}`;
const storage = {
  getItem: async (key: string) => values.get(key) ?? null,
  setItem: async (key: string, value: string) => { values.set(key, value); },
  removeItem: async (key: string) => { values.delete(key); },
};
const peak = { id: "canonical-1", name: "Helvellyn", elevationM: 950, country: "England", region: "Lake District",
  latitude: 54.527, longitude: -3.017, classificationCodes: [] };
beforeEach(() => { values.clear(); id = 0; });
describe("private pre-auth selection, not history", () => {
  it("retains multiple canonical choices and stable outing IDs across back/retry/relaunch", async () => {
    const first = await writePendingSelection(storage, [peak], null, uuid);
    const second = await writePendingSelection(storage, [peak, { ...peak, id: "canonical-2", name: "Scafell Pike" }], null, uuid);
    expect(second.id).toBe(first.id);
    expect(second.entries[0].outingId).toBe(first.entries[0].outingId);
    expect(await readPendingSummits(storage)).toEqual(second);
    expect(second.saved).toBe(false);
    expect(second.owner).toBeNull();
  });
  it("requires an owner claim and explicit save; no altitude, date or GPS credit is invented", async () => {
    const guest = await writePendingSelection(storage, [peak], null, uuid);
    expect(() => pendingSummitOutings(guest, "owner-A")).toThrow();
    const claimed = (await claimPendingSummits(storage, "owner-A"))!;
    const outings = pendingSummitOutings(claimed, "owner-A");
    expect(outings[0]).toMatchObject({ date: { precision: "unknown" }, gain: { source: "unknown" }, distanceKm: null });
    expect(outings[0].linkedGpsId).toBeNull();
    const stats = calculateLegacyStats(outings, []);
    expect(stats.peaks).toHaveLength(1);
    expect(stats).toMatchObject({ combinedM: 0, trackedM: 0, manualM: 0, estimatedM: 0, uniqueSummits: 1, totalAscents: 1 });
    expect(pendingSummitOutings(claimed, "owner-A")).toEqual(outings);
  });
  it("never discloses/reassigns a bound selection after logout or account switch", async () => {
    await writePendingSelection(storage, [peak], null, uuid);
    const draft = (await claimPendingSummits(storage, "owner-A"))!;
    expect(visiblePendingSummits(draft, null)).toBeNull();
    expect(visiblePendingSummits(draft, "owner-B")).toBeNull();
    expect(await claimPendingSummits(storage, "owner-B")).toBeNull();
    await expect(writePendingSelection(storage, [peak], "owner-B", uuid)).rejects.toThrow("another account");
    expect(() => pendingSummitOutings(draft, "owner-B")).toThrow();
    expect(await claimPendingSummits(storage, "owner-A")).toEqual(draft);
  });
  it("confirmation follows the caller's successful write and acknowledgement; saved drafts cannot be replayed", async () => {
    await writePendingSelection(storage, [peak], null, uuid);
    const draft = (await claimPendingSummits(storage, "owner-A"))!;
    expect(draft.saved).toBe(false);
    const saved = await markPendingSummitsSaved(storage, draft.id, "owner-A");
    expect(saved.saved).toBe(true);
    expect(() => pendingSummitOutings(saved, "owner-A")).toThrow();
    await expect(writePendingSelection(storage, [peak], "owner-A", uuid)).rejects.toThrow("already saved");
  });
  it("wrong-account acknowledgement cannot consume a pending save", async () => {
    const draft = await writePendingSelection(storage, [peak], "owner-A", uuid);
    await expect(markPendingSummitsSaved(storage, draft.id, "owner-B")).rejects.toThrow();
    expect((await readPendingSummits(storage))!.saved).toBe(false);
  });
  it("expires at the boundary and rejects corrupt/unbounded/duplicate drafts", async () => {
    const draft = await writePendingSelection(storage, [peak], null, uuid);
    expect(await readPendingSummits(storage, draft.expiresAt)).toBeNull();
    expect(await readPendingSummits(storage, draft.expiresAt - 1)).not.toBeNull();
    for (const raw of ["{}", "invalid", JSON.stringify({ ...draft, expiresAt: Date.now() + PENDING_SUMMITS_TTL * 2 }),
      JSON.stringify({ ...draft, entries: [...draft.entries, ...draft.entries] })]) {
      values.set(PENDING_SUMMITS_KEY, raw);
      expect(await readPendingSummits(storage)).toBeNull();
    }
  });
  it("rejects duplicate selection and allows explicit discard without changing history", async () => {
    await expect(writePendingSelection(storage, [peak, peak], null, uuid)).rejects.toThrow("once");
    await writePendingSelection(storage, [peak], "owner-A", uuid);
    await clearPendingSummits(storage);
    expect(await readPendingSummits(storage)).toBeNull();
    expect((await writePendingSelection(storage, [peak], "owner-B", uuid)).owner).toBe("owner-B");
  });
  it("serializes competing account claims; only the first account may own the draft", async () => {
    await writePendingSelection(storage, [peak], null, uuid);
    const [a, b] = await Promise.all([claimPendingSummits(storage, "owner-A"), claimPendingSummits(storage, "owner-B")]);
    expect(a?.owner).toBe("owner-A"); expect(b).toBeNull();
  });
  it("does not pretend selection persisted after a device write failure", async () => {
    await expect(writePendingSelection({ ...storage, setItem: async () => { throw new Error("storage full"); } },
      [peak], null, uuid)).rejects.toThrow("storage full");
    expect(await readPendingSummits(storage)).toBeNull();
  });
});
