import { describe, expect, it } from "vitest";
import { calculateLegacyStats, legacyOutingSchema } from "@workspace/mountain-legacy";
import {
  canonicalSummitId, canonicalVisitCounts, legacyMountainImageUri, legacyMountainTarget,
  newMountainVisit, peakFromMountainLookup,
} from "./legacyMountainIntegration";
import type { MountainLookupResponse } from "./mountainDetailPresentation";
const ID = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const NOW = "2026-12-06T20:00:00.000Z";
const canonical = (extra = {}): MountainLookupResponse => ({
  source: "canonical", mountainName: "Verified alias", country: "GB", region: "Scotland",
  canonicalIdentity: { id: ID, canonicalName: "Canonical summit", matchedBy: "alias" },
  trustedFacts: { verificationStatus: "verified", elevationM: 1345, coordinates: { latitude: 56.79, longitude: -5 } },
  ...extra,
});
const peak = () => peakFromMountainLookup(canonical())!;
describe("one canonical mountain, one private history", () => {
  it("normalizes raw and namespaced summit UUIDs, never route namespaces or names", () => {
    expect(canonicalSummitId(`sde:mountain:${ID.toUpperCase()}`)).toBe(ID);
    for (const value of [`sde:route:${ID}@v1`, `route:${ID}`, "Ben Nevis", "h001", "", undefined, { id: ID }])
      expect(canonicalSummitId(value)).toBeNull();
  });
  it("uses the canonical mountain behind a verified route/name alias", () => {
    expect(peak()).toMatchObject({ id: ID, name: "Canonical summit", elevationM: 1345 });
    expect(canonicalVisitCounts([{ ...peak(), ascents: 2 }]).get(canonicalSummitId(`sde:mountain:${ID}`)!)).toBe(2);
  });
  it.each(["cache", "ai", "catalogue"] as const)("rejects %s identity even when a UUID or matching title is supplied", source => {
    expect(peakFromMountainLookup(canonical({ source }))).toBeNull();
  });
  it("does not promote unverified fact values or coordinates", () => {
    const p = peakFromMountainLookup(canonical({ trustedFacts: { verificationStatus: "imported", elevationM: 9000 } }))!;
    expect(p).toMatchObject({ elevationM: null, latitude: null, longitude: null, classificationCodes: [] });
  });
  it("carries exact identity/location to the existing mountain page, never a route target", () => {
    expect(legacyMountainTarget({ ...peak(), id: `sde:mountain:${ID}` })).toEqual({
      pathname: "/mountain", params: { catalogueId: ID, name: "Canonical summit", region: "Scotland", country: "GB" },
    });
    expect(legacyMountainTarget({ ...peak(), id: "route:unsafe" })).toBeNull();
  });
  it("keeps mountain identity in artwork lookup and refuses unknown artwork identity", () => {
    expect(legacyMountainImageUri(peak())).toContain(`mountainId=${ID}`);
    expect(legacyMountainImageUri({ ...peak(), id: "unmapped-title" })).toBeUndefined();
  });
  it("saves unknown history, not altitude as ascent or a route-completion claim", () => {
    const visit = newMountainVisit(peak(), "visit-one", NOW);
    expect(legacyOutingSchema.safeParse(visit).success).toBe(true);
    expect(visit).toMatchObject({ date: { precision: "unknown" }, gain: { source: "unknown" }, route: "", linkedGpsId: null });
    const totals = calculateLegacyStats([visit]);
    expect(totals).toMatchObject({ uniqueSummits: 1, totalAscents: 1, combinedM: 0, unknownGainOutings: 1 });
  });
  it("makes retry payloads identical while intentional repeat visits retain separate ids", () => {
    expect(newMountainVisit(peak(), "stable", NOW)).toEqual(newMountainVisit(peak(), "stable", NOW));
    const totals = calculateLegacyStats([newMountainVisit(peak(), "first", NOW), newMountainVisit(peak(), "second", NOW)]);
    expect(totals).toMatchObject({ uniqueSummits: 1, totalAscents: 2, combinedM: 0 });
  });
  it("counts multi-peak ascent once and never creates route or virtual authority", () => {
    const one = newMountainVisit(peak(), "multi", NOW);
    const multi = { ...one, peaks: [peak(), { ...peak(), id: OTHER, name: "Another real summit" }],
      gain: { source: "manual" as const, metres: 600 } };
    const totals = calculateLegacyStats([multi]);
    expect(totals).toMatchObject({ uniqueSummits: 2, totalAscents: 2, outingCount: 1, combinedM: 600, trackedM: 0 });
    expect(canonicalVisitCounts(totals.peaks).size).toBe(2);
  });
  it("does not treat unresolved names or non-positive counts as collected", () => {
    expect(canonicalVisitCounts([{ ...peak(), ascents: 0 }, { ...peak(), id: "virtual:everest", ascents: 3 }]).size).toBe(0);
  });
});
