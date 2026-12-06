import { useMemo } from "react";
import { useAuth } from "@clerk/expo";
import { useMountainLegacy } from "./useMountainLegacy";
import { canonicalVisitCounts } from "@/utils/legacyMountainIntegration";

/** One existing owner-scoped controller per discovery screen, never per card.
 * The controller already observes local writes and fences reads/sync by owner. */
export function useCollectedSummits() {
  const { userId } = useAuth();
  const legacy = useMountainLegacy();
  const counts = useMemo(() => userId && legacy.ready
    ? canonicalVisitCounts(legacy.stats.peaks) : new Map<string, number>(), [userId, legacy.ready, legacy.stats.peaks]);
  return { counts, ready: !!userId && legacy.ready, ownerId: userId ?? null };
}
