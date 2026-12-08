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
import { useAuth, useUser } from "@clerk/expo";
import { Lock, Settings } from "lucide-react-native";
import { getSearchLegacySummitsQueryKey, useSearchLegacySummits } from "@workspace/api-client-react";
import { normalisePeakId, type LegacyOuting, type LegacyPeak, type LegacyBadge } from "@workspace/mountain-legacy";
import { BASECAMP, SP, TYPE } from "@/constants/tokens";
import type { LegacyTheme } from "@/components/legacy/LegacyParts";
import { prepareUsageAction, useScreenView } from "@/lib/analytics";
import { useMountainLegacy } from "@/hooks/useMountainLegacy";
import { publicDisplayName } from "@/utils/publicDisplayName";
import {
  ascentTimeline, badgesEarnedBy, EMPTY_FILTERS, filterPeaks,
  peakFromCatalogue, readCollectionTotal, uniqueValues, yearsByPeak, type PeakFilters,
} from "@/components/legacy/legacyModel";
import { Chip, EmptyState, Header, LButton, SkeletonBlock, useLegacyTheme } from "@/components/legacy/LegacyParts";
import { AscentForm } from "@/components/legacy/AscentForm";
import { LegacyLeaderboard, QuickAdd } from "@/components/legacy/LegacySections";
import { Celebration, SummitDetail } from "@/components/legacy/SummitDetail";
import { FirstSummitMilestone } from "@/components/legacy/FirstSummitMilestone";
import { ConflictResolver, LegacyPhotoProvider, PhotoStorage, RecordingChecks } from "@/components/legacy/LegacySync";
import { purgeLegacyPhotoCache } from "@/components/legacy/legacyPhotoSync";
import { LegacyCollections, LegacyDashboard, type LegacyView } from "@/components/legacy/LegacyDashboard";
import { useLegacyExitGuard } from "@/hooks/useLegacyExitGuard";
import { useApp } from "@/context/AppContext";
import { primaryTabTarget } from "@/utils/navigationTargets";
import { legacyMountainTarget } from "@/utils/legacyMountainIntegration";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { consumePendingOnboardingIntent, finishWelcomeJourney } from "@/utils/onboardingContinuation";
import { hasPriorSummitHistory, recordFirstSummitMilestone } from "@/utils/firstSummitMilestone";

