import { describe, expect, it } from "vitest";
import {
  firstSummitBatchSummary,
  firstSummitHeadline,
  firstSummitMilestoneKey,
  firstSummitSyncNotice,
  hasPriorSummitHistory,
  readFirstSummitMilestone,
  recordFirstSummitMilestone,
} from "./firstSummitMilestone";

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    map,
    getItem: async (k: string) => map.get(k) ?? null,
    setItem: async (k: string, v: string) => { map.set(k, v); },
    removeItem: async (k: string) => { map.delete(k); },
  };
}

const helvellyn = { id: "sde:mountain:00000000-0000-4000-8000-000000000001", name: "Helvellyn" };
const scafell = { id: "sde:mountain:00000000-0000-4000-8000-000000000002", name: "Scafell Pike" };
const benNevis = { id: "sde:mountain:00000000-0000-4000-8000-000000000003", name: "Ben Nevis" };

describe("firstSummitMilestone helpers", () => {
  it("formats single-peak headline with exact peak name", () => {
    expect(firstSummitHeadline([helvellyn])).toBe("Helvellyn is in your summit log");
    expect(firstSummitBatchSummary([helvellyn])).toBeNull();
  });

  it("formats first-batch headline and summary honestly", () => {
    expect(firstSummitHeadline([helvellyn, scafell])).toBe("2 summits are in your summit log");
    expect(firstSummitBatchSummary([helvellyn, scafell])).toBe("Helvellyn and Scafell Pike");
    expect(firstSummitHeadline([helvellyn, scafell, benNevis])).toBe("3 summits are in your summit log");
    expect(firstSummitBatchSummary([helvellyn, scafell, benNevis])).toBe("Helvellyn, Scafell Pike and 1 more");
  });

  it("deduplicates repeated peak IDs in a batch", () => {
    expect(firstSummitHeadline([helvellyn, { ...helvellyn }])).toBe("Helvellyn is in your summit log");
    expect(firstSummitBatchSummary([helvellyn, { ...helvellyn }])).toBeNull();
  });

  it("distinguishes saved-on-device from verified cloud sync", () => {
    expect(firstSummitSyncNotice("synced")).toContain("Synced to your account");
    expect(firstSummitSyncNotice("local")).toContain("Saved on this device");
    expect(firstSummitSyncNotice("local")).not.toContain("Synced to your account");
    expect(firstSummitSyncNotice("error")).toContain("Saved on this device");
    expect(firstSummitSyncNotice("syncing")).toContain("Saved on this device");
    expect(firstSummitSyncNotice("conflict")).toContain("Saved on this device");
  });

  it("records once per owner and isolates accounts cleanly", async () => {
    const storage = memoryStorage();
    const firstA = await recordFirstSummitMilestone(storage, "owner-a", [helvellyn], ["o-1"], "2026-12-08T00:00:00Z");
    expect(firstA).toMatchObject({ peakNames: ["Helvellyn"], outingIds: ["o-1"] });

    // Second call for same owner never celebrates again
    const secondA = await recordFirstSummitMilestone(storage, "owner-a", [scafell], ["o-2"], "2026-12-08T00:01:00Z");
    expect(secondA).toBeNull();

    // Different owner has independent milestone state
    expect(await readFirstSummitMilestone(storage, "owner-b")).toBeNull();
    const firstB = await recordFirstSummitMilestone(storage, "owner-b", [scafell], ["o-3"], "2026-12-08T00:02:00Z");
    expect(firstB).toMatchObject({ peakNames: ["Scafell Pike"], outingIds: ["o-3"] });
    expect(storage.map.has(firstSummitMilestoneKey("owner-a"))).toBe(true);
    expect(storage.map.has(firstSummitMilestoneKey("owner-b"))).toBe(true);
  });

  it("detects prior summit history across manual outings and GPS peaks while ignoring deleted outings", () => {
    expect(hasPriorSummitHistory([], [])).toBe(false);
    expect(hasPriorSummitHistory([
      { id: "d1", revision: 2, peaks: [helvellyn as any], date: { precision: "unknown" }, gain: { source: "unknown" }, distanceKm: null, route: "", notes: "", photos: [], deleted: true, mergedInto: null, linkedGpsId: null, mergedOriginals: [], createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z" },
    ], [])).toBe(false);
    expect(hasPriorSummitHistory([
      { id: "m1", revision: 1, peaks: [helvellyn as any], date: { precision: "unknown" }, gain: { source: "unknown" }, distanceKm: null, route: "", notes: "", photos: [], deleted: false, mergedInto: null, linkedGpsId: null, mergedOriginals: [], createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z" },
    ], [])).toBe(true);
    expect(hasPriorSummitHistory([], [
      { id: "g1", date: "2026-01-01T00:00:00Z", peaks: [helvellyn as any], ascentM: 800, distanceKm: 10, validated: true },
    ])).toBe(true);
  });
});
