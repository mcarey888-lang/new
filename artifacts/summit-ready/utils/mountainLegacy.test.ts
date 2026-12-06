import { describe, expect, it } from "vitest";
import {
  calculateLegacyStats, eligibleLeaderboardActivity, leaderboardBounds, legacyAchievements,
  legacyDateSchema, legacyOutingSchema, mergeLegacyOutings, potentialLegacyDuplicates,
  type LegacyOuting, type LegacyPeak,
} from "@workspace/mountain-legacy";

const peak = (id = "one", elevationM = 1000): LegacyPeak => ({
  id, name: `Summit ${id}`, elevationM, country: "Scotland", region: "Highlands",
  latitude: 57, longitude: -5, classificationCodes: ["M"],
});
const outing = (overrides: Partial<LegacyOuting> = {}): LegacyOuting => ({
  id: "outing", revision: 1, peaks: [peak()], date: { precision: "day", value: "2025-03-02" },
  gain: { source: "manual", metres: 900 }, distanceKm: null, route: "", notes: "", photos: [],
  createdAt: "2026-01-01T00:00:00.000Z", updatedAt: "2026-01-01T00:00:00.000Z",
  deleted: false, mergedInto: null, linkedGpsId: null, mergedOriginals: [], ...overrides,
});

describe("Mountain Legacy outing semantics", () => {
  it("counts multi-peak gain once and repeated peak ascents separately", () => {
    const stats = calculateLegacyStats([outing({ peaks: [peak(), peak("two", 1200)] }), outing({ id: "repeat" })]);
    expect(stats).toMatchObject({ manualM: 1800, uniqueSummits: 2, totalAscents: 3, outingCount: 2 });
    expect(stats.highest?.id).toBe("two");
  });
  it("does not substitute summit altitude for unknown gain", () => {
    const stats = calculateLegacyStats([outing({ peaks: [peak("everest", 8849)], gain: { source: "unknown" } })]);
    expect(stats).toMatchObject({ combinedM: 0, uniqueSummits: 1, unknownGainOutings: 1 });
  });
  it("separates recorded, manual and route-estimated gain", () => {
    const stats = calculateLegacyStats([
      outing(), outing({ id: "estimate", gain: { source: "route_estimate", metres: 700, routeId: "r", evidence: "Reviewed route" } }),
    ], [{ id: "gps", date: "2025-03-01", peaks: [], ascentM: 500, distanceKm: 5, validated: false }]);
    expect(stats).toMatchObject({ trackedM: 500, manualM: 900, estimatedM: 700, combinedM: 2100 });
  });
  it("recalculates on edit/delete without accumulating stale awards", () => {
    const initial = outing({ gain: { source: "manual", metres: 9000 } });
    expect(legacyAchievements(calculateLegacyStats([initial]), [initial]).some(b => b.id === "legacy_height_8849")).toBe(true);
    const removed = { ...initial, deleted: true };
    expect(calculateLegacyStats([removed]).combinedM).toBe(0);
    expect(legacyAchievements(calculateLegacyStats([removed]), [removed])).toEqual([]);
  });
  it("does not invent a country when it is missing", () => {
    expect(calculateLegacyStats([outing({ peaks: [{ ...peak(), country: null }] })]).countries).toEqual([]);
  });
  it("normalizes canonical prefixes for unique counts", () => {
    expect(calculateLegacyStats([outing(), outing({ id: "again", peaks: [peak("sde:mountain:ONE")] })]).uniqueSummits).toBe(1);
  });
  it("deduplicates repeated GPS source identity", () => {
    const gps = { id: "gps", date: "2025-03-01", peaks: [], ascentM: 500, distanceKm: 5, validated: true };
    expect(calculateLegacyStats([], [gps, gps]).trackedM).toBe(500);
  });
  it("keeps a backup link valid after canonical activity promotion without double gain", () => {
    const memory = outing({ linkedGpsId: "recorded:hike-a", gain: { source: "manual", metres: 500 } });
    const stats = calculateLegacyStats([memory], [{
      id: "canonical-a", sourceId: "hike-a", date: "2025-01-01", peaks: [], ascentM: 400, distanceKm: 5, validated: false,
    }]);
    expect(stats.combinedM).toBe(400);
    expect(stats.totalAscents).toBe(1);
    expect(stats.outingCount).toBe(1);
  });
  it("explicit GPS linkage retains summit memories but never doubles gain/ascents", () => {
    const stats = calculateLegacyStats([outing({ linkedGpsId: "gps" })],
      [{ id: "gps", date: "2025-03-02", peaks: [peak()], ascentM: 800, distanceKm: 10, validated: true }]);
    expect(stats).toMatchObject({ trackedM: 800, manualM: 0, totalAscents: 1, uniqueSummits: 1, outingCount: 1 });
  });
  it("preserves unlinked personal claims when the GPS record is absent", () => {
    expect(calculateLegacyStats([outing({ linkedGpsId: "not-present" })]).manualM).toBe(900);
  });
  it("rejects a peak twice in the same outing", () => {
    expect(legacyOutingSchema.safeParse(outing({ peaks: [peak(), peak("sde:mountain:ONE")] })).success).toBe(false);
  });
  it.each(["2025-02-29", "2024-02-30", "2025-04-31", "9999-01-01"])("rejects invalid/future day %s", value => {
    expect(legacyDateSchema.safeParse({ precision: "day", value }).success).toBe(false);
  });
  it.each([
    { precision: "day", value: "2024-02-29" },
    { precision: "month", value: "2025-03" },
    { precision: "year", value: "1990" },
    { precision: "unknown" },
  ])("supports exact/approximate/unknown dates %j", value => expect(legacyDateSchema.safeParse(value).success).toBe(true));
  it("only suggests duplicates; never silently removes repeat ascents", () => {
    const candidate = outing();
    expect(potentialLegacyDuplicates(candidate, [outing({ id: "other" })])).toHaveLength(1);
    expect(calculateLegacyStats([candidate, outing({ id: "other" })]).totalAscents).toBe(2);
    expect(potentialLegacyDuplicates(outing({ date: { precision: "unknown" } }), [outing({ id: "other" })])).toEqual([]);
  });
  it("finds manual versus GPS duplicates by overlapping known date", () => {
    expect(potentialLegacyDuplicates(outing(), [], [
      { id: "gps", date: "2025-03-02T12:00:00Z", peaks: [peak()], ascentM: 800, distanceKm: 8, validated: false },
    ])[0]?.source).toBe("gps");
  });
  it("merges explicitly with originals/photos/notes retained and no summed gain", () => {
    const first = outing({ notes: "First memory", photos: ["file://one"] });
    const second = outing({ id: "other", notes: "Second memory", photos: ["file://two"], gain: { source: "manual", metres: 1200 } });
    const merged = mergeLegacyOutings(first, second, "2026-02-01T00:00:00Z");
    expect(merged.survivor.mergedOriginals).toHaveLength(2);
    expect(merged.survivor.notes).toContain("Second memory");
    expect(merged.survivor.photos).toHaveLength(2);
    expect(calculateLegacyStats([merged.survivor, merged.tombstone]).combinedM).toBe(900);
    expect(first.notes).toBe("First memory");
  });
  it("labels height-equivalent badges as not real summit ascents", () => {
    const o = outing({ gain: { source: "manual", metres: 9000 } });
    const badge = legacyAchievements(calculateLegacyStats([o]), [o]).find(b => b.id === "legacy_height_8849");
    expect(badge?.description).toContain("not an actual ascent");
  });
  it("awards consistency from actual dated GPS months, never unknown claim dates", () => {
    const gps = ["2025-01-01", "2025-02-01", "2025-03-01"].map((date, i) => ({
      id: `g${i}`, date, peaks: [], ascentM: 100, distanceKm: 5, validated: false,
    }));
    const stats = calculateLegacyStats([], gps);
    expect(legacyAchievements(stats, []).some(b => b.id === "legacy_active_months_3")).toBe(true);
  });
});

