import { describe, expect, it } from "vitest";
import { checkLegacyRevision, legacyBatchSchema, LegacyConflict, rankLegacyGps, gpsLegacyProjection, type RankedGps } from "../services/mountainLegacy";
import { legacyOutingSchema } from "@workspace/mountain-legacy";
const outing = legacyOutingSchema.parse({
  id: "o", revision: 1, peaks: [{ id: "p", name: "Peak", elevationM: 900, country: null, region: null, latitude: null, longitude: null }],
  date: { precision: "unknown" }, gain: { source: "unknown" }, distanceKm: null,
  createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z",
});
describe("server legacy persistence policy", () => {
  it("allows first revision and identical network retries", () => {
    expect(checkLegacyRevision(null, outing)).toBe("write");
    expect(checkLegacyRevision(outing, { ...outing })).toBe("identical");
  });
  it("does not depend on JSON key order for retry identity", () => {
    expect(checkLegacyRevision(outing, Object.fromEntries(Object.entries(outing).reverse()) as typeof outing)).toBe("identical");
  });
  it("rejects stale payload, skipped revision, resurrection and creation-date rewrite", () => {
    expect(() => checkLegacyRevision(outing, { ...outing, notes: "different" })).toThrow(LegacyConflict);
    expect(() => checkLegacyRevision(null, { ...outing, revision: 2 })).toThrow(LegacyConflict);
    expect(() => checkLegacyRevision({ ...outing, deleted: true }, { ...outing, revision: 2 })).toThrow(LegacyConflict);
    expect(() => checkLegacyRevision(outing, { ...outing, revision: 2, createdAt: "2025-01-01T00:00:00Z" })).toThrow(LegacyConflict);
  });
  it("requires unique batch identities", () => {
    expect(legacyBatchSchema.safeParse({ outings: [outing, outing] }).success).toBe(false);
  });
  it("updates to next revision without creating new outing identity", () => {
    expect(checkLegacyRevision(outing, { ...outing, revision: 2, notes: "updated" })).toBe("write");
  });
  it("does not infer summit visits from canonical activity", () => {
    expect(gpsLegacyProjection({ id: "g", occurredAt: new Date(), recordedAscentM: 400, distanceKm: 8, evidenceState: "recorded_unverified" }))
      .toMatchObject({ peaks: [], validated: false, ascentM: 400 });
  });
});
describe("real GPS rankings", () => {
  const row: RankedGps = {
    id: "a", owner: "alice", name: "Walker", sourceType: "tracked_hill_session", sourceId: "g",
    occurredAt: "2026-01-01T12:00:00Z", ascentM: 800, distanceKm: 10, durationSeconds: 14400,
    evidenceState: "competition_eligible", qualification: "eligible", activityKind: "outdoor_hike",
    primaryContext: "free_hike", summitIds: [],
  };
  it("ties share competition rank and no private identifiers leave projection", () => {
    const result = rankLegacyGps([row, { ...row, owner: "bob", sourceId: "b" }], "alice", "elevation");
    expect(result.rows.map(r => r.rank)).toEqual([1, 1]);
    expect(result.myRank).toBe(1);
    expect(JSON.stringify(result)).not.toContain("alice");
    expect(result.rows[0]).not.toHaveProperty("occurredAt");
  });
  it("deduplicates source records and counts active days not event rows", () => {
    expect(rankLegacyGps([row, row, { ...row, id: "c", sourceId: "second" }], "alice", "days").rows[0].value).toBe(1);
    expect(rankLegacyGps([row, row], "alice", "elevation").rows[0].value).toBe(800);
  });
  it("excludes exact duplicate recordings even when different source IDs are supplied", () => {
    expect(rankLegacyGps([row, { ...row, id: "duplicate", sourceId: "different-id" }], "alice", "elevation").rows[0].value).toBe(800);
  });
  it.each([
    { qualification: "revoked" }, { evidenceState: "unverified_manual" }, { primaryContext: "mountain_simulation" },
    { activityKind: "indoor" }, { sourceType: "manual" }, { ascentM: 50000 },
  ])("does not rank manual, virtual, revoked or anomalous data %j", patch => {
    expect(rankLegacyGps([{ ...row, ...patch }], "alice", "elevation").rows).toEqual([]);
  });
  it("does not fabricate summit rank from a GPS route", () => {
    expect(rankLegacyGps([row], "alice", "summits").rows).toEqual([]);
  });
});
