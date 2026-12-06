import React, { useState } from "react";
import { Text } from "react-native";
import { ElevationBankHero } from "@/components/elevation/ElevationBankHero";
import { Disclosure } from "./LegacyParts";
import type { legacyProfile } from "@/utils/legacyProfile";
import { BASECAMP } from "@/constants/tokens";

/** The approved Profile composition, with personal history rather than credit
 * or samples. All identity and persistence authority stays with the caller. */
export function LegacyProfileCard({ profile, completed, coverage, photoAsset, onPress }: {
  profile: ReturnType<typeof legacyProfile> | null;
  completed: number | null;
  coverage: string;
  photoAsset?: number;
  onPress: () => void;
  onBankPress: () => void;
}) {
  const stats = profile?.stats;
  const [infoOpen, setInfoOpen] = useState(false);
  const metres = (n: number) => `${Math.round(n).toLocaleString("en-GB")} m`;
  return <>
    <ElevationBankHero
      mode="legacy"
      lifetimeAscentM={stats?.combinedM ?? null}
      hikes={stats?.outingCount ?? null}
      mountains={stats?.uniqueSummits ?? null}
      expeditions={stats ? completed : null}
      movingHours={null}
      highestSummitM={stats?.highest?.elevationM ?? null}
      highestSummitName={stats?.highest?.name}
      sourceBreakdown={stats
        ? `GPS ${metres(stats.trackedM)} · Manual ${metres(stats.manualM)} · Estimated ${metres(stats.estimatedM)}${stats.unknownGainOutings ? ` · ${stats.unknownGainOutings} gain unknown` : ""}`
        : "Your personal history is not loaded yet."}
      monthly={profile?.monthly ?? []}
      chartPeriod={profile?.period}
      photoAsset={photoAsset}
      yearOnYearPercent={null}
      onPress={onPress}
      onInfoPress={() => setInfoOpen(v => !v)}
      testID="profile-mountain-legacy"
    />
    <Disclosure label="About lifetime ascent" testID="profile-legacy-info" open={infoOpen} onOpenChange={setInfoOpen}>
      <Text style={{ color: BASECAMP.textMuted, fontFamily: "Inter_400Regular", fontSize: 14, lineHeight: 21 }}>
        Personal lifetime ascent combines your owned outdoor GPS, manual and estimated history.
        It is not verified Elevation Bank credit. Multi-summit outings count gain once.
        Unknown gain adds no metres. Dates known only to a year or unknown are included in lifetime totals,
        but not assigned to a month. Empty bars mean no dated gain in the available history, not proof of inactivity.
        Highest summit is summit altitude, not ascent gain. Virtual progress never creates a real summit.
        Completed expeditions reflect your account's app-challenge library on this device.
        {"\n\n"}{coverage}
      </Text>
    </Disclosure>
  </>;
}
