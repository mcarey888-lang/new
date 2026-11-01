import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import {
  expeditionTrackNavigation, hasSavedExpeditionStages, launchParamsFor,
  nextExpeditionStage, requestedExpeditionContext,
} from "./trackContext";
import { routeCompletionKey } from "./stateReliability";
import type { NearbyHill } from "../context/AppContext";

const snowdon: NearbyHill = {
  name: "Snowdon – Yr Wyddfa", routeIdentityKey: "route:snowdon",
  elevation: 800, totalElevation: 800, distance: 7, repeats: 1,
  surface: "rock", grade: "Hard", emoji: "⛰️",
};
const carnedd = { ...snowdon, name: "Carnedd Llewelyn", routeIdentityKey: "route:carnedd" };
const expedition = {
  id: "synthetic-expedition", virtualHills: [snowdon, carnedd],
  completedRoutes: [], virtualHikeProgress: { elevation: 0 }, simulationScore: 0,
};
const source = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

describe("expedition stage handoff", () => {
  it("opens current shared Track setup with the stable stage and expedition identity", () => {
    expect(expeditionTrackNavigation(snowdon, expedition.id)).toEqual({
      pathname: "/(expedition)/track",
      params: { stageKey: routeCompletionKey(snowdon), stageName: snowdon.name, expeditionId: expedition.id },
    });
  });
  it("preserves stages, completion and progress across setup and returning without recording", () => {
    const before = structuredClone(expedition);
    const context = requestedExpeditionContext(expedition, expeditionTrackNavigation(snowdon, expedition.id).params)!;
    expect(context.kind).toBe("expedition");
    expect(context.kind === "expedition" && context.stage).toBe(snowdon);
    const launch = launchParamsFor(context, "expedition", expedition.id);
    expect(launch.trackingMode).toBe("expedition-route");
    expect(launch.expeditionId).toBe(expedition.id);
    expect(JSON.parse(launch.stageSnapshot!)).toMatchObject(snowdon);
    expect(expedition).toEqual(before);
  });
  it("uses identity, not a misleading or duplicate display name", () => {
    expect(requestedExpeditionContext(expedition, {
      stageKey: routeCompletionKey(carnedd), stageName: snowdon.name,
    })).toMatchObject({ stage: carnedd });
    expect(requestedExpeditionContext({ ...expedition, virtualHills: [snowdon, { ...snowdon }] },
      { stageName: snowdon.name })).toBeNull();
    expect(requestedExpeditionContext(expedition, { stageKey: "missing" })).toBeNull();
    expect(requestedExpeditionContext(expedition, { expeditionId: "other", stageName: snowdon.name })).toBeNull();
  });
  it("finds the next unfinished stage using persisted completion identities", () => {
    expect(nextExpeditionStage(expedition.virtualHills, [routeCompletionKey(snowdon)])).toBe(carnedd);
    expect(nextExpeditionStage(expedition.virtualHills, [routeCompletionKey(snowdon), routeCompletionKey(carnedd)])).toBeNull();
  });
  it("does not regenerate saved stages because a score is zero or a profile is absent", () => {
    expect(hasSavedExpeditionStages(expedition)).toBe(true);
    expect(hasSavedExpeditionStages({ virtualHills: [snowdon] })).toBe(true);
    expect(hasSavedExpeditionStages({ virtualHills: [] })).toBe(false);
    expect(hasSavedExpeditionStages(null)).toBe(false);
    const basecamp = source("app/(expedition)/base-camp.tsx");
    expect(basecamp).toContain("const hasCachedData = hasSavedExpeditionStages(summitGoal)");
    expect(basecamp).toContain("if (!force && !mountainOverride && hasCachedData) return");
  });
  it("wires all stage entry points to the shared Track setup", () => {
    for (const path of ["app/hill-detail.tsx", "app/(expedition)/base-camp.tsx", "app/(expedition)/progress.tsx"]) {
      expect(source(path)).toContain("router.push(expeditionTrackNavigation(");
    }
    const shared = source("components/SharedTrackScreen.tsx");
    expect(shared).toContain("requestedExpeditionContext(activeExpedition, params)");
    expect(shared).toContain("useFocusEffect(useCallback(");
    expect(shared).toContain('autoStart: "1"');
  });
});
