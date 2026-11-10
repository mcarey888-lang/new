import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { hillSessionPrescription, hillSessionSelection } from "./hillSessionPrescription";
import { resolveSessionHill } from "./hillDetailNavigation";
import type { NearbyHill, PlanSession, TrainingWeek } from "../context/AppContext";

const slate = { name: "Top o'Slate", elevation: 125, repeats: 2, totalElevation: 250,
  lat: 53.7, lng: -2.2, routeIdentityKey: "route:v1:osm_extract:slate" } as NearbyHill;
const pendle = { ...slate, name: "Pendle Hill", elevation: 290, repeats: 3, totalElevation: 870,
  routeIdentityKey: "route:v1:osm_extract:pendle" };
const session = { id: "stable-session", type: "hill", label: "Top o'Slate Reps",
  hillName: slate.name, targetElevation: 145, description: "Old hill notes", duration: "60–90 min" } as PlanSession;
describe("consistent training hill prescriptions", () => {
  it("distinguishes a 145 m objective from two full 125 m climbs", () => {
    expect(hillSessionPrescription(145, 125)).toEqual({
      targetGain: 145, gainPerClimb: 125, reps: 2, plannedGain: 250,
    });
  });
  it("switches to Pendle with one full 290 m climb while retaining the objective", () => {
    const result = hillSessionSelection(session, pendle);
    expect(result.hill.repeats).toBe(1);
    expect(result.hill.totalElevation).toBe(290);
    expect(result.updates.targetElevation).toBe(145);
    expect(result.updates.hillName).toBe("Pendle Hill");
    expect(result.updates.label).toBe("Pendle Hill Reps");
    expect(result.updates.description).toContain("1 rep");
    expect(result.updates.description).toContain("290m planned gain");
    expect(result.updates.description).not.toContain("Top o'Slate");
    expect(session.hillName).toBe(slate.name);
    expect(pendle.repeats).toBe(3);
  });
  it("rounds up rather than undershooting and never adopts provider default reps", () => {
    expect(hillSessionPrescription(456, 290)).toMatchObject({ reps: 2, plannedGain: 580, targetGain: 456 });
    expect(hillSessionSelection({ ...session, targetElevation: 456 }, pendle).hill.repeats).toBe(2);
  });
  it("switches back without inflating the objective to the previous full-climb total", () => {
    const changed = { ...session, ...hillSessionSelection(session, pendle).updates };
    const back = hillSessionSelection(changed, slate);
    expect(back.updates.targetElevation).toBe(145);
    expect(back.hill.totalElevation).toBe(250);
    expect(back.hill.repeats).toBe(2);
  });
  it("resolves the explicitly selected hill instead of the first hill in the week", () => {
    expect(resolveSessionHill(session, { hills: [slate] } as TrainingWeek, pendle)?.name).toBe("Pendle Hill");
  });
  it("handles exact multiples, missing targets and unavailable gain without NaN", () => {
    expect(hillSessionPrescription(250, 125).reps).toBe(2);
    expect(hillSessionPrescription(0, 290)).toMatchObject({ targetGain: 290, reps: 1 });
    expect(hillSessionPrescription(145, NaN)).toMatchObject({ plannedGain: 0, reps: 0 });
  });
  it("preserves big-day session kind and does not rewrite duration or completion", () => {
    const result = hillSessionSelection({ ...session, type: "bigDay" }, pendle);
    expect(result.updates.label).toBe("Pendle Hill Big Day");
    expect(result.updates).not.toHaveProperty("duration");
    expect(result.updates).not.toHaveProperty("completed");
  });
  it("both change-hill entry points use the same calculation and live hill identity", () => {
    for (const path of ["app/session-detail.tsx", "app/(tabs)/plan.tsx"]) {
      const source = readFileSync(path, "utf8");
      expect(source).toContain("hillSessionSelection(session, hill)");
      expect(source).toContain("hillSessionPrescription(");
      expect(source).not.toContain("Math.round(sessionTarget /");
    }
    const plan = readFileSync("app/(tabs)/plan.tsx", "utf8");
    expect(plan).toContain("resolveSessionHill(selectedSession");
    expect(plan).toContain("targetReps: String(selectedPrescription?.reps");
  });
});
