import { describe, expect, it } from "vitest";
import { legacyOutingSchema } from "@workspace/mountain-legacy";
import { ascentTimeline, badgesEarnedBy, buildLegacyDate, collectionCounts, formatLegacyDate, peakFromCatalogue } from "./legacyModel";

const peak = { id: "sde:mountain:helvellyn", name: "Helvellyn", elevationM: 950, country: "England", region: "Lake District", latitude: 54.5, longitude: -3.0, classificationCodes: ["wainwrights"] };
const outing = (id: string, date: object) => legacyOutingSchema.parse({ id, revision: 1, peaks: [peak], date, gain: { source: "unknown" }, distanceKm: null, createdAt: "2024-01-01T00:00:00.000Z", updatedAt: "2024-01-01T00:00:00.000Z" });

describe("mountain legacy model", () => {
  it("rejects catalogue records without identity", () => {
    expect(peakFromCatalogue({ name: "No id" })).toBeNull();
    expect(peakFromCatalogue(peak)?.id).toBe(peak.id);
  });
  it("formats partial dates honestly", () => {
    expect(formatLegacyDate({ precision: "unknown" })).toBe("Date unknown");
    expect(formatLegacyDate(buildLegacyDate("month", "1998", "7", ""))).toBe("Jul 1998");
  });
  it("counts collections without a fabricated denominator", () => {
    expect(collectionCounts([peak]).wainwrights).toBe(1);
    expect(collectionCounts([peak]).munros).toBe(0);
    expect(collectionCounts([{ ...peak, classificationCodes: ["W"] }]).wainwrights).toBe(1);
    expect(collectionCounts([{ ...peak, classificationCodes: ["M"] }]).munros).toBe(1);
  });
  it("awards the first summit badge once", () => {
    const first = outing("a", { precision: "unknown" });
    expect(badgesEarnedBy([], [first], []).map(b => b.id)).toContain("legacy_unique_1");
    expect(badgesEarnedBy([first], [outing("b", { precision: "year", value: "2001" })], []).map(b => b.id)).not.toContain("legacy_unique_1");
  });
  it("folds a linked memory into its GPS hike", () => {
    const linked = { ...outing("m", { precision: "day", value: "2023-05-01" }), linkedGpsId: "g1" };
    const t = ascentTimeline([linked], [{ id: "g1", date: "2023-05-01T09:00:00Z", peaks: [peak], ascentM: 900, distanceKm: 12, validated: true }]);
    expect(t).toHaveLength(1);
    expect(t[0].source).toBe("gps");
  });
});

import { collectionProgress, legacyLeaderboardKey, readCollectionTotal } from "./legacyModel";
import { legacyPhotoDir, legacyPhotoOwnerSegment } from "./legacyPhotoStorage";
import { legacyMapHtml, mappablePeaks } from "./legacyMapHtml";

describe("mountain legacy lifecycle and honesty", () => {
  it("shows completion only with a canonical total", () => {
    expect(collectionProgress(107, 214)).toEqual({ total: 214, percent: 50 });
    expect(collectionProgress(3, null)).toBeNull();
    expect(readCollectionTotal({ collectionTotal: 282 })).toBe(282);
    expect(readCollectionTotal({ collectionTotal: null })).toBeNull();
    expect(readCollectionTotal({})).toBeNull();
  });
  it("keys personal leaderboard data by owner", () => {
    const p = { period: "month" as const, metric: "elevation" as const, scope: "friends" as const };
    expect(legacyLeaderboardKey("user_a", p)).not.toEqual(legacyLeaderboardKey("user_b", p));
  });
  it("scopes photos to one sanitised owner folder and refuses an empty owner", () => {
    expect(legacyPhotoDir("file:///docs/", "user_A1")).toBe("file:///docs/mountain-legacy/user_A1/");
    expect(legacyPhotoOwnerSegment("../x/..")).toBe("x");
    expect(() => legacyPhotoDir("file:///docs/", "../")).toThrow();
  });
  it("escapes summit names inside the map page and pins only located peaks", () => {
    const pins = mappablePeaks([{ ...peak, name: "</script><b>", ascents: 2 }, { ...peak, id: "x", latitude: null, ascents: 1 }]);
    expect(pins).toHaveLength(1);
    expect(legacyMapHtml(pins, "#4CAF74")).not.toContain("</script><b>");
    expect(legacyMapHtml(pins, "#4CAF74")).not.toContain("geolocation");
  });
  it("labels summits on an empty GPS backup as self-reported", () => {
    const memory = { ...outing("m2", { precision: "day", value: "2023-06-01" }), linkedGpsId: "recorded:h1" };
    const t = ascentTimeline([memory], [{ id: "recorded:h1", date: "2023-06-01T08:00:00Z", peaks: [], ascentM: null, distanceKm: null, validated: false }]);
    expect(t[0].peaks[0].name).toBe("Helvellyn");
    expect(t[0].selfReportedPeaks).toBe(true);
  });
});
