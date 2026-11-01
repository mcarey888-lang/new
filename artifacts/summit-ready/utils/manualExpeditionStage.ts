import type { SavedExpedition } from "@/context/AppContext";
import { applyExpeditionStageContribution } from "./expeditionContribution";
import { isRouteCompleted, routeCompletionKey } from "./stateReliability";

const estimate = (value: number | undefined): number | null =>
  value != null && Number.isFinite(value) && value >= 0 ? value : null;

/** A self-reported stage confirmation is not a fabricated measured activity. */
export function manualExpeditionStagePatch(
  expedition: SavedExpedition,
  completionKey: string,
  confirmedAt: string,
): Partial<SavedExpedition> | null {
  const matches = expedition.virtualHills.filter(hill => routeCompletionKey(hill) === completionKey);
  if (matches.length !== 1) throw new Error("This stage is no longer available. Return to Basecamp and try again.");
  const stage = matches[0]!;
  if (expedition.expeditionStatus === "complete" || isRouteCompleted(expedition.completedRoutes, stage)) return null;
  const result = applyExpeditionStageContribution(expedition, {
    activityId: `manual-stage:${expedition.id}:${completionKey}`,
    routeIdentityKey: stage.routeIdentityKey,
    summitIdentityKey: stage.summitIdentityKey,
    stageName: stage.name,
  });
  if (!result.stage) throw new Error("Could not identify this expedition stage.");
  return {
    completedRoutes: result.completedRoutes,
    virtualHikeProgress: {
      ...result.virtualHikeProgress,
      // Missing planning figures remain null in the confirmation record, not
      // invented measured zeroes or NaN values that corrupt saved progress.
      elevationGained: Number.isFinite(result.virtualHikeProgress.elevationGained)
        ? result.virtualHikeProgress.elevationGained : expedition.virtualHikeProgress.elevationGained,
      distanceCovered: Number.isFinite(result.virtualHikeProgress.distanceCovered)
        ? result.virtualHikeProgress.distanceCovered : expedition.virtualHikeProgress.distanceCovered,
    },
    manualStageCompletions: {
      ...expedition.manualStageCompletions,
      [completionKey]: {
        confirmedAt,
        approximateAscentM: estimate(stage.totalElevation ?? stage.elevation),
        plannedDistanceKm: estimate(stage.distanceBasis === "one_way_approach"
          ? stage.approachDistanceKm ?? stage.distance
          : stage.routeDistance ?? stage.distance),
        distanceBasis: stage.distanceBasis ?? "listed_route",
      },
    },
  };
}
