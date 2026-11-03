import { ReadinessInput, ReadinessEvidence, ReadinessSource } from "./readinessV2";
import { resolveReadinessTargetDemand, releasedGoalMetadataFromSummitGoal } from "./readinessTargetDemand";
import { Session, ExploreHike, SummitGoal, TrainingWeek } from "@/context/AppContext";

export function createReadinessInput(
  ownerId: string,
  asOf: string,
  summitGoal: SummitGoal,
  sessions: Session[],
  exploreHikes: ExploreHike[],
  trainingPlan: TrainingWeek[],
  options: { includeProfileEstimate?: boolean } = {},
): ReadinessInput {
  const targetDemand = resolveReadinessTargetDemand({
    goal: releasedGoalMetadataFromSummitGoal(summitGoal),
  });

  const evidence: ReadinessEvidence[] = [];

  sessions.forEach(s => {
    if (!s.completed) return;
    const isCanonicalGps = Boolean(s.activityId);
    evidence.push({
      evidenceId: s.id,
      ownerId,
      source: isCanonicalGps
        ? "canonical_gps"
        : (s.type === "cardio" && s.gymSubtype === "treadmill") || (s.type === "cardio" && s.gymSubtype === "stepper")
          ? "indoor"
          : "manual",
      completedAt: s.date,
      distanceKm: s.distance,
      ascentM: s.elevationGain,
      durationMinutes: s.duration,
      completed: s.completed,
      canonicalActivityId: s.activityId,
      stableSourceId: s.activityId ?? s.sourceHikeId ?? s.id,
      gpsQuality: isCanonicalGps ? "trusted" : null,
      expedition: Boolean(s.expeditionId),
    });
  });

  exploreHikes.forEach(h => {
    if (h.countsTowardTraining === false) return;
    evidence.push({
      evidenceId: h.id,
      ownerId,
      source: h.manualEntryId || (h.recordingEvents && !h.trackPoints?.length) ? "manual" : "tracked_gps",
      completedAt: h.date,
      distanceKm: h.distance,
      ascentM: h.elevationGain,
      durationMinutes: h.timeTaken,
      completed: true,
      gpsQuality: h.manualEntryId || (h.recordingEvents && !h.trackPoints?.length) ? null : "trusted",
      syncState: h.syncState,
      canonicalActivityId: h.activityId,
      stableSourceId: h.activityId ?? h.id,
      expedition: Boolean(h.expeditionId),
    });
  });

  return {
    ownerId,
    asOf,
    target: targetDemand.target,
    evidence,
    // No assessment timestamp is stored on legacy goals: do not backdate this
    // profile into reconstructed history or use it as an activity.
    fitnessBaseline: options.includeProfileEstimate === false ? undefined : summitGoal.fitnessBaseline,
    plan: {
      plannedSessionCount: trainingPlan.flatMap(w => w.sessions).length,
    }
  };
}
