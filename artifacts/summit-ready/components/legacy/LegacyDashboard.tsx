import React, { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { ChevronRight, Mountain, Plus } from "lucide-react-native";
import { normalisePeakId, type LegacyPeak } from "@workspace/mountain-legacy";
import type { useMountainLegacy } from "@/hooks/useMountainLegacy";
import { SP, TYPE } from "@/constants/tokens";
import {
  COLLECTIONS, collectionCounts, collectionProgress, contextCoverage, formatLegacyDate,
  formatMetres, type Ascent, type CollectionCode,
} from "./legacyModel";
import { Disclosure, EmptyState, LButton, Notice, Panel, PeakArt, Pill, Segmented, useLegacyTheme } from "./LegacyParts";
import { LegacyMap } from "./LegacySections";

export type LegacyView = "gallery" | "map" | "timeline" | "list";
type Legacy = ReturnType<typeof useMountainLegacy>;
export function LegacyEntry({ label, detail, onPress, testID }: {
  label: string; detail?: string; onPress: () => void; testID?: string;
}) {
  const t = useLegacyTheme();
  return <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} testID={testID}
    style={{ minHeight: 54, flexDirection: "row", alignItems: "center", gap: SP.md,
      paddingVertical: SP.sm, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: t.border }}>
    <View style={{ flex: 1 }}><Text style={{ ...TYPE.bodyBold, color: t.text }}>{label}</Text>
      {detail ? <Text style={{ ...TYPE.small, color: t.textMuted, marginTop: 3 }}>{detail}</Text> : null}</View>
    <ChevronRight size={18} color={t.accentText} />
  </Pressable>;
}

export function LegacyDashboard({ legacy, shownPeaks, timeline, view, setView, filterControls, filtersActive,
  onAdd, onCollections, onAwards, onLeaderboards, onDetail, onOuting }: {
  legacy: Legacy; shownPeaks: Array<LegacyPeak & { ascents: number }>; timeline: Ascent[];
  view: LegacyView; setView: (v: LegacyView) => void; filterControls: React.ReactNode; filtersActive: boolean;
  onAdd: () => void; onCollections: () => void; onAwards: () => void; onLeaderboards: () => void;
  onDetail: (id: string) => void; onOuting: (a: Ascent) => void;
}) {
  const t = useLegacyTheme();
  const s = useMemo(() => styles(t), [t]);
  const [filterOpen, setFilterOpen] = useState(false);
  const st = legacy.stats;
  const visibleTimeline = timeline.filter(a => a.peaks.some(p => shownPeaks.some(x => normalisePeakId(x.id) === normalisePeakId(p.id))));
  const syncLabel = { local: "On this device", syncing: "Syncing", synced: "Synced", conflict: "Needs review", error: "Sync paused" }[legacy.syncStatus];
  return <View style={{ gap: SP.lg }}>
    <View style={s.summary} testID="legacy-hero">
      <View style={s.row}>
        <Text style={s.label}>Lifetime ascent</Text>
        <Pill label={syncLabel} tone={legacy.syncStatus === "error" || legacy.syncStatus === "conflict" ? t.warning : t.accentText} />
      </View>
      <Text style={s.figure} testID="legacy-combined-gain" accessibilityLabel={`${Math.round(st.combinedM)} metres combined lifetime gain`}
        numberOfLines={1} adjustsFontSizeToFit>{Math.round(st.combinedM).toLocaleString("en-GB")}<Text style={{ fontSize: 24 }}> m</Text></Text>
      <View style={s.row} testID="legacy-gain-sources">
        <Text style={s.source}>GPS {formatMetres(st.trackedM)}</Text>
        <Text style={s.source}>Manual {formatMetres(st.manualM)}</Text>
        <Text style={s.source}>Estimated {formatMetres(st.estimatedM)}</Text>
      </View>
      <View style={[s.row, { marginTop: SP.md, alignItems: "flex-start" }]}>
        {[
          [String(st.uniqueSummits), "Unique summits"],
          [String(st.totalAscents), "Summit visits"],
          [st.highest ? formatMetres(st.highest.elevationM) : "—", st.highest ? `Highest · ${st.highest.name}` : "Highest"],
        ].map(([value, label], i) => <View key={label} style={{ flex: 1, minWidth: 0 }} testID={i === 0 ? "legacy-unique-summits" : undefined}>
          <Text style={s.stat} numberOfLines={1} adjustsFontSizeToFit>{value}</Text><Text style={s.source}>{label}</Text>
        </View>)}
      </View>
    </View>
    <Disclosure label="About lifetime ascent" testID="legacy-gain-help">
      GPS is recorded on a hike; manual figures are self-reported; estimates require published route data.
      Multi-peak outings count ascent once. Unknown ascent adds no metres.
      {st.unknownGainOutings ? ` ${st.unknownGainOutings} outings have unknown ascent.` : ""}
      {` ${contextCoverage(st)} ${legacy.gpsCoverage}`}
    </Disclosure>
    {legacy.error ? <View style={{ gap: SP.sm }}><Notice tone="error" text={legacy.error} /><LButton compact variant="secondary" label="Retry sync" onPress={() => void legacy.refresh()} /></View> : null}
    <LButton label="Add previous summits" icon={<Plus size={18} color={t.accentInk} />} testID="legacy-quick-add-cta" onPress={onAdd} />
    <View style={{ gap: SP.md }}>
      <Segmented testID="legacy-view" options={[{ value: "gallery", label: "Gallery" }, { value: "map", label: "Map" }, { value: "timeline", label: "History" }]}
        value={view === "list" ? "gallery" : view} onChange={setView} />
      <View style={s.row}>
        <LButton compact variant="secondary" label={filtersActive ? "Filter · active" : "Filter"} testID="legacy-filter-toggle" onPress={() => setFilterOpen(v => !v)} />
        <LButton compact variant="quiet" label={view === "list" ? "Show artwork" : "Summit list"} testID="legacy-list-toggle" onPress={() => setView(view === "list" ? "gallery" : "list")} />
      </View>
      {filterOpen ? filterControls : null}
    </View>
    {!st.uniqueSummits ? <EmptyState testID="legacy-empty" icon={<Mountain size={22} color={t.accent} />}
      title="Your mountain history starts here" body="Add the summits you remember. Dates and ascent are optional." />
      : !shownPeaks.length ? <Notice text="No summits match these filters." />
      : view === "gallery" ? <View style={s.grid} testID="legacy-gallery">
        {shownPeaks.map(p => <Pressable key={p.id} style={s.cell} onPress={() => onDetail(normalisePeakId(p.id))}
          accessibilityRole="button" accessibilityLabel={`${p.name}, ${p.ascents} summit visits`} testID={`legacy-peak-${normalisePeakId(p.id)}`}>
          <PeakArt name={p.name} height={150} /><View style={s.cellText}>
            <Text style={s.photoName} numberOfLines={2}>{p.name}</Text>
            <Text style={s.photoMeta}>{formatMetres(p.elevationM)}{p.ascents > 1 ? ` · ×${p.ascents}` : ""}</Text>
          </View>
        </Pressable>)}
      </View>
      : view === "map" ? <LegacyMap peaks={shownPeaks} onOpen={onDetail} />
      : view === "list" ? <View testID="legacy-personal-list">
        <Text style={s.label}>Your summits</Text>
        {shownPeaks.map(p => <LegacyEntry key={p.id} label={p.name}
          detail={`${formatMetres(p.elevationM)} · ${p.ascents} ${p.ascents === 1 ? "visit" : "visits"}`}
          onPress={() => onDetail(normalisePeakId(p.id))} />)}
      </View> : <View testID="legacy-timeline">
        {visibleTimeline.map(a => <LegacyEntry key={a.key} label={a.peaks.map(p => p.name).join(", ")}
          detail={`${formatLegacyDate(a.date)} · ${a.source === "gps" ? "GPS hike" : a.source === "history" ? "Hike history" : "Self-reported"}${a.selfReportedPeaks && a.source === "gps" ? " · summits self-reported" : ""} · ${a.gain}`}
          onPress={() => onOuting(a)} testID={`legacy-history-${a.key}`} />)}
      </View>}
    <View>
      <LegacyEntry label="Collections" detail="Wainwrights, Munros and more" onPress={onCollections} testID="legacy-collections-entry" />
      <LegacyEntry label="Achievements" detail={legacy.badges.length ? `${legacy.badges.length} lifetime honours · view Awards` : "View your Awards"}
        onPress={onAwards} testID="legacy-awards-entry" />
      <LegacyEntry label="Leaderboards" detail="Optional · qualifying GPS activity only" onPress={onLeaderboards} testID="legacy-leaderboards-entry" />
    </View>
  </View>;
}

