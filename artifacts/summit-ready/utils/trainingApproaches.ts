/** Reviewed training references are not verified/navigable catalogue routes. */
export interface TrainingApproach {
  name: string;
  distance: number;
  elevationGain: number;
  highestAltitude: number;
  difficulty: "Easy" | "Moderate" | "Hard" | "Alpine";
  description: string;
  startingPoint?: string;
  distanceBasis?: "one_way_approach";
  sources?: string[];
}

export function trainingApproachesForMountain(result: {
  source?: string;
  canonicalIdentity?: { canonicalSourceKey?: string };
  trustedFacts?: { elevationM?: number };
}): TrainingApproach[] {
  if (result.source !== "canonical" ||
      result.canonicalIdentity?.canonicalSourceKey !== "geonames:3181986" ||
      !Number.isFinite(result.trustedFacts?.elevationM)) return [];
  return [{
    name: "Goûter route",
    startingPoint: "Nid d’Aigle — tram access assumed",
    distance: 9,
    elevationGain: 2400,
    highestAltitude: result.trustedFacts!.elevationM!,
    difficulty: "Alpine",
    distanceBasis: "one_way_approach",
    description: "Reviewed planning estimate from Nid d’Aigle to the summit. Approx. 2,400 m ascent and 9 km one-way approach; tram travel and the return are excluded. Glacier travel, exposed terrain and technical alpine skills are required. This is not a navigable track or a safe-descent plan.",
    sources: [
      "https://www.chamoniarde.com/vos-activites/mont-blanc",
      "https://www.expedreview.com/blog/comparing-the-different-mountaineering-routes-on-mont-blanc",
    ],
  }];
}