type Mode =
  | { kind: "home" }
  | { kind: "quick"; query?: string; peaks?: LegacyPeak[]; collection?: import("@/components/legacy/legacyModel").CollectionCode }
  | { kind: "log"; outing?: LegacyOuting | null; peaks?: LegacyPeak[] }
  | { kind: "detail"; peakId: string; outingId?: string }
  | { kind: "collections" } | { kind: "leaderboards" } | { kind: "settings" }
  | { kind: "celebrate"; peaks: LegacyPeak[]; badges: LegacyBadge[]; photo?: string | null }
  | { kind: "first-milestone"; peaks: LegacyPeak[]; hasDetails?: boolean };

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
  const { isSignedIn, userId } = useAuth();
  /* Fences async completions (saves, pickers) to the owner that started them. */
  const ownerRef = useRef(userId ?? null);
  ownerRef.current = userId ?? null;
  useEffect(() => {
    ownerRef.current = userId ?? null;
    return () => { ownerRef.current = null; };
  }, [userId]);
  const stillOwner = () => ownerRef.current === ownerId && !!ownerId;
  const { user } = useUser();
  const { summitId, name, action, welcome } = useLocalSearchParams<{ summitId?: string; name?: string; action?: string; welcome?: string }>();
  const fromWelcome = welcome === "1";
  const { shellMode, activeExpedition, setShellMode } = useApp();
  const legacy = useMountainLegacy();
  const [mode, setMode] = useState<Mode>(action === "quick" ? { kind: "quick" } : { kind: "home" });
  const [view, setView] = useState<LegacyView>("gallery");
  const [dirty, setDirty] = useState(false);
  const welcomeHistorySaved = useRef(false);
  const [mountainLinkError, setMountainLinkError] = useState<string | null>(null);
  const changeMode = (next: Mode) => { setDirty(false); setMode(next); };
  const { requestLeave } = useLegacyExitGuard(dirty, mode.kind !== "home", () => changeMode({ kind: "home" }));
  useEffect(() => { if (action === "quick") { setDirty(false); setMode({ kind: "quick" }); } }, [action]);
  const [filters, setFilters] = useState<PeakFilters>(EMPTY_FILTERS);
  const openSharedMountain = (id: string, outingId?: string) => {
    const peak = legacy.stats.peaks.find(p => normalisePeakId(p.id) === normalisePeakId(id));
    const target = peak && legacyMountainTarget(peak);
    if (target) {
      setMountainLinkError(null);
      router.push({ ...target, params: { ...target.params, ...(outingId ? { legacyOutingId: outingId } : {}) } });
    } else if (outingId) {
      changeMode({ kind: "detail", peakId: normalisePeakId(id), outingId });
    } else {
      setMountainLinkError("This older entry has no verified mountain link. Your outing history is still available in History.");
    }
  };
  const t = useLegacyTheme();
  const s = useMemo(() => makeStyles(t), [t]);

  const collectedIds = useMemo(() => new Set(legacy.stats.peaks.map(p => normalisePeakId(p.id))), [legacy.stats.peaks]);
  const timeline = useMemo(() => ascentTimeline(legacy.outings, legacy.gps), [legacy.outings, legacy.gps]);
  const years = useMemo(() => yearsByPeak(timeline), [timeline]);
  const shownPeaks = useMemo(
    () => filterPeaks(legacy.stats.peaks, filters, years).sort((a, b) => (b.elevationM ?? -1) - (a.elevationM ?? -1)),
    [legacy.stats.peaks, filters, years],
  );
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
    const completeHistory = fromWelcome && !welcomeHistorySaved.current ? prepareUsageAction("history_completed") : null;
    const isNew = !legacy.outings.some(o => o.id === outing.id);
    const hadPriorHistory = hasPriorSummitHistory(legacy.outings, legacy.gps);
    const badges = badgesEarnedBy(legacy.outings, [outing], legacy.gps);
    await legacy.save(outing);
    if (!stillOwner()) return;
    if (fromWelcome) welcomeHistorySaved.current = true;
    void completeHistory?.();
    if (isNew && !hadPriorHistory) {
      const milestone = await recordFirstSummitMilestone(AsyncStorage, ownerId, outing.peaks, [outing.id]);
      if (!stillOwner()) return;
      if (milestone) {
        const hasDetails = outing.date.precision !== "unknown" || outing.gain.source !== "unknown" || !!outing.route || !!outing.notes;
        changeMode({ kind: "first-milestone", peaks: outing.peaks, hasDetails });
        return;
      }
    }
    changeMode(isNew ? { kind: "celebrate", peaks: outing.peaks, badges, photo: outing.photos[0] ?? null } : { kind: "detail", peakId: normalisePeakId(outing.peaks[0].id), outingId: outing.id });
  }
  async function saveMany(outings: LegacyOuting[]) {
    const completeHistory = fromWelcome && !welcomeHistorySaved.current ? prepareUsageAction("history_completed") : null;
    const hadPriorHistory = hasPriorSummitHistory(legacy.outings, legacy.gps);
    const badges = badgesEarnedBy(legacy.outings, outings, legacy.gps);
    await legacy.saveMany(outings);
    if (!stillOwner()) return;
    if (fromWelcome) welcomeHistorySaved.current = true;
    void completeHistory?.();
    const addedPeaks = outings.flatMap(o => o.peaks);
    if (!hadPriorHistory && addedPeaks.length > 0) {
      const milestone = await recordFirstSummitMilestone(AsyncStorage, ownerId, addedPeaks, outings.map(o => o.id));
      if (!stillOwner()) return;
      if (milestone) {
        changeMode({ kind: "first-milestone", peaks: addedPeaks, hasDetails: false });
        return;
      }
    }
    changeMode({ kind: "celebrate", peaks: addedPeaks, badges });
  }

  const [welcomeError, setWelcomeError] = useState<string | null>(null);
  const finishWelcome = async () => {
    if (!stillOwner()) return;
    const complete = !welcomeHistorySaved.current ? prepareUsageAction("history_skipped") : null;
    try {
      await finishWelcomeJourney(AsyncStorage, { setShellMode, current: stillOwner,
        navigateToDestination: route => router.replace(route as never) });
      void complete?.();
    } catch { if (stillOwner()) setWelcomeError("Your starting point could not be opened. Try again; your summits are saved."); }
  };
  const chooseNextSummit = async () => {
    if (!stillOwner()) return;
    await consumePendingOnboardingIntent(AsyncStorage).catch(() => {});
    if (stillOwner()) router.replace("/(tabs)/explore" as never);
  };
  const back = () => requestLeave(() => mode.kind === "first-milestone" ? changeMode({ kind: "home" }) : fromWelcome ? finishWelcome() : mode.kind === "home" ? router.back() : changeMode({ kind: "home" }));
  const title = { home: "Mountain legacy", quick: "Add previous summits", log: mode.kind === "log" && mode.outing ? "Edit ascent" : "Log an ascent", detail: mode.kind === "detail" && mode.outingId ? "Outing details" : "Summit", celebrate: "Collected", "first-milestone": "Summit logged", collections: "Collections", leaderboards: "Leaderboards", settings: "Legacy settings" }[mode.kind];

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
    body = <QuickAdd collectedIds={collectedIds} initialQuery={mode.query} initialPeaks={mode.peaks} initialCollection={mode.collection}
      onSaveMany={saveMany} onCancel={back} onDirtyChange={setDirty}
      onDetails={peaks => changeMode({ kind: "log", peaks })} />;
  } else if (mode.kind === "log") {
    body = <AscentForm initial={mode.outing} initialPeaks={mode.peaks} outings={legacy.outings} gps={legacy.gps} ownerId={userId}
      collectedIds={collectedIds} onSave={saveOne} onCancel={() => changeMode({ kind: "home" })} onDirtyChange={setDirty} loadRoutes={legacy.routeEstimates} />;
  } else if (mode.kind === "first-milestone") {
    body = <FirstSummitMilestone
      peaks={mode.peaks}
      hasDetails={mode.hasDetails}
      syncStatus={legacy.syncStatus}
      onAddAnother={() => changeMode({ kind: "quick" })}
      onChooseNext={() => void chooseNextSummit()}
    />;
  } else if (mode.kind === "celebrate") {
    body = <View style={{ gap: SP.md }}>
      <Celebration peaks={mode.peaks} badges={mode.badges} totalSummits={legacy.stats.uniqueSummits} photo={mode.photo} onDone={() => changeMode({ kind: "home" })} />
      {fromWelcome && <Text style={{ ...TYPE.body, color: t.textMuted }}>
        Personal collection · based on the climbs you entered. Dates and ascent stay unknown unless supplied.
        {" "}{legacy.syncStatus === "synced" ? "Synced to your account." : "Saved on this device; check Mountain Legacy for sync status."}
        {" "}This is not GPS verification, leaderboard credit or progress up a virtual objective.
      </Text>}
      {fromWelcome && <LButton label="Continue to my starting point" onPress={finishWelcome} />}
    </View>;
  } else if (mode.kind === "detail") {
    const peak = legacy.stats.peaks.find(p => normalisePeakId(p.id) === mode.peakId);
    body = peak ? <SummitDetail embedded peak={peak} outingId={mode.outingId} outings={legacy.outings} gps={legacy.gps}
      onEdit={o => changeMode({ kind: "log", outing: o })} onRemove={legacy.remove} onMerge={legacy.merge} onLinkGps={legacy.linkGps} />
      : <EmptyState title="This summit is no longer in your legacy" action="Back" onAction={() => setMode({ kind: "home" })} />;
  } else if (mode.kind === "collections") {
    body = <LegacyCollections peaks={legacy.stats.peaks} totals={totals} onOpen={collection => changeMode({ kind: "quick", collection })} />;
  } else if (mode.kind === "leaderboards") {
    body = <LegacyLeaderboard ownerId={userId} defaultName={publicDisplayName(user)} />;
  } else if (mode.kind === "settings") {
    body = <View style={{ gap: SP.lg }}>
      <PhotoStorage load={legacy.loadInventory} onDelete={legacy.deleteServerPhoto} backlog={legacy.photoBacklog} pending={legacy.pendingUploads} onDiscardPending={legacy.discardPendingUpload} />
      <RecordingChecks gps={legacy.gps} onVerify={legacy.verifyRecording} />
      <LButton variant="secondary" label="View Elevation Bank" onPress={() => router.push("/elevation-history")} />
    </View>;
  } else {
    body = <View style={{ gap: SP.md }}>
      {mountainLinkError ? <Text accessibilityRole="alert" style={{ color: t.warning }}>{mountainLinkError}</Text> : null}
      {legacy.conflicts.length ? <ConflictResolver conflicts={legacy.conflicts} onResolve={legacy.resolveConflict} /> : null}
      <LegacyDashboard legacy={legacy} shownPeaks={shownPeaks} timeline={timeline} view={view} setView={setView}
        filtersActive={!!(filters.country || filters.region || filters.minElevation !== null || filters.year)}
        filterControls={<Filters filters={filters} setFilters={setFilters} peaks={legacy.stats.peaks} years={uniqueValues([...years.values()].flatMap(v => [...v])).reverse()} />}
        onAdd={() => changeMode({ kind: "quick" })} onCollections={() => changeMode({ kind: "collections" })}
        onAwards={() => router.push({ pathname: primaryTabTarget("you", shellMode, activeExpedition?.id) as never, params: { scrollTo: "achievements" } })}
        onLeaderboards={() => changeMode({ kind: "leaderboards" })}
        onDetail={id => openSharedMountain(id)}
        onOuting={a => openSharedMountain(a.peaks[0].id, a.outingId)} />
    </View>;
  }

  return (
    <View style={s.screen} testID="mountain-legacy-screen">
      <View style={[s.headerBar, { paddingTop: topPad }]}>
        <Header title={title} onBack={back} backTestID="legacy-back"
          action={mode.kind === "home" ? <Pressable accessibilityRole="button" accessibilityLabel="Legacy settings" testID="legacy-settings"
            onPress={() => changeMode({ kind: "settings" })} style={{ minHeight: 44, minWidth: 44, alignItems: "center", justifyContent: "center" }}><Settings size={20} color={t.accentText} /></Pressable> : undefined} />
      </View>
      {!!welcomeError && <Text accessibilityRole="alert" style={{ ...TYPE.body, color: t.warning, padding: SP.md }}>{welcomeError}</Text>}
      {mode.kind === "quick" && isSignedIn && legacy.ready ? <LegacyPhotoProvider value={legacy.photoUri}>{body}</LegacyPhotoProvider> :
      <ScrollView key={mode.kind} contentInsetAdjustmentBehavior="never" automaticallyAdjustContentInsets={false}
        contentContainerStyle={{ paddingHorizontal: BASECAMP.gutter, paddingTop: SP.md, paddingBottom: botPad }}
        keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets keyboardDismissMode="interactive" showsVerticalScrollIndicator={false}>
        <LegacyPhotoProvider value={legacy.photoUri}>{body}</LegacyPhotoProvider>
      </ScrollView>
      }
      {fromWelcome && mode.kind === "home" && isSignedIn && <View style={{ padding: SP.md, paddingBottom: insets.bottom + SP.md }}>
        <LButton label="Continue to my starting point" onPress={() => requestLeave(finishWelcome)} />
      </View>}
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
  grid: { flexDirection: "row", flexWrap: "wrap", gap: SP.sm },
  cell: { width: "48.5%", borderRadius: 10, overflow: "hidden" },
  clear: { ...TYPE.smallBold, color: t.accentText },
});
