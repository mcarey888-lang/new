/**
 * MOUNTAIN LEGACY — a lifetime in the mountains, held like a summit register.
 *
 * Self-reported memories, GPS-recorded hikes and their explicit links all
 * come from `useMountainLegacy`; this screen never invents a figure. Unknown
 * dates and gains stay unknown, collection denominators require catalogue
 * evidence, and photos stay on device or in authenticated private backup.
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import Animated, { FadeInDown, useReducedMotion } from "react-native-reanimated";
import { useAuth, useUser } from "@clerk/expo";
import { Award, Mountain as MountainIcon, PenLine, Plus, Lock } from "lucide-react-native";
import { getSearchLegacySummitsQueryKey, useSearchLegacySummits } from "@workspace/api-client-react";
import { normalisePeakId, type LegacyOuting, type LegacyPeak, type LegacyBadge } from "@workspace/mountain-legacy";
import { BASECAMP, SP, TYPE } from "@/constants/tokens";
import type { LegacyTheme } from "@/components/legacy/LegacyParts";
import { useScreenView } from "@/lib/analytics";
import { useMountainLegacy } from "@/hooks/useMountainLegacy";
import { publicDisplayName } from "@/utils/publicDisplayName";
import {
  ascentTimeline, badgesEarnedBy, COLLECTIONS, collectionCounts, EMPTY_FILTERS, filterPeaks,
  collectionProgress, contextCoverage, formatLegacyDate, formatMetres, peakFromCatalogue, readCollectionTotal, uniqueValues, yearsByPeak, type PeakFilters,
} from "@/components/legacy/legacyModel";
import { Chip, Disclosure, EmptyState, Header, LButton, Notice, Panel, PeakArt, Pill, Segmented, SkeletonBlock, useLegacyTheme } from "@/components/legacy/LegacyParts";
import { AscentForm } from "@/components/legacy/AscentForm";
import { LegacyLeaderboard, LegacyMap, QuickAdd } from "@/components/legacy/LegacySections";
import { Celebration, SummitDetail } from "@/components/legacy/SummitDetail";
import { ConflictResolver, LegacyPhotoProvider, PhotoStorage, RecordingChecks } from "@/components/legacy/LegacySync";
import { purgeLegacyPhotoCache } from "@/components/legacy/legacyPhotoSync";

type Mode =
  | { kind: "home" }
  | { kind: "quick"; query?: string; peaks?: LegacyPeak[] }
  | { kind: "log"; outing?: LegacyOuting | null; peaks?: LegacyPeak[] }
  | { kind: "detail"; peakId: string }
  | { kind: "celebrate"; peaks: LegacyPeak[]; badges: LegacyBadge[]; photo?: string | null };
type View_ = "gallery" | "map" | "timeline" | "table";

/** Owner boundary: everything below is keyed by the signed-in user, so a
 *  switch of account discards forms, photos, filters and mode outright —
 *  nothing from the previous owner can render, even for one frame. */
export default function MountainLegacyScreen() {
  useScreenView("mountain-legacy");
  const { userId } = useAuth();
  // Account change: revoke web object URLs and drop the previous owner's private download cache.
  useEffect(() => {
    const owner = userId ?? null;
    return () => { void purgeLegacyPhotoCache(owner); };
  }, [userId]);
  return <LegacyOwnerScreen key={userId ?? "signed-out"} ownerId={userId ?? null} />;
}