describe("GPS leaderboard evidence policy", () => {
  const valid = {
    validated: true, realGps: true, duplicate: false, occurredAt: "2025-05-01T10:00:00Z",
    ascentM: 1000, distanceKm: 10, durationSeconds: 14400,
  };
  it("accepts bounded qualified real GPS", () => expect(eligibleLeaderboardActivity(valid)).toBe(true));
  it.each([
    { validated: false }, { realGps: false }, { duplicate: true }, { ascentM: null },
    { distanceKm: null }, { durationSeconds: null }, { durationSeconds: 0 },
    { occurredAt: "invalid" }, { occurredAt: "2999-01-01" },
    { distanceKm: 100 }, { ascentM: 10000 },
  ])("rejects missing/untrusted/anomalous activity %j", patch => {
    expect(eligibleLeaderboardActivity({ ...valid, ...patch })).toBe(false);
  });
  it("defines Monday week and half-open UTC day bounds", () => {
    expect(leaderboardBounds("week", new Date("2026-12-06T23:59:59Z"))).toEqual({
      start: "2026-11-30T00:00:00.000Z", end: "2026-12-07T00:00:00.000Z", timeZone: "UTC",
    });
    expect(leaderboardBounds("month", new Date("2026-12-06T10:00:00Z")).start).toBe("2026-12-01T00:00:00.000Z");
  });
});
