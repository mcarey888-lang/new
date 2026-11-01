import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import type { SavedExpedition } from "@/context/AppContext";
import { manualExpeditionStagePatch } from "./manualExpeditionStage";
import { routeCompletionKey } from "./stateReliability";
import { selectExpeditionPresentation } from "./expeditionProgress";

const source = readFileSync(new URL("../app/hill-detail.tsx", import.meta.url), "utf8");
const stage = {
  name: "Skiddaw", summitName: "Skiddaw", routeIdentityKey: "route:skiddaw",
  elevation: 650, totalElevation: 650, distance: 5, approachDistanceKm: 5,
  completionPolicy: "selected_stages", distanceBasis: "one_way_approach",
};
const expedition = (): SavedExpedition => ({
  id: "exp-test", challengeName: "Test", targetMountainName: "Mont Blanc",
  virtualHills: [stage], completedRoutes: [], expeditionStatus: "active",
  virtualHikeProgress: { elevationGained: 0, distanceCovered: 0, hikesLogged: 0 },
  location: "Lake District", maxRadius: 30, fitnessLevel: "Average", savedAt: "2026-11-01",
}) as SavedExpedition;

describe("direct manual stage completion", () => {
  it("credits saved planning figures once without creating an actual-activity record", () => {
    const before = expedition();
    const patch = manualExpeditionStagePatch(before, "route:skiddaw", "2026-11-01T12:00:00Z")!;
    expect(patch.virtualHikeProgress).toMatchObject({ elevationGained: 650, distanceCovered: 5, hikesLogged: 1 });
    expect(patch.completedRoutes).toEqual(["route:skiddaw"]);
    expect(patch.manualStageCompletions?.["route:skiddaw"]).toEqual({
      confirmedAt: "2026-11-01T12:00:00Z", approximateAscentM: 650,
      plannedDistanceKm: 5, distanceBasis: "one_way_approach",
    });
    expect(Object.keys(patch).sort()).toEqual(["completedRoutes", "manualStageCompletions", "virtualHikeProgress"]);
    expect(before.completedRoutes).toEqual([]);
    expect(manualExpeditionStagePatch({ ...before, ...patch }, "route:skiddaw", "later")).toBeNull();
    expect(selectExpeditionPresentation({ ...before, ...patch })
      .progress.isComplete).toBe(true);
  });

  it("does not turn unknown measurements into zero or double an approach distance", () => {
    const before = expedition();
    before.virtualHills[0] = { ...before.virtualHills[0]!, elevation: NaN, totalElevation: NaN, distance: NaN, approachDistanceKm: undefined };
    const patch = manualExpeditionStagePatch(before, "route:skiddaw", "now")!;
    expect(patch.manualStageCompletions?.["route:skiddaw"]).toMatchObject({
      approximateAscentM: null, plannedDistanceKm: null,
    });
    expect(patch.virtualHikeProgress?.elevationGained).toBe(before.virtualHikeProgress.elevationGained);
    expect(patch.virtualHikeProgress?.distanceCovered).toBe(before.virtualHikeProgress.distanceCovered);
  });

  it("rejects missing and ambiguous stages without mutating saved plans", () => {
    const before = expedition();
    expect(() => manualExpeditionStagePatch(before, "gone", "now")).toThrow("no longer available");
    before.virtualHills.push({ ...before.virtualHills[0]! });
    expect(() => manualExpeditionStagePatch(before, "route:skiddaw", "now")).toThrow("no longer available");
    expect(before.completedRoutes).toEqual([]);
  });

  it("preserves completed-stage history, previous credits and the remaining stage choices", () => {
    const before = expedition();
    before.virtualHills.push({ ...before.virtualHills[0]!, name: "Helvellyn", routeIdentityKey: "route:helvellyn" });
    before.completedRoutes = ["route:helvellyn"];
    before.virtualHikeProgress = { elevationGained: 850, distanceCovered: 6.5, hikesLogged: 1, creditedHikeIds: ["existing-gps-activity"] };
    const patch = manualExpeditionStagePatch(before, "route:skiddaw", "now")!;
    expect(patch.completedRoutes).toEqual(["route:helvellyn", "route:skiddaw"]);
    expect(patch.virtualHikeProgress?.creditedHikeIds).toContain("existing-gps-activity");
    expect(patch.virtualHikeProgress?.elevationGained).toBe(1500);
    expect(before.virtualHills).toHaveLength(2);
    expect(patch).not.toHaveProperty("virtualHills");
  });

  function harness() {
    const body = source.match(/async function confirmManualStage\(\) \{([\s\S]*?)\n  \}/)![1]!;
    const ctx = {
      manualBusy: { current: false }, userId: "isolated-user",
      stageExpedition: expedition(), manualStage: stage,
      access: {}, canUseExpedition: vi.fn(() => true),
      manualExpeditionStagePatch, routeCompletionKey,
      setManualSaving: vi.fn(), setManualError: vi.fn(), setManualOpen: vi.fn(),
      patchExpedition: vi.fn(async () => {}),
      router: { dismissTo: vi.fn() },
    };
    return { ctx, run: () => new Function("ctx", `with(ctx) { return (async()=>{${body}})(); }`)(ctx) };
  }

  it("waits for the saved patch before returning to Basecamp, never the old hill picker", async () => {
    const h = harness();
    let finish!: () => void;
    h.ctx.patchExpedition.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
    const pending = h.run();
    expect(h.ctx.router.dismissTo).not.toHaveBeenCalled();
    finish();
    await pending;
    expect(h.ctx.router.dismissTo).toHaveBeenCalledWith("/(expedition)/base-camp");
    expect(source).not.toContain('pathname: "/log-hill"');
    expect(source).not.toContain("Actual outing distance");
    const completion = readFileSync(new URL("../app/(expedition)/expedition-complete.tsx", import.meta.url), "utf8");
    expect(completion).toContain("APPROX. ASCENT");
    expect(completion).toContain("not measured outing totals");
  });

  it("stays on the confirmation after a failed save, and blocks duplicate taps and unavailable access", async () => {
    const failed = harness();
    failed.ctx.patchExpedition.mockRejectedValueOnce(new Error("storage unavailable"));
    await failed.run();
    expect(failed.ctx.router.dismissTo).not.toHaveBeenCalled();
    expect(failed.ctx.setManualError).toHaveBeenCalledWith("storage unavailable");
    expect(failed.ctx.manualBusy.current).toBe(false);
    const busy = harness();
    busy.ctx.manualBusy.current = true;
    await busy.run();
    expect(busy.ctx.patchExpedition).not.toHaveBeenCalled();
    const denied = harness();
    denied.ctx.canUseExpedition.mockReturnValue(false);
    await denied.run();
    expect(denied.ctx.patchExpedition).not.toHaveBeenCalled();
    expect(denied.ctx.router.dismissTo).not.toHaveBeenCalled();
  });

  it("persists the library and active-goal snapshots before publishing completion to React state", () => {
    const context = readFileSync(new URL("../context/AppContext.tsx", import.meta.url), "utf8");
    const body = context.slice(context.indexOf("const patchExpedition ="), context.indexOf("const deleteExpedition ="));
    expect(body).toContain("await AsyncStorage.multiSet(writes)");
    expect(body.indexOf("await AsyncStorage.multiSet(writes)")).toBeLessThan(body.indexOf("setExpeditions(updated)"));
    expect(body.indexOf("await AsyncStorage.multiSet(writes)")).toBeLessThan(body.indexOf("setExpeditionGoalState(updatedGoal)"));
  });
});