function LegacyOwnerScreen({ ownerId }: { ownerId: string | null }) {
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion() ?? false;
  const { isSignedIn, userId } = useAuth();
  /* Fences async completions (saves, pickers) to the owner that started them. */
  const ownerRef = useRef(userId ?? null);
  ownerRef.current = userId ?? null;
  const stillOwner = () => ownerRef.current === ownerId && !!ownerId;
  const { user } = useUser();
  const { summitId, name } = useLocalSearchParams<{ summitId?: string; name?: string }>();
  const legacy = useMountainLegacy();
  const [mode, setMode] = useState<Mode>({ kind: "home" });
  const [view, setView] = useState<View_>("gallery");
  const [filters, setFilters] = useState<PeakFilters>(EMPTY_FILTERS);
  const t = useLegacyTheme();
  const s = useMemo(() => makeStyles(t), [t]);

  const collectedIds = useMemo(() => new Set(legacy.stats.peaks.map(p => normalisePeakId(p.id))), [legacy.stats.peaks]);
  const timeline = useMemo(() => ascentTimeline(legacy.outings, legacy.gps), [legacy.outings, legacy.gps]);
  const years = useMemo(() => yearsByPeak(timeline), [timeline]);
  const shownPeaks = useMemo(
    () => filterPeaks(legacy.stats.peaks, filters, years).sort((a, b) => (b.elevationM ?? -1) - (a.elevationM ?? -1)),
    [legacy.stats.peaks, filters, years],
  );
  const counts = useMemo(() => collectionCounts(legacy.stats.peaks), [legacy.stats.peaks]);
  const totalsOn = !!isSignedIn && legacy.ready;
  const wParams = useMemo(() => ({ collection: "wainwrights" as const }), []);
  const mParams = useMemo(() => ({ collection: "munros" as const }), []);
  const w3Params = useMemo(() => ({ collection: "welsh3000s" as const }), []);
  const tpParams = useMemo(() => ({ collection: "threepeaks" as const }), []);
  const wQ = useSearchLegacySummits(wParams, { query: { enabled: totalsOn, staleTime: 3_600_000, queryKey: getSearchLegacySummitsQueryKey(wParams) } });
  const mQ = useSearchLegacySummits(mParams, { query: { enabled: totalsOn, staleTime: 3_600_000, queryKey: getSearchLegacySummitsQueryKey(mParams) } });
  const w3Q = useSearchLegacySummits(w3Params, { query: { enabled: totalsOn, staleTime: 3_600_000, queryKey: getSearchLegacySummitsQueryKey(w3Params) } });
  const tpQ = useSearchLegacySummits(tpParams, { query: { enabled: totalsOn, staleTime: 3_600_000, queryKey: getSearchLegacySummitsQueryKey(tpParams) } });
  const totals: Record<string, { total: number | null; loading: boolean }> = {
    wainwrights: { total: readCollectionTotal(wQ.data), loading: wQ.isLoading },
    munros: { total: readCollectionTotal(mQ.data), loading: mQ.isLoading },
    welsh3000s: { total: readCollectionTotal(w3Q.data), loading: w3Q.isLoading },
    threepeaks: { total: readCollectionTotal(tpQ.data), loading: tpQ.isLoading },
  };

  /* Preselection from a mountain page: resolve the exact canonical id, never a name guess. */
  const preParams = useMemo(() => ({ q: (name ?? "").slice(0, 80) }), [name]);
  const pre = useSearchLegacySummits(preParams, {
    query: { enabled: !!summitId && !!name && !!isSignedIn, queryKey: getSearchLegacySummitsQueryKey(preParams) },
  });
  const [preHandled, setPreHandled] = useState(false);
  useEffect(() => {
    if (preHandled || !summitId || !isSignedIn || !(pre.isSuccess || pre.isError)) return;
    setPreHandled(true);
    const want = normalisePeakId(summitId);
    const match = (pre.data?.peaks ?? []).map(p => peakFromCatalogue(p as Record<string, unknown>)).find(p => p && normalisePeakId(p.id) === want);
    setMode(match ? { kind: "log", peaks: [match] } : { kind: "quick", query: name ?? "" });
  }, [preHandled, summitId, isSignedIn, pre.isSuccess, pre.isError, pre.data, name]);

  const topPad = Platform.OS === "web" ? Math.max(67, insets.top + 8) : insets.top + 8;
  const botPad = (Platform.OS === "web" ? 34 : insets.bottom) + 40;

  async function saveOne(outing: LegacyOuting) {
    const isNew = !legacy.outings.some(o => o.id === outing.id);
    const badges = badgesEarnedBy(legacy.outings, [outing], legacy.gps);
    await legacy.save(outing);
    if (!stillOwner()) return;
    setMode(isNew ? { kind: "celebrate", peaks: outing.peaks, badges, photo: outing.photos[0] ?? null } : { kind: "detail", peakId: normalisePeakId(outing.peaks[0].id) });
  }
  async function saveMany(outings: LegacyOuting[]) {
    const badges = badgesEarnedBy(legacy.outings, outings, legacy.gps);
    await legacy.saveMany(outings);
    if (!stillOwner()) return;
    setMode({ kind: "celebrate", peaks: outings.flatMap(o => o.peaks), badges });
  }

  const back = () => (mode.kind === "home" ? router.back() : setMode({ kind: "home" }));
  const title = { home: "Mountain legacy", quick: "Quick add", log: mode.kind === "log" && mode.outing ? "Edit ascent" : "Log an ascent", detail: "Summit", celebrate: "Collected" }[mode.kind];
  const syncTone = legacy.syncStatus === "error" || legacy.syncStatus === "conflict" ? t.warning : t.accentText;
  const syncLabel = { local: "On this device", syncing: "Syncing", synced: "Synced", conflict: "Needs review", error: "Sync paused" }[legacy.syncStatus];

  let body: React.ReactNode;
  if (!isSignedIn || !userId || userId !== ownerId) {
    body = <EmptyState testID="legacy-signed-out" icon={<Lock size={20} color={t.accent} />} title="Sign in to keep your legacy"
      body="Your summits, memories and photos are private to your account. Nothing is shown until you sign in." action="Sign in" onAction={() => router.push("/(auth)/sign-in" as never)} />;
  } else if (!legacy.ready && legacy.error) {
    body = <EmptyState testID="legacy-load-error" icon={<Lock size={20} color={t.warning} />} title="Your legacy could not be opened"
      body={`${legacy.error} Nothing has been deleted. Try again, and if it keeps happening your saved copy may need repair.`}
      action="Try again" onAction={() => void legacy.refresh()} />;
  } else if (!legacy.ready || (summitId && !preHandled)) {
    body = <View style={{ gap: SP.md }} testID="legacy-loading"><SkeletonBlock height={190} /><SkeletonBlock height={80} /><View style={s.grid}>{[0, 1, 2, 3].map(i => <SkeletonBlock key={i} height={150} style={s.cell} />)}</View></View>;
  } else if (mode.kind === "quick") {
    body = <QuickAdd collectedIds={collectedIds} initialQuery={mode.query} initialPeaks={mode.peaks} onSaveMany={saveMany} onCancel={() => setMode({ kind: "home" })} />;
  } else if (mode.kind === "log") {
    body = <AscentForm initial={mode.outing} initialPeaks={mode.peaks} outings={legacy.outings} gps={legacy.gps} ownerId={userId}
      collectedIds={collectedIds} onSave={saveOne} onCancel={() => setMode({ kind: "home" })} loadRoutes={legacy.routeEstimates} />;
  } else if (mode.kind === "celebrate") {
    body = <Celebration peaks={mode.peaks} badges={mode.badges} totalSummits={legacy.stats.uniqueSummits} photo={mode.photo} onDone={() => setMode({ kind: "home" })} />;
  } else if (mode.kind === "detail") {
    const peak = legacy.stats.peaks.find(p => normalisePeakId(p.id) === mode.peakId);
    body = peak ? <SummitDetail peak={peak} outings={legacy.outings} gps={legacy.gps}
      onEdit={o => setMode({ kind: "log", outing: o })} onRemove={legacy.remove} onMerge={legacy.merge} onLinkGps={legacy.linkGps} />
      : <EmptyState title="This summit is no longer in your legacy" action="Back" onAction={() => setMode({ kind: "home" })} />;
  } else {
    const st = legacy.stats;
    const empty = st.uniqueSummits === 0;
    const Section = reduced ? View : Animated.View;
    const enter = (n: number) => (reduced ? undefined : FadeInDown.delay(n * 70).duration(380));
    body = (
      <View style={{ gap: SP.xl }}>
        <Section entering={enter(0)}>
          <View style={s.hero} testID="legacy-hero">
            <LinearGradient colors={t.panelGradient} style={StyleSheet.absoluteFill} />
            <View style={[s.ridge, { left: "-20%", bottom: -170, backgroundColor: "rgba(22,125,247,0.06)" }]} pointerEvents="none" />
            <View style={[s.ridge, { left: "40%", bottom: -200, backgroundColor: t.accentDim }]} pointerEvents="none" />
            <View style={s.heroTop}>
              <View style={s.titleRow}><MountainIcon size={20} color={t.accent} /><Text style={s.eyebrow}>MOUNTAIN LEGACY</Text></View>
              <Pill label={syncLabel} tone={syncTone} />
            </View>
            <Text style={s.heroFigure} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.5} testID="legacy-combined-gain"
              accessibilityLabel={`${Math.round(st.combinedM)} metres combined lifetime gain`}>{Math.round(st.combinedM).toLocaleString("en-GB")}<Text style={s.heroM}> m</Text></Text>
            <Text style={s.heroUnit}>Lifetime ascent, combined</Text>
            <View style={s.statRow}>
              <Stat s={s} value={String(st.uniqueSummits)} label={st.uniqueSummits === 1 ? "Unique summit" : "Unique summits"} testID="legacy-unique-summits" />
              <Stat s={s} value={String(st.totalAscents)} label="Ascents" />
              <Stat s={s} value={st.highest ? formatMetres(st.highest.elevationM) : "—"} label={st.highest ? `Highest · ${st.highest.name}` : "Highest"} />
            </View>
          </View>
          <View style={s.sources} testID="legacy-gain-sources">
            <Text style={s.sourceItem}><Text style={s.sourceKey}>GPS </Text>{formatMetres(st.trackedM)}</Text>
            <Text style={s.sourceItem}><Text style={s.sourceKey}>Manual </Text>{formatMetres(st.manualM)}</Text>
            <Text style={s.sourceItem}><Text style={s.sourceKey}>Estimated </Text>{formatMetres(st.estimatedM)}</Text>
            {st.unknownGainOutings ? <Text style={s.sourceItem}><Text style={s.sourceKey}>Unknown </Text>{st.unknownGainOutings} {st.unknownGainOutings === 1 ? "outing" : "outings"}</Text> : null}
          </View>
          <Disclosure label="How gain is counted" testID="legacy-gain-help">
            {`GPS is recorded on a hike. Manual is self-reported or typed in. Estimated comes from route data.${st.unknownGainOutings ? ` ${st.unknownGainOutings} outings with unknown gain are not counted.` : ""} ${contextCoverage(st)} ${legacy.gpsCoverage}`}
          </Disclosure>
          {legacy.error ? <View style={{ marginTop: SP.sm, gap: SP.sm }}><Notice tone="error" text={legacy.error} /><LButton compact variant="secondary" label="Retry" onPress={() => void legacy.refresh()} /></View> : null}
        </Section>

        {legacy.conflicts.length ? <ConflictResolver conflicts={legacy.conflicts} onResolve={legacy.resolveConflict} /> : null}

        <Section entering={enter(1)} style={s.ctaRow}>
          <Pressable style={[s.cta, s.ctaMain]} onPress={() => setMode({ kind: "quick" })} accessibilityRole="button" accessibilityLabel="Quick add summits" testID="legacy-quick-add-cta">
            <Plus size={18} color={t.accentInk} /><Text style={[s.ctaText, { color: t.accentInk }]}>Quick add</Text>
          </Pressable>
          <Pressable style={s.cta} onPress={() => setMode({ kind: "log" })} accessibilityRole="button" accessibilityLabel="Log an ascent" testID="legacy-log-cta">
            <PenLine size={17} color={t.text} /><Text style={s.ctaText}>Log an ascent</Text>
          </Pressable>
        </Section>

        {empty ? (
          <EmptyState testID="legacy-empty" icon={<MountainIcon size={22} color={t.accent} />} title="Every hill you have climbed belongs here"
            body="Start with the ones you remember best. Dates and figures are optional — the summit is what matters." />
        ) : (
          <>
            <Section entering={enter(2)} style={{ gap: SP.md }}>
              <Segmented options={[{ value: "gallery", label: "Gallery" }, { value: "map", label: "Map" }, { value: "timeline", label: "Timeline" }, { value: "table", label: "Table" }]} value={view} onChange={setView} />
              {view !== "table" ? <Filters filters={filters} setFilters={setFilters} peaks={st.peaks} years={uniqueValues([...years.values()].flatMap(v => [...v])).reverse()} /> : null}
            </Section>
            {view === "gallery" ? (
              shownPeaks.length === 0 ? <Notice text="No summits match these filters." /> : (
                <View style={s.grid} testID="legacy-gallery">
                  {shownPeaks.map(p => (
                    <Pressable key={p.id} style={s.cell} onPress={() => setMode({ kind: "detail", peakId: normalisePeakId(p.id) })}
                      accessibilityRole="button" accessibilityLabel={`${p.name}, ${p.ascents} ascents`} testID={`legacy-peak-${normalisePeakId(p.id)}`}>
                      <PeakArt name={p.name} height={150} />
                      <View style={s.cellText}>
                        <Text style={s.photoName} numberOfLines={2}>{p.name}</Text>
                        <Text style={s.photoMeta}>{p.elevationM !== null ? formatMetres(p.elevationM) : "—"}{p.ascents > 1 ? ` · ×${p.ascents}` : ""}</Text>
                      </View>
                    </Pressable>
                  ))}
                </View>
              )
            ) : view === "map" ? (
              <LegacyMap peaks={shownPeaks} onOpen={id => setMode({ kind: "detail", peakId: normalisePeakId(id) })} />
            ) : view === "timeline" ? (
              <View testID="legacy-timeline">
                {timeline.filter(a => a.peaks.some(p => shownPeaks.some(x => normalisePeakId(x.id) === normalisePeakId(p.id)))).map((a, i, arr) => (
                  <Pressable key={a.key} style={s.tlRow} onPress={() => setMode({ kind: "detail", peakId: normalisePeakId(a.peaks[0].id) })} accessibilityRole="button"
                    accessibilityLabel={`${formatLegacyDate(a.date)}, ${a.peaks.map(p => p.name).join(", ")}`}>
                    <View style={s.tlRail}><View style={s.tlDot} />{i < arr.length - 1 ? <View style={s.tlLine} /> : null}</View>
                    <View style={{ flex: 1, paddingBottom: SP.lg }}>
                      <Text style={s.tlDate}>{formatLegacyDate(a.date).toUpperCase()}{a.source === "gps" ? "  ·  GPS" : a.source === "history" ? "  ·  HIKE HISTORY" : ""}</Text>
                      <Text style={s.cellName}>{a.peaks.map(p => p.name).join(", ")}</Text>
                      <Text style={s.cellMeta}>{[a.route, a.gain].filter(Boolean).join(" · ")}</Text>
                    </View>
                  </Pressable>
                ))}
              </View>
            ) : (
              <LegacyLeaderboard ownerId={userId} defaultName={publicDisplayName(user)} />
            )}

            <Section entering={enter(3)} style={{ gap: SP.sm }}>
              <Text style={s.sectionTitle}>Collections</Text>
              <Panel>
                <View style={{ padding: SP.md, gap: SP.sm }} testID="legacy-collections">
                  {COLLECTIONS.map(col => {
                    const info = totals[col.code];
                    const prog = collectionProgress(counts[col.code], info.total);
                    return (
                      <View key={col.code} style={{ gap: 6 }} testID={`legacy-collection-${col.code}`}>
                        <View style={s.colRow}>
                          <Text style={[s.cellName, { flex: 1 }]}>{col.label}</Text>
                          <Text style={s.colValue}>{prog ? `${counts[col.code]} of ${prog.total}` : `${counts[col.code]} collected`}</Text>
                          <Text style={s.colTotal}>{info.loading ? "…" : prog ? `${prog.percent}%` : "Total unavailable"}</Text>
                        </View>
                        {prog ? (
                          <View style={s.track} accessibilityRole="progressbar" accessibilityLabel={`${col.label} ${prog.percent} percent complete`}
                            accessibilityValue={{ min: 0, max: 100, now: Math.round(prog.percent) }}>
                            <View style={[s.fill, { width: `${Math.max(prog.percent, 1.5)}%` }]} />
                          </View>
                        ) : null}
                      </View>
                    );
                  })}
                  <Disclosure label="About collections">Counted only from verified catalogue classifications. Completion is shown only where the catalogue publishes the full list size; elsewhere it is marked unavailable rather than estimated.</Disclosure>
                </View>
              </Panel>
            </Section>
          </>
        )}

        <RecordingChecks gps={legacy.gps} onVerify={legacy.verifyRecording} />
        <PhotoStorage load={legacy.loadInventory} onDelete={legacy.deleteServerPhoto} backlog={legacy.photoBacklog} pending={legacy.pendingUploads} onDiscardPending={legacy.discardPendingUpload} />

        <Section entering={enter(4)} style={{ gap: SP.sm }}>
          <Text style={s.sectionTitle}>Legacy honours</Text>
          {legacy.badges.length === 0 ? <Notice text="Your first collected summit earns your first honour." />
            : legacy.badges.map(b => (
              <View key={b.id} style={s.badge} testID={`legacy-badge-${b.id}`}>
                <Award size={18} color={t.accent} />
                <View style={{ flex: 1 }}><Text style={s.cellName}>{b.title}</Text><Text style={s.cellMeta}>{b.description}</Text></View>
              </View>
            ))}
        </Section>
      </View>
    );
  }

  return (
    <View style={s.screen} testID="mountain-legacy-screen">
      <View style={[s.headerBar, { paddingTop: topPad }]}>
        <Header title={title} onBack={back} backTestID="legacy-back" />
      </View>
      <ScrollView key={mode.kind} contentInsetAdjustmentBehavior="never" automaticallyAdjustContentInsets={false}
        contentContainerStyle={{ paddingHorizontal: BASECAMP.gutter, paddingTop: SP.md, paddingBottom: botPad }}
        keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets keyboardDismissMode="interactive" showsVerticalScrollIndicator={false}>
        <LegacyPhotoProvider value={legacy.photoUri}>{body}</LegacyPhotoProvider>
      </ScrollView>
    </View>
  );
}