export function LegacyCollections({ peaks, totals, onOpen }: {
  peaks: LegacyPeak[]; totals: Record<string, { total: number | null; loading: boolean }>;
  onOpen: (c: CollectionCode) => void;
}) {
  const counts = collectionCounts(peaks);
  return <View style={{ gap: SP.md }} testID="legacy-collections">
    <Panel><View style={{ padding: SP.md }}>
      {COLLECTIONS.map(c => {
        const p = collectionProgress(counts[c.code], totals[c.code].total);
        return <LegacyEntry key={c.code} label={c.label} onPress={() => onOpen(c.code)}
          detail={p ? `${counts[c.code]} of ${p.total} collected · ${p.percent}%` : `${counts[c.code]} collected · ${totals[c.code].loading ? "Loading total…" : "Full list total unavailable"}`}
          testID={`legacy-collection-${c.code}`} />;
      })}
    </View></Panel>
    <Disclosure label="About collections">Membership comes from verified summit catalogue records. We show completion only when the full list size is known. Open a collection to choose summits; previously collected summits are marked.</Disclosure>
  </View>;
}
const styles = (t: ReturnType<typeof useLegacyTheme>) => StyleSheet.create({
  summary: { padding: SP.lg, backgroundColor: t.panel, borderRadius: 16, borderWidth: 1, borderColor: t.border },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SP.sm, flexWrap: "wrap" },
  label: { ...TYPE.bodyBold, color: t.text },
  figure: { fontFamily: "Inter_700Bold", fontSize: 40, lineHeight: 48, letterSpacing: -1, color: t.text, marginVertical: SP.sm },
  stat: { ...TYPE.bodyBold, fontSize: 20, lineHeight: 28, color: t.text },
  source: { ...TYPE.small, color: t.textMuted },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: SP.sm },
  cell: { width: "48.5%", borderRadius: 10, overflow: "hidden" },
  cellText: { position: "absolute", left: 6, right: 6, bottom: 6, backgroundColor: t.photoLabelSurface, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 4 },
  photoName: { ...TYPE.bodyBold, color: t.onPhoto, textShadowColor: "rgba(0,0,0,0.6)", textShadowRadius: 4 },
  photoMeta: { ...TYPE.smallBold, color: t.onPhotoMuted, marginTop: 2 },
});
