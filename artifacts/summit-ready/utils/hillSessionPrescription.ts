import type { NearbyHill, PlanSession } from "@/context/AppContext";
import { sessionHillTitle } from "./hillDetailNavigation";

/** The training objective stays fixed; full climbs may exceed that objective. */
export function hillSessionPrescription(target: number, gainPerClimb: number) {
  const gain = Number.isFinite(gainPerClimb) && gainPerClimb > 0 ? gainPerClimb : 0;
  const targetGain = Number.isFinite(target) && target > 0 ? target : gain;
  const reps = gain > 0 ? Math.max(1, Math.ceil(targetGain / gain)) : 0;
  return { targetGain, reps, plannedGain: reps * gain, gainPerClimb: gain };
}

export function hillSessionSelection(session: PlanSession | undefined, hill: NearbyHill) {
  const prescription = hillSessionPrescription(session?.targetElevation ?? 0, hill.elevation);
  const description =
    `Head to ${hill.name} (${hill.elevation}m gain per rep). ` +
    `Your training target is ${prescription.targetGain}m of ascent. ` +
    `Complete ${prescription.reps} rep${prescription.reps !== 1 ? "s" : ""} for approximately ${prescription.plannedGain}m planned gain. ` +
    `Focus on a steady pace on the ascent and controlled steps on the descent to build the leg strength you'll need on summit day.`;
  return {
    hill: { ...hill, repeats: prescription.reps, totalElevation: prescription.plannedGain },
    updates: {
      targetElevation: prescription.targetGain, description, hillName: hill.name,
      label: sessionHillTitle(session?.type ?? "hill", session?.label ?? "", hill.name),
    },
  };
}