function Stat({ s, value, label, testID }: { s: ReturnType<typeof makeStyles>; value: string; label: string; testID?: string }) {
  return (
    <View style={{ flex: 1, minWidth: 0 }} testID={testID}>
      <Text style={[s.statValue, Platform.OS === "web" && value.length > 5 && { fontSize: 16 }]}
        numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{value}</Text>
      <Text style={s.statLabel} numberOfLines={2}>{label}</Text>
    </View>
  );
}

function Filters({ filters, setFilters, peaks, years }: {
  filters: PeakFilters; setFilters: (f: PeakFilters) => void; peaks: LegacyPeak[]; years: string[];
}) {
  const t = useLegacyTheme();
  const s = useMemo(() => makeStyles(t), [t]);
  const countries = uniqueValues(peaks.map(p => p.country));
  const regions = uniqueValues(peaks.filter(p => !filters.country || p.country === filters.country).map(p => p.region));
  const any = filters.country || filters.region || filters.minElevation !== null || filters.year;
  const row = (items: React.ReactNode) => <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: SP.sm }}>{items}</ScrollView>;
  return (
    <View style={{ gap: SP.sm }} testID="legacy-filters">
      {countries.length > 1 ? row(countries.map(v => <Chip key={v} label={v} on={filters.country === v} onPress={() => setFilters({ ...filters, country: filters.country === v ? null : v, region: null })} />)) : null}
      {regions.length > 1 ? row(regions.map(v => <Chip key={v} label={v} on={filters.region === v} onPress={() => setFilters({ ...filters, region: filters.region === v ? null : v })} />)) : null}
      {row([
        ...[600, 900, 1000, 3000].map(h => <Chip key={h} label={`${h.toLocaleString("en-GB")} m+`} on={filters.minElevation === h} onPress={() => setFilters({ ...filters, minElevation: filters.minElevation === h ? null : h })} />),
        ...years.map(y => <Chip key={y} label={y} on={filters.year === y} onPress={() => setFilters({ ...filters, year: filters.year === y ? null : y })} />),
      ])}
      {any ? <Pressable onPress={() => setFilters(EMPTY_FILTERS)} accessibilityRole="button" style={{ alignSelf: "flex-start", minHeight: 44, justifyContent: "center" }}><Text style={s.clear}>Clear filters</Text></Pressable> : null}
    </View>
  );
}

