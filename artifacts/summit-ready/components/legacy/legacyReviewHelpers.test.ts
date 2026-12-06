import { describe, expect, it } from "vitest";
import type { LegacyOuting } from "@workspace/mountain-legacy";
import { conflictChanges, isFormDirty, type FormSnapshot } from "./legacyReviewHelpers";

const snap = (o: Partial<FormSnapshot> = {}): FormSnapshot => ({
  peakIds: [], precision: "unknown", year: "", month: "", day: "", gainKnown: "unknown", gain: "",
  pickedRouteId: null, distance: "", route: "", notes: "", photos: [], ...o,
});
const outing = (o: Partial<LegacyOuting> = {}): LegacyOuting => ({
  id: "a", revision: 1, peaks: [{ id: "p1", name: "Helvellyn", elevationM: 950, region: null, country: null }],
  date: { precision: "unknown" }, gain: { source: "unknown" }, distanceKm: null, route: "", notes: "", photos: [],
  createdAt: "2024-01-01T00:00:00Z", updatedAt: "2024-01-01T00:00:00Z", deleted: false, mergedInto: null, linkedGpsId: null, mergedOriginals: [],
  ...o,
} as unknown as LegacyOuting);

describe("long conflict notes", () => {
  it("shows the differing text rather than identical truncated prefixes", () => {
    const common = "A shared opening sentence. ".repeat(8);
    const rows = conflictChanges(outing({ notes: common + "Left fork" }), outing({ notes: common + "Right fork" }));
    const notes = rows.find(row => row.field === "Notes")!;
    expect(notes.mine).toContain("Left fork");
    expect(notes.server).toContain("Right fork");
    expect(notes.mine).not.toBe(notes.server);
  });
});
describe("form dirty state", () => {
  it("new form with preselected peaks is dirty", () => expect(isFormDirty(snap({ peakIds: ["p1"] }), snap({ peakIds: ["p1"] }), true)).toBe(true));
  it("untouched edit is clean", () => expect(isFormDirty(snap({ peakIds: ["p1"] }), snap({ peakIds: ["p1"] }), false)).toBe(false));
  it("edited notes are dirty", () => expect(isFormDirty(snap({ notes: "x" }), snap(), false)).toBe(true));
});

describe("conflictChanges", () => {
  it("lists actual changed fields with note text", () => {
    const rows = conflictChanges(outing({ route: "Striding Edge", notes: "Windy" }), outing({ route: "Swirral Edge", notes: "Calm" }));
    expect(rows.map(r => r.field)).toEqual(["Route", "Notes"]);
    expect(rows[1]).toMatchObject({ mine: "Windy", server: "Calm" });
  });
  it("reports deletion plainly", () => {
    expect(conflictChanges(outing(), outing({ deleted: true }))[0]).toMatchObject({ field: "Status", server: "Deleted" });
    expect(conflictChanges(outing(), null)[0].server).toBe("No longer on the server");
  });
});
