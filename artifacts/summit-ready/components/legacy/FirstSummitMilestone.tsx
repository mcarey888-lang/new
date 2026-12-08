import React, { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { Check } from "lucide-react-native";
import type { LegacyPeak } from "@workspace/mountain-legacy";
import { EXPLORE, SP, TYPE } from "@/constants/tokens";
import {
  firstSummitBatchSummary,
  firstSummitHeadline,
  firstSummitSyncNotice,
  uniqueMilestonePeaks,
  type LegacySyncState,
} from "@/utils/firstSummitMilestone";
import { LButton, PeakArt, useLegacyTheme, type LegacyTheme } from "@/components/legacy/LegacyParts";

export interface FirstSummitMilestoneProps {
  peaks: readonly LegacyPeak[];
  syncStatus: LegacySyncState;
  hasDetails?: boolean;
  busy?: boolean;
  onAddAnother: () => void;
  onChooseNext: () => void;
}

export function FirstSummitMilestone({
  peaks,
  syncStatus,
  hasDetails = false,
  busy = false,
  onAddAnother,
  onChooseNext,
}: FirstSummitMilestoneProps) {
  const t = useLegacyTheme();
  const s = useMemo(() => makeStyles(t), [t]);
  const unique = useMemo(() => uniqueMilestonePeaks(peaks), [peaks]);
  const headline = firstSummitHeadline(unique);
  const batchSummary = firstSummitBatchSummary(unique);
  const syncText = firstSummitSyncNotice(syncStatus);
  const primaryPeak = unique[0];

  return (
    <View style={s.container} testID="first-summit-milestone">
      <View style={s.heroCard}>
        <PeakArt name={primaryPeak?.name ?? "Summit"} height={190} rounded={0} />
        <View style={s.heroBody}>
          <View style={s.badgeRow}>
            <View style={s.checkBadge} accessible={false}>
              <Check size={14} color={t.accentInk} strokeWidth={3} />
            </View>
            <Text style={s.eyebrow}>FIRST SUMMIT LOGGED</Text>
          </View>
          <Text accessibilityRole="header" style={s.headline}>
            {headline}
          </Text>
          {batchSummary ? (
            <Text style={s.batchList}>{batchSummary}</Text>
          ) : null}
        </View>
      </View>

      <View style={s.notes}>
        <Text style={s.body}>
          {hasDetails
            ? "Added to your private summit log. Personal history stays separate from GPS-verified rankings."
            : "Added to your private summit log. Date and ascent remain unknown until you add them."}
        </Text>
        <Text accessibilityLiveRegion="polite" style={s.syncNote} testID="first-summit-sync-status">
          {syncText}
        </Text>
      </View>

      <View style={s.actions}>
        <LButton
          testID="first-summit-add-another"
          label="Add another"
          onPress={onAddAnother}
          disabled={busy}
        />
        <LButton
          testID="first-summit-choose-next"
          variant="secondary"
          label="Choose my next summit"
          onPress={onChooseNext}
          disabled={busy}
        />
      </View>
    </View>
  );
}

const makeStyles = (t: LegacyTheme) => StyleSheet.create({
  container: { gap: SP.lg },
  heroCard: {
    borderRadius: 14,
    overflow: "hidden",
    backgroundColor: t.panel,
    borderWidth: 1,
    borderColor: t.accentLine,
  },
  heroBody: {
    padding: SP.lg,
    marginTop: -44,
    gap: SP.xs,
  },
  badgeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SP.sm,
  },
  checkBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: EXPLORE.verified,
    alignItems: "center",
    justifyContent: "center",
  },
  eyebrow: {
    ...TYPE.eyebrow,
    color: EXPLORE.verified,
    letterSpacing: 1.5,
  },
  headline: {
    ...TYPE.title,
    color: t.text,
    marginTop: 4,
  },
  batchList: {
    ...TYPE.small,
    color: t.textStrong,
  },
  notes: {
    gap: SP.xs,
  },
  body: {
    ...TYPE.body,
    color: t.textMuted,
  },
  syncNote: {
    ...TYPE.small,
    color: t.textDim,
  },
  actions: {
    gap: SP.sm,
  },
});