const makeStyles = (t: LegacyTheme) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: t.bg },
  headerBar: { backgroundColor: t.bg, borderBottomWidth: 1, borderBottomColor: t.hairline, paddingBottom: SP.xs, zIndex: 2 },
  hero: { borderRadius: 22, overflow: "hidden", padding: SP.xl, borderWidth: 1, borderColor: t.border, backgroundColor: t.panel },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 1 },
  sources: { flexDirection: "row", flexWrap: "wrap", columnGap: SP.lg, rowGap: 4, marginTop: SP.md },
  sourceItem: { fontFamily: "Inter_600SemiBold", fontSize: 13, lineHeight: 18, color: t.text },
  sourceKey: { fontFamily: "Inter_400Regular", color: t.textDim },
  photoName: { ...TYPE.bodyBold, color: t.onPhoto, textShadowColor: "rgba(0,0,0,0.6)", textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } },
  photoMeta: { ...TYPE.smallBold, color: t.onPhotoMuted, marginTop: 2, textShadowColor: "rgba(0,0,0,0.6)", textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } },
  ridge: { position: "absolute", width: 300, height: 300, borderRadius: 30, transform: [{ rotate: "45deg" }] },
  heroTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: SP.sm },
  eyebrow: { fontSize: 13, lineHeight: 18, fontFamily: "Inter_700Bold", color: t.textDim, letterSpacing: 1.6, flexShrink: 1 },
  heroFigure: { fontFamily: "Inter_700Bold", fontSize: 52, lineHeight: 60, letterSpacing: -1.5, color: t.text, marginTop: SP.lg },
  heroM: { fontSize: 26, letterSpacing: -0.5, color: t.text },
  track: { height: 6, borderRadius: 3, backgroundColor: t.border, overflow: "hidden" },
  fill: { height: 6, borderRadius: 3, backgroundColor: t.accent },
  heroUnit: { ...TYPE.body, color: t.textDim, marginTop: 2 },
  statRow: { flexDirection: "row", gap: SP.md, marginTop: SP.xl, paddingTop: SP.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.hairline },
  statValue: { fontFamily: "Inter_700Bold", fontSize: 20, lineHeight: 26, color: t.text },
  statLabel: { ...TYPE.small, color: t.textDim, marginTop: 2 },
  footnote: { ...TYPE.caption, color: t.textDim, lineHeight: 16, marginTop: SP.sm },
  ctaRow: { flexDirection: "row", gap: SP.sm },
  cta: { flex: 1, minHeight: 52, borderRadius: 10, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, backgroundColor: t.panelSub, borderWidth: 1, borderColor: t.border },
  ctaMain: { backgroundColor: t.accent, borderColor: t.accent },
  ctaText: { ...TYPE.bodyBold, color: t.text },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: SP.sm },
  cell: { width: "48.5%", borderRadius: 10, overflow: "hidden" },
  cellText: { position: "absolute", left: 6, right: 6, bottom: 6, backgroundColor: t.photoLabelSurface, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 4 },
  cellName: { ...TYPE.bodyBold, color: t.text },
  cellMeta: { ...TYPE.small, color: t.textMuted, marginTop: 2 },
  tlRow: { flexDirection: "row", gap: SP.md },
  tlRail: { width: 14, alignItems: "center" },
  tlDot: { width: 11, height: 11, borderRadius: 6, backgroundColor: t.accent, marginTop: 3 },
  tlLine: { flex: 1, width: 1.5, backgroundColor: t.accentLine, marginTop: 4 },
  tlDate: { ...TYPE.eyebrow, color: t.accentText, fontSize: 11, lineHeight: 15 },
  sectionTitle: { fontSize: 13, lineHeight: 18, fontFamily: "Inter_700Bold", letterSpacing: 1.4, textTransform: "uppercase", color: t.textDim },
  colRow: { flexDirection: "row", alignItems: "center", gap: SP.sm, minHeight: 32 },
  colValue: { ...TYPE.smallBold, color: t.accentText },
  colTotal: { ...TYPE.small, color: t.textDim },
  badge: { flexDirection: "row", gap: SP.md, alignItems: "center", padding: SP.md, borderRadius: 10, backgroundColor: t.panelSub, borderWidth: 1, borderColor: t.border },
  clear: { ...TYPE.smallBold, color: t.accentText },
});
