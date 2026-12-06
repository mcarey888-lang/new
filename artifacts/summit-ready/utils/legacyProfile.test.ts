import { describe, expect, it } from "vitest";
import { completedExpeditions, legacyProfile } from "./legacyProfile";
import type { LegacyOuting, GpsLegacyOuting } from "@workspace/mountain-legacy";

const now = new Date(2026, 8, 20, 12);
const peak = { id: "summit", name: "Real summit", elevationM: 1000, country: "UK", region: null,
  latitude: null, longitude: null, classificationCodes: [] };
const outing = (id: string, extra: Partial<LegacyOuting> = {}): LegacyOuting => ({
  id, revision: 1, peaks: [peak], date: { precision: "day", value: "2026-09-12" },
  gain: { source: "manual", metres: 100 }, distanceKm: null, route: "", notes: "", photos: [],
  createdAt: "2026-09-12T12:00:00Z", updatedAt: "2026-09-12T12:00:00Z",
  deleted: false, mergedInto: null, linkedGpsId: null, mergedOriginals: [], ...extra,
});
const gps = (extra: Partial<GpsLegacyOuting> = {}): GpsLegacyOuting => ({
  id: "gps", date: "2026-08-12", ascentM: 500, peaks: [peak], distanceKm: 4, validated: false, ...extra,
});

describe("honest real-profile lifetime and dated chart projection", () => {
  it("renders a known empty history as zero with no invented summit or comparison", () => {
    const p = legacyProfile([], [], now);
    expect(p.stats).toMatchObject({ combinedM: 0, outingCount: 0, uniqueSummits: 0, highest: null });
    expect(p.monthly).toHaveLength(12);
    expect(p.monthly.every(m => m.ascentM === 0)).toBe(true);
    expect(p.period).toBe("Oct 2025 – Sept 2026");
  });
  it("counts a multi-peak outing gain once, repeat visits separately, uniques once", () => {
    const p = legacyProfile([outing("a", { peaks: [peak, { ...peak, id: "higher", elevationM: 2000 }] }), outing("b")], [], now);
    expect(p.stats).toMatchObject({ combinedM: 200, outingCount: 2, uniqueSummits: 2, totalAscents: 3 });
    expect(p.stats.highest?.elevationM).toBe(2000);
    expect(p.monthly.at(-1)?.ascentM).toBe(200);
  });
  it("separates GPS/manual/estimates without adding any ledger or sample figures", () => {
    const p = legacyProfile([outing("manual"), outing("estimate", { gain: {
      source: "route_estimate", metres: 200, routeId: "reviewed", evidence: "Reviewed access-point ascent",
    } })], [gps()], now);
    expect(p.stats).toMatchObject({ trackedM: 500, manualM: 100, estimatedM: 200, combinedM: 800 });
    expect(p.monthly.reduce((n, m) => n + m.ascentM, 0)).toBe(800);
  });
  it("keeps unknown/year-only dates in lifetime, not made-up monthly buckets", () => {
    const p = legacyProfile([outing("unknown", { date: { precision: "unknown" } }),
      outing("year", { date: { precision: "year", value: "2026" } }),
      outing("month", { date: { precision: "month", value: "2026-09" } })], [], now);
    expect(p.stats.combinedM).toBe(300);
    expect(p.monthly.reduce((n, m) => n + m.ascentM, 0)).toBe(100);
  });
  it("does not put a recorded unknown date or unknown gain into the chart", () => {
    const p = legacyProfile([], [gps({ datePrecision: "unknown" }),
      gps({ id: "unknown-gain", gainSource: "unknown", ascentM: 999 })], now);
    expect(p.stats.combinedM).toBe(500);
    expect(p.monthly.every(m => m.ascentM === 0)).toBe(true);
  });
  it("keeps GPS linkage across month/window boundaries, canonical promotion and aliases", () => {
    const memory = outing("memory", { linkedGpsId: "recorded:old", gain: { source: "manual", metres: 999 } });
    const p = legacyProfile([memory], [gps({ id: "canonical", sourceId: "old", date: "2024-01-01" })], now);
    expect(p.stats.combinedM).toBe(500);
    expect(p.stats.outingCount).toBe(1);
    expect(p.monthly.every(m => m.ascentM === 0)).toBe(true);
  });
  it("uses canonical duplicate reconciliation before month partitioning", () => {
    const p = legacyProfile([], [gps({ id: "backup", sourceId: "raw" }), gps({ id: "canonical", sourceId: "raw", validated: true })], now);
    expect(p.stats.combinedM).toBe(500);
    expect(p.monthly.reduce((n, m) => n + m.ascentM, 0)).toBe(500);
  });
  it("excludes virtual, indoor, uncertain and removed history from real summary and chart", () => {
    const p = legacyProfile([outing("deleted", { deleted: true }), outing("merged", { mergedInto: "other" })],
      [gps({ context: "virtual" }), gps({ id: "indoor", context: "indoor" }), gps({ id: "uncertain", context: "unclassified" })], now);
    expect(p.stats.combinedM).toBe(0);
    expect(p.stats.uniqueSummits).toBe(0);
    expect(p.monthly.every(m => m.ascentM === 0)).toBe(true);
  });
  it("recalculates an edit without a cumulative cache", () => {
    expect(legacyProfile([outing("edit")], [], now).stats.combinedM).toBe(100);
    expect(legacyProfile([outing("edit", { gain: { source: "manual", metres: 42 } })], [], now).monthly.at(-1)?.ascentM).toBe(42);
  });
  it("keeps exact twelve-month/calendar boundaries across a year without dropping lifetime history", () => {
    const dates = ["2025-09-30", "2025-10-01", "2025-12-31", "2026-01-01", "2026-09-30", "2026-10-01"];
    const p = legacyProfile(dates.map((value, i) => outing(`boundary-${i}`, {
      date: { precision: "day", value }, gain: { source: "manual", metres: 10 },
    })), [], now);
    expect(p.stats.combinedM).toBe(60);
    expect(p.monthly.reduce((n, m) => n + m.ascentM, 0)).toBe(40);
    expect(p.monthly[0].ascentM).toBe(10);
    expect(p.monthly[2].ascentM).toBe(10);
    expect(p.monthly[3].ascentM).toBe(10);
    expect(p.monthly[11].ascentM).toBe(10);
  });
  it("preserves source calendar days and leap-day/month-only precision without inventing dates", () => {
    const p = legacyProfile([outing("leap", { date: { precision: "day", value: "2024-02-29" } }),
      outing("month", { date: { precision: "month", value: "2024-02" } }),
      outing("year", { date: { precision: "year", value: "2024" } })], [],
      new Date(2024, 2, 1));
    expect(p.stats.combinedM).toBe(300);
    expect(p.monthly[10].ascentM).toBe(200);
    expect(p.monthly[11].ascentM).toBe(0);
  });
});
describe("separate completed app expedition metric", () => {
  it("counts only complete library identities, not active/saved/repeated rows", () => {
    expect(completedExpeditions(JSON.stringify([{ id: "one", expeditionStatus: "complete" },
      { id: "one", expeditionStatus: "complete" }, { id: "active", expeditionStatus: "active" },
      { id: "saved", expeditionStatus: "saved" }]))).toBe(1);
  });
  it("distinguishes no stored expeditions from an unreadable library", () => {
    expect(completedExpeditions(null)).toBe(0);
    expect(completedExpeditions("[]")).toBe(0);
    for (const invalid of ["broken", "{}", '[{"id":"x"}]', '[{"id":"x","expeditionStatus":"fictional"}]']) {
      expect(completedExpeditions(invalid)).toBeNull();
    }
  });
});
