import React, { useEffect, useRef, useState } from "react";
import { Platform, ScrollView, Text, View } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useAuth } from "@clerk/expo";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Crypto from "expo-crypto";
import { normalisePeakId, type LegacyPeak } from "@workspace/mountain-legacy";
import { SummitSearch } from "@/components/legacy/SummitSearch";
import { FirstSummitMilestone } from "@/components/legacy/FirstSummitMilestone";
import { Header, LButton, Notice, SkeletonBlock, useLegacyTheme } from "@/components/legacy/LegacyParts";
import { useMountainLegacy } from "@/hooks/useMountainLegacy";
import { SP, TYPE } from "@/constants/tokens";
import { summitPickerPlace } from "@/utils/summitPickerPresentation";
import { consumePendingOnboardingIntent } from "@/utils/onboardingContinuation";
import { firstSummitSyncNotice, hasPriorSummitHistory, recordFirstSummitMilestone } from "@/utils/firstSummitMilestone";
import {
  claimPendingSummits, clearPendingSummits, markPendingSummitsSaved, pendingSummitOutings,
  readPendingSummits, visiblePendingSummits, writePendingSelection, type PendingSummits,
} from "@/utils/pendingSummits";

export default function AddSummits() {
  const { userId, isLoaded, isSignedIn } = useAuth();
  // Unmount all private UI and fence late callbacks when the owner changes.
  return <SummitSelection key={!isLoaded ? "loading" : userId ?? "visitor"}
    owner={isLoaded && isSignedIn && userId ? userId : null} authReady={isLoaded} />;
}
export function SummitSelection({ owner, authReady }: { owner: string | null; authReady: boolean }) {
  const t = useLegacyTheme();
  const insets = useSafeAreaInsets();
  const { review } = useLocalSearchParams<{ review?: string }>();
  const legacy = useMountainLegacy();
  const [draft, setDraft] = useState<PendingSummits | null>(null);
  const [ready, setReady] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [reviewing, setReviewing] = useState(review === "1");
  const [searchText, setSearchText] = useState("");
  const [firstMilestone, setFirstMilestone] = useState<LegacyPeak[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const alive = useRef(true);
  const draftRef = useRef(draft); draftRef.current = draft;
  useEffect(() => {
    alive.current = true;
    if (authReady) void (async () => {
      try {
        const raw = await readPendingSummits(AsyncStorage);
        const visible = visiblePendingSummits(raw, owner);
        const next = owner && visible ? await claimPendingSummits(AsyncStorage, owner) : visible;
        if (alive.current) { setDraft(next); setBlocked(!!raw && !visible); setReady(true); }
      } catch { if (alive.current) { setError("Your selection could not be opened. Try reopening this screen."); setReady(true); } }
    })();
    return () => { alive.current = false; };
  }, [owner, authReady]);
  async function toggle(peak: LegacyPeak) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError(null);
    const current = draftRef.current?.entries.map(e => e.peak) ?? [];
    const id = normalisePeakId(peak.id);
    const peaks = current.some(p => normalisePeakId(p.id) === id)
      ? current.filter(p => normalisePeakId(p.id) !== id) : [...current, peak];
    try {
      const next = await writePendingSelection(AsyncStorage, peaks, owner, Crypto.randomUUID);
      if (alive.current) { draftRef.current = next; setDraft(next); if (!next.entries.length) setReviewing(false); }
    } catch (e) { if (alive.current) setError(e instanceof Error ? e.message : "Your selection could not be kept. Try again."); }
    finally { lock.current = false; if (alive.current) setBusy(false); }
  }
  async function startAgain() {
    if (lock.current) return;
    lock.current = true; setBusy(true);
    try {
      await clearPendingSummits(AsyncStorage);
      if (alive.current) { draftRef.current = null; setDraft(null); setFirstMilestone(null); setBlocked(false); setReviewing(false); setError(null); }
    } catch { if (alive.current) setError("Could not clear the selection. Please try again."); }
    finally { lock.current = false; if (alive.current) setBusy(false); }
  }
  async function chooseNextSummit() {
    if (lock.current) return;
    lock.current = true; setBusy(true);
    try {
      await clearPendingSummits(AsyncStorage);
      await consumePendingOnboardingIntent(AsyncStorage).catch(() => {});
      if (alive.current) {
        draftRef.current = null; setDraft(null); setFirstMilestone(null); setReviewing(false); setError(null);
        router.replace("/(tabs)/explore" as never);
      }
    } catch { if (alive.current) setError("Could not open the summit catalogue. Please try again."); }
    finally { lock.current = false; if (alive.current) setBusy(false); }
  }
  async function save() {
    if (!owner || !draft || lock.current || !legacy.ready) return;
    lock.current = true; setBusy(true); setError(null);
    try {
      const claimed = await claimPendingSummits(AsyncStorage, owner);
      if (!alive.current) return;
      if (!claimed || claimed.id !== draft.id) throw new Error("Your selection expired or changed. Choose your summits again; check your history if a previous save was interrupted.");
      const hadPriorHistory = hasPriorSummitHistory(legacy.outings, legacy.gps);
      const addedOutings = !claimed.saved
        ? pendingSummitOutings(claimed, owner).filter(o => !legacy.outings.some(existing => existing.id === o.id))
        : [];
      if (addedOutings.length) {
        // Stable IDs survive cancel, relaunch, write/ack failure and repeated taps.
        // Already staged/synced records are not rewritten, resurrected or doubled.
        await legacy.saveMany(addedOutings);
        if (!alive.current) return;
      }
      const saved = await markPendingSummitsSaved(AsyncStorage, claimed.id, owner);
      if (!alive.current) return;
      if (!hadPriorHistory && addedOutings.length > 0) {
        const addedPeaks = addedOutings.flatMap(o => o.peaks);
        const milestone = await recordFirstSummitMilestone(
          AsyncStorage,
          owner,
          addedPeaks,
          addedOutings.map(o => o.id),
        );
        if (alive.current && milestone) setFirstMilestone(addedPeaks);
      }
      if (alive.current) setDraft(saved);
    } catch (e) { if (alive.current) setError(e instanceof Error ? e.message : "Not saved. Your selection is kept; try again."); }
    finally { lock.current = false; if (alive.current) setBusy(false); }
  }
  const peaks = draft?.entries.map(e => e.peak) ?? [];
  const savedOutings = draft?.saved ? legacy.outings.filter(o => draft.entries.some(e => e.outingId === o.id) && !o.deleted) : [];
  const savedCount = savedOutings.reduce((n, o) => n + o.peaks.length, 0);
  const collected = new Set(legacy.stats.peaks.map(p => normalisePeakId(p.id)));
  return <View style={{ flex: 1, backgroundColor: t.bg }}>
    <View style={{ paddingTop: Platform.OS === "web" ? 18 : insets.top + 8, paddingHorizontal: SP.lg }}>
      <Header title={firstMilestone ? "Summit logged" : draft?.saved ? "Your saved summits" : reviewing ? "Review your summits" : "Add a summit I've climbed"}
        onBack={() => {
          if (reviewing && !draft?.saved) setReviewing(false);
          else if (firstMilestone) {
            void clearPendingSummits(AsyncStorage).catch(() => {});
            setFirstMilestone(null);
            if (router.canGoBack()) router.back();
            else router.replace("/mountain-legacy" as never);
          }
          else if (router.canGoBack()) router.back();
          else router.replace((owner ? "/mountain-legacy" : "/") as never);
        }} />
    </View>
    <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets
      contentContainerStyle={{ padding: SP.lg, gap: SP.md, paddingBottom: 32 }}>
      {!ready ? <SkeletonBlock height={100} /> : blocked ? <>
        <Notice text="A previous selection belongs to another account. Its summits are not shown here." />
        <LButton label="Start my own selection" disabled={busy} onPress={() => void startAgain()} />
      </> : draft?.saved && firstMilestone ? (
        <FirstSummitMilestone
          peaks={firstMilestone}
          syncStatus={legacy.syncStatus}
          busy={busy}
          onAddAnother={() => void startAgain()}
          onChooseNext={() => void chooseNextSummit()}
        />
      ) : draft?.saved ? <>
        <Text accessibilityRole="header" style={{ ...TYPE.title, color: t.text }}>
          {legacy.ready ? `${savedCount} ${savedCount === 1 ? "summit visit" : "summit visits"} saved` : "Opening your saved visits…"}
        </Text>
        <Text style={{ ...TYPE.body, color: t.textMuted }}>Personal history, not GPS-verified ascent. Date and ascent remain unknown.</Text>
        <Text style={{ ...TYPE.body, color: t.textMuted }}>{firstSummitSyncNotice(legacy.syncStatus)}</Text>
        {legacy.ready && legacy.badges.length > 0 ? <View style={{ gap: SP.sm }}>
          <Text style={{ ...TYPE.heading, color: t.text }}>Your personal milestones</Text>
          {legacy.badges.slice(0, 3).map(badge => <Text key={badge.id} style={{ ...TYPE.body, color: t.text }}>{badge.title}</Text>)}
        </View> : null}
        <LButton label="View my mountain history" onPress={() => router.replace("/mountain-legacy")} />
        <LButton variant="secondary" label="Add another visit" onPress={() => void startAgain()} disabled={busy} />
        <LButton variant="secondary" label="Continue to my starting point" onPress={() => router.replace("/welcome-mountains")} />
      </> : <>
        <Text style={{ ...TYPE.body, color: t.textMuted }}>Choose one or several summits. No dates, ascent, location or subscription needed.</Text>
        {reviewing ? <>
          <Text accessibilityRole="header" style={{ ...TYPE.heading, color: t.text }}>Selected, not saved</Text>
          {peaks.map(p => <View key={p.id} style={{ gap: SP.sm }}>
            <Text style={{ ...TYPE.body, color: t.text }}>{p.name}{summitPickerPlace(p) ? ` · ${summitPickerPlace(p)}` : ""}</Text>
            <LButton compact variant="quiet" label={`Remove ${p.name}`} disabled={busy} onPress={() => void toggle(p)} />
          </View>)}
          <LButton variant="secondary" label="Change selection" onPress={() => setReviewing(false)} disabled={busy} />
          {owner ? <Text style={{ ...TYPE.body, color: t.textMuted }}>Save to your currently signed-in account. Each summit becomes a separate personal visit, with date and ascent unknown. For one multi-summit hike, use detailed logging in your history.</Text> :
            <Text style={{ ...TYPE.body, color: t.textMuted }}>Create a free account or sign in to save {peaks.length === 1 ? peaks[0]?.name : `these ${peaks.length} summits`}. Your selection stays on this device for up to 24 hours.</Text>}
          {owner && !legacy.ready ? <>
            <Notice text={legacy.error ? "Your private history could not be opened. Your selection is kept." : "Opening your private history before saving…"} />
            {legacy.error ? <LButton variant="secondary" label="Try opening my history again" onPress={() => void legacy.refresh()} /> : null}
          </> : null}
        </> : <SummitSearch compact initialQuery={searchText} onQueryChange={setSearchText} selected={peaks} onToggle={p => void toggle(p)} collectedIds={collected} disabled={busy} testID="visitor-summit-search" />}
        <LButton variant="quiet" label={peaks.length ? "Choose a different starting point" : "No previous climbs? Choose where to start"} disabled={busy} onPress={() => router.push({ pathname: "/onboarding", params: { start: "intent" } })} />
      </>}
      {!!error && <Text accessibilityRole="alert" style={{ ...TYPE.body, color: t.warning }}>{error}</Text>}
    </ScrollView>
    {ready && !blocked && reviewing && !draft?.saved && <View style={{ padding: SP.md, paddingBottom: Math.max(insets.bottom, SP.md), gap: SP.sm, borderTopWidth: 1, borderColor: t.border }}>
      {owner ? <LButton label={busy ? "Saving…" : `Save ${peaks.length} ${peaks.length === 1 ? "summit" : "summits"} to my history`}
        disabled={busy || !peaks.length || !legacy.ready} onPress={() => void save()} /> : <>
        <LButton label="Create a free account to save" disabled={busy || !peaks.length}
          onPress={() => router.push({ pathname: "/(auth)/sign-up", params: { returnTo: "summit-selection" } })} />
        <LButton label="Sign in to save" variant="secondary" disabled={busy || !peaks.length}
          onPress={() => router.push({ pathname: "/(auth)/sign-in", params: { returnTo: "summit-selection" } })} />
      </>}
    </View>}
    {ready && !blocked && !reviewing && !draft?.saved && <View style={{ padding: SP.md, paddingBottom: Math.max(insets.bottom, SP.md), gap: SP.sm, borderTopWidth: 1, borderColor: t.border }}>
      <Text accessibilityLiveRegion="polite" style={{ ...TYPE.body, color: t.text }}>{peaks.length} selected · not saved{peaks.length ? ` — ${peaks.map(p => p.name).join(", ")}` : ""}</Text>
      <LButton label={peaks.length ? `Review ${peaks.length} selected ${peaks.length === 1 ? "summit" : "summits"}` : "Select a summit to continue"}
        disabled={busy || !peaks.length} onPress={() => setReviewing(true)} />
    </View>}
  </View>;
}
