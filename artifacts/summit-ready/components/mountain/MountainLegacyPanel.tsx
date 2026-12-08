/**
 * MountainLegacyPanel — the owner's private history for one canonical summit,
 * shown inline on the existing /mountain page.
 *
 * Reuses the existing Legacy hook, photo provider, SummitDetail and AscentForm.
 * No new storage, fetch or auth layer. The parent mounts it keyed by
 * userId + canonical id only after the server canonical lookup succeeds.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View,
} from "react-native";
import { router } from "expo-router";
import { useAuth } from "@clerk/expo";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Crypto from "expo-crypto";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Check, ChevronDown, ChevronUp, Lock, Plus, X } from "lucide-react-native";
import { normalisePeakId, type LegacyOuting, type LegacyPeak } from "@workspace/mountain-legacy";
import { EXPLORE, HIT, LEGACY_PROFILE as C, SP, TYPE } from "@/constants/tokens";
import { useMountainLegacy } from "@/hooks/useMountainLegacy";
import { LegacyPhotoProvider } from "@/components/legacy/LegacySync";
import { SummitDetail } from "@/components/legacy/SummitDetail";
import { AscentForm } from "@/components/legacy/AscentForm";
import { FirstSummitMilestone } from "@/components/legacy/FirstSummitMilestone";
import { ascentTimeline, formatLegacyDate } from "@/components/legacy/legacyModel";
import { canonicalSummitId, newMountainVisit } from "@/utils/legacyMountainIntegration";
import { hasPriorSummitHistory, recordFirstSummitMilestone } from "@/utils/firstSummitMilestone";

export interface MountainLegacyPanelProps {
  peak: LegacyPeak;
  /** Arriving from Legacy history: expand and show this exact outing. */
  initialOutingId?: string;
}

type Sheet =
  | { kind: "quick"; visitId: string; createdAt: string }
  | { kind: "form"; outing: LegacyOuting | null }
  | { kind: "milestone"; peaks: LegacyPeak[]; hasDetails: boolean };

/** Presentation only: persistence/owner authorization remains in the panel. */
export function QuickMountainVisitContent({ peak, saving, error, onConfirm, onDetails }: {
  peak: LegacyPeak; saving: boolean; error: string | null; onConfirm: () => void; onDetails: () => void;
}) {
  return <View style={{ gap: SP.md }}>
    <View style={s.selected}>
      <Check size={13} color={C.accentInk} strokeWidth={3} />
      <Text style={s.selectedText} numberOfLines={2}>{peak.name}</Text>
    </View>
    <Text style={s.body}>Save a private visit with date and ascent unknown. Add them now or later.</Text>
    {error ? <Text style={s.error} accessibilityLiveRegion="assertive">{error}</Text> : null}
    <Pressable onPress={onConfirm} disabled={saving} accessibilityRole="button"
      accessibilityState={{ disabled: saving, busy: saving }}
      accessibilityLabel={error ? "Try saving again" : "Save summit"}
      style={[s.primary, saving && s.disabled]} testID="legacy-confirm">
      <Check size={16} color={C.accentInk} strokeWidth={3} />
      <Text style={s.primaryText}>{saving ? "Saving…" : error ? "Try again" : "Save summit"}</Text>
    </Pressable>
    <Pressable onPress={onDetails} disabled={saving} accessibilityRole="button"
      style={s.toggle} testID="legacy-add-details">
      <Text style={s.toggleText}>Add date, ascent and more</Text>
      <ChevronDown size={16} color={C.accentText} />
    </Pressable>
  </View>;
}

function confirmDiscard(run: () => void) {
  const title = "Discard this ascent?";
  const body = "Your unsaved details will be lost.";
  if (Platform.OS === "web") { if (window.confirm(`${title}\n\n${body}`)) run(); return; }
  Alert.alert(title, body, [
    { text: "Keep editing", style: "cancel" },
    { text: "Discard", style: "destructive", onPress: run },
  ]);
}

export function MountainLegacyPanel({ peak, initialOutingId }: MountainLegacyPanelProps) {
  const { userId, isLoaded } = useAuth();
  const legacy = useMountainLegacy();
  const insets = useSafeAreaInsets();
  const ownerRef = useRef(userId ?? null);
  ownerRef.current = userId ?? null;

  const pid = canonicalSummitId(peak.id);
  const [expanded, setExpanded] = useState(!!initialOutingId);
  const [outingFilter, setOutingFilter] = useState<string | null>(initialOutingId ?? null);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [sheetOwner, setSheetOwner] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const busy = useRef(false);
  useEffect(() => {
    if (initialOutingId) { setExpanded(true); setOutingFilter(initialOutingId); }
  }, [initialOutingId]);

  // Account change: stop and hide every old-owner action.
  useEffect(() => {
    setSheet(null); setSheetError(null); setDirty(false); setSaving(false); busy.current = false;
  }, [userId]);

  const visits = useMemo(() => !pid ? [] : ascentTimeline(legacy.outings, legacy.gps)
    .filter(a => a.peaks.some(p => normalisePeakId(p.id) === pid)), [legacy.outings, legacy.gps, pid]);
  const statPeak = useMemo(() => legacy.stats.peaks.find(p => normalisePeakId(p.id) === pid) ?? null,
    [legacy.stats.peaks, pid]);
  const collectedIds = useMemo(() => new Set(legacy.stats.peaks.map(p => normalisePeakId(p.id))), [legacy.stats.peaks]);
  const count = visits.length;
  const recent = visits[0];
  const ready = !!userId && legacy.ready && !!pid;

  const openQuick = () => {
    if (!ready || busy.current) return;
    setSheetError(null); setDirty(false);
    setSheetOwner(userId!);
    setSheet({ kind: "quick", visitId: Crypto.randomUUID(), createdAt: new Date().toISOString() });
  };
  const openForm = (outing: LegacyOuting | null) => {
    if (!ready || busy.current) return;
    setSheetError(null); setDirty(false);
    setSheetOwner(userId!);
    setSheet({ kind: "form", outing });
  };
  const close = useCallback(() => {
    busy.current = false; setSaving(false); setSheet(null); setDirty(false); setSheetError(null);
  }, []);
  const requestClose = () => {
    if (busy.current) return;
    if (sheet?.kind === "form" && dirty) confirmDiscard(close); else close();
  };

  const saveRef = useRef(legacy.save);
  saveRef.current = legacy.save;

  async function persist(outing: LegacyOuting) {
    const owner = ownerRef.current;
    if (!owner || owner !== sheetOwner || busy.current) return;
    const isNew = !legacy.outings.some(o => o.id === outing.id);
    const hadPriorHistory = hasPriorSummitHistory(legacy.outings, legacy.gps);
    busy.current = true; setSaving(true); setSheetError(null);
    try {
      await saveRef.current(outing);
      if (ownerRef.current !== owner) return;
      if (isNew && !hadPriorHistory) {
        const milestone = await recordFirstSummitMilestone(AsyncStorage, owner, outing.peaks, [outing.id]);
        if (ownerRef.current !== owner) return;
        if (milestone) {
          const hasDetails = outing.date.precision !== "unknown" || outing.gain.source !== "unknown" || !!outing.route || !!outing.notes;
          busy.current = false; setSaving(false); setDirty(false); setSheetError(null);
          setSheet({ kind: "milestone", peaks: outing.peaks, hasDetails });
          return;
        }
      }
      close();
    } catch (failure) {
      if (ownerRef.current !== owner) return;
      busy.current = false; setSaving(false);
      setSheetError(failure instanceof Error ? failure.message : "This ascent could not be saved. Nothing was lost; try again.");
      throw failure;
    }
  }
  const confirmQuick = () => {
    if (sheet?.kind !== "quick") return;
    let outing: LegacyOuting;
    try { outing = newMountainVisit(statPeak ?? peak, sheet.visitId, sheet.createdAt); }
    catch (e) { setSheetError(e instanceof Error ? e.message : "This summit cannot be saved yet."); return; }
    persist(outing).catch(() => {});
  };

  // ── Signed out ───────────────────────────────────────────────────────────
  if (isLoaded && !userId) {
    return (
      <View style={s.panel} testID="legacy-panel-signed-out">
        <View style={s.headRow}>
          <Lock size={14} color={C.textMuted} />
          <Text style={s.eyebrow}>YOUR PRIVATE HISTORY</Text>
        </View>
        <Text style={s.body}>Sign in to record your ascents of {peak.name}. Your history stays private to your account.</Text>
        <Pressable onPress={() => router.push("/(auth)/sign-in" as any)} accessibilityRole="button"
          accessibilityLabel="Sign in to record your ascents" style={s.secondary} testID="legacy-sign-in">
          <Text style={s.secondaryText}>Sign in</Text>
        </Pressable>
      </View>
    );
  }

  const status = !pid ? "This mountain has no verified summit identity, so it cannot be added to your history."
    : !legacy.ready ? "Loading your private history…"
    : legacy.error;

  const sheetVisible = !!sheet && sheetOwner === userId;

  return (
    <LegacyPhotoProvider value={legacy.photoUri}>
      <View style={s.panel} testID="legacy-panel">
        <View style={s.headRow}>
          <Lock size={12} color={C.textDim} />
          <Text style={s.eyebrow}>YOUR PRIVATE HISTORY</Text>
        </View>

        {ready && count > 0 ? (
          <View style={s.summitedRow} accessible accessibilityRole="text"
            accessibilityLabel={`Summited ${count === 1 ? "once" : `${count} times`}. ${recent?.date.precision !== "unknown" ? `Latest dated visit: ${formatLegacyDate(recent.date)}` : "Dates not recorded"}.`}>
            <View style={s.checkLg}><Check size={14} color={C.accentInk} strokeWidth={3} /></View>
            <View style={{ flex: 1 }}>
              <Text style={s.summited}>Summited</Text>
              <Text style={s.meta}>
                {count === 1 ? "1 visit" : `${count} visits`} · {recent?.date.precision !== "unknown" ? `Latest dated visit ${formatLegacyDate(recent.date)}` : "Date not recorded"}
              </Text>
            </View>
          </View>
        ) : null}

        {status ? <Text style={s.status} accessibilityLiveRegion="polite">{status}</Text> : null}
        {ready && count > 0 ? <Text style={s.meta} accessibilityLiveRegion="polite">
          {legacy.syncStatus === "synced" ? "Synced privately" : legacy.syncStatus === "syncing" ? "Syncing privately…"
            : legacy.syncStatus === "conflict" ? "Saved here · changes need review in Mountain Legacy"
            : "Saved on this device · sync not yet confirmed"}
        </Text> : null}
        {legacy.error ? <Pressable accessibilityRole="button" accessibilityLabel="Retry private history sync"
          testID="legacy-panel-retry" style={s.toggle} onPress={() => void legacy.refresh()}>
          <Text style={s.toggleText}>Retry sync</Text>
        </Pressable> : null}

        {count > 0 ? (
          <Pressable onPress={openQuick} disabled={!ready} accessibilityRole="button"
            accessibilityState={{ disabled: !ready }} accessibilityLabel="Add another ascent"
            style={[s.secondary, !ready && s.disabled]} testID="legacy-add-another">
            <Plus size={15} color={EXPLORE.verified} />
            <Text style={s.secondaryText}>Add another ascent</Text>
          </Pressable>
        ) : (
          <Pressable onPress={openQuick} disabled={!ready} accessibilityRole="button"
            accessibilityState={{ disabled: !ready }} accessibilityLabel="I've climbed this mountain"
            style={[s.primary, !ready && s.disabled]} testID="legacy-climbed">
            <Check size={16} color={C.accentInk} strokeWidth={3} />
            <Text style={s.primaryText}>I've climbed this mountain</Text>
          </Pressable>
        )}

        {ready && count > 0 && statPeak ? (
          <>
            <Pressable onPress={() => setExpanded(v => !v)} accessibilityRole="button"
              accessibilityState={{ expanded }} accessibilityLabel={expanded ? "Hide your visits" : "Show your visits"}
              style={s.toggle} testID="legacy-toggle">
              <Text style={s.toggleText}>{expanded ? "Hide your visits" : "Show your visits"}</Text>
              {expanded ? <ChevronUp size={16} color={C.accentText} /> : <ChevronDown size={16} color={C.accentText} />}
            </Pressable>
            {expanded ? (
              <View style={s.detail}>
                {outingFilter ? (
                  <Pressable onPress={() => setOutingFilter(null)} accessibilityRole="button" style={s.toggle}>
                    <Text style={s.toggleText}>Showing one outing · Show all visits</Text>
                  </Pressable>
                ) : null}
                <SummitDetail embedded peak={statPeak} outingId={outingFilter} outings={legacy.outings} gps={legacy.gps}
                  onEdit={o => openForm(o)} onRemove={legacy.remove} onMerge={legacy.merge} onLinkGps={legacy.linkGps} />
              </View>
            ) : null}
          </>
        ) : null}
      </View>

      <Modal key={userId ?? "none"} visible={sheetVisible} transparent animationType="slide"
        onRequestClose={requestClose} statusBarTranslucent>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={s.backdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={requestClose} accessibilityLabel="Close" accessibilityRole="button" />
          <View style={[s.sheet, { paddingBottom: Math.max(insets.bottom, SP.lg) }]}>
            <View style={s.sheetHead}>
              <Text style={s.sheetTitle} numberOfLines={2}>
                {sheet?.kind === "milestone" ? "Summit logged" : sheet?.kind === "form" && sheet.outing ? "Edit ascent" : peak.name}
              </Text>
              <Pressable onPress={requestClose} hitSlop={HIT.slop} accessibilityRole="button"
                accessibilityLabel="Cancel" style={s.iconBtn} disabled={saving}>
                <X size={18} color={C.textMuted} />
              </Pressable>
            </View>
            <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: SP.md, paddingBottom: SP.md }}>
              {sheet?.kind === "milestone" ? (
                <FirstSummitMilestone
                  peaks={sheet.peaks}
                  hasDetails={sheet.hasDetails}
                  syncStatus={legacy.syncStatus}
                  onAddAnother={() => {
                    close();
                    router.push({ pathname: "/mountain-legacy", params: { action: "quick" } } as never);
                  }}
                  onChooseNext={() => {
                    close();
                    router.replace("/(tabs)/explore" as never);
                  }}
                />
              ) : sheet?.kind === "quick" ? (
                <QuickMountainVisitContent peak={peak} saving={saving} error={sheetError}
                  onConfirm={confirmQuick} onDetails={() => openForm(null)} />
              ) : sheet?.kind === "form" && userId ? (
                <>
                  {sheetError ? <Text style={s.error} accessibilityLiveRegion="assertive">{sheetError}</Text> : null}
                  <AscentForm initial={sheet.outing} initialPeaks={sheet.outing ? undefined : [peak]}
                    ownerId={userId} outings={legacy.outings} gps={legacy.gps} collectedIds={collectedIds}
                    onSave={persist} onCancel={requestClose} onDirtyChange={setDirty} loadRoutes={legacy.routeEstimates} />
                </>
              ) : null}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </LegacyPhotoProvider>
  );
}

const s = StyleSheet.create({
  panel: { gap: SP.md, padding: SP.lg, borderRadius: 12, backgroundColor: C.panel, borderWidth: 1, borderColor: C.border },
  headRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  eyebrow: { ...TYPE.eyebrow, color: C.textMuted },
  body: { ...TYPE.small, color: C.textStrong },
  meta: { ...TYPE.small, color: C.textMuted, marginTop: 2 },
  status: { ...TYPE.small, color: C.textDim },
  error: { ...TYPE.small, color: C.danger },
  summitedRow: { flexDirection: "row", alignItems: "center", gap: SP.md },
  checkLg: { width: 26, height: 26, borderRadius: 13, backgroundColor: EXPLORE.verified, alignItems: "center", justifyContent: "center" },
  summited: { ...TYPE.heading, color: EXPLORE.verified },
  primary: {
    minHeight: HIT.minTarget, borderRadius: 10, flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: SP.sm, paddingHorizontal: SP.lg, backgroundColor: EXPLORE.verified,
  },
  primaryText: { ...TYPE.bodyBold, color: C.accentInk },
  secondary: {
    minHeight: HIT.minTarget, borderRadius: 10, flexDirection: "row", alignItems: "center", justifyContent: "center",
    gap: SP.sm, paddingHorizontal: SP.lg, backgroundColor: EXPLORE.verifiedDim, borderWidth: 1, borderColor: EXPLORE.verifiedLine,
  },
  secondaryText: { ...TYPE.bodyBold, color: C.text },
  disabled: { opacity: 0.45 },
  toggle: { minHeight: HIT.minTarget, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SP.sm },
  toggleText: { ...TYPE.smallBold, color: C.accentText },
  detail: { gap: SP.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.hairline, paddingTop: SP.sm },
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(6,15,24,0.6)" },
  sheet: {
    maxHeight: "90%", backgroundColor: C.bg, borderTopLeftRadius: 18, borderTopRightRadius: 18,
    borderWidth: 1, borderColor: C.border, paddingHorizontal: SP.lg, paddingTop: SP.md,
  },
  sheetHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SP.sm, marginBottom: SP.sm },
  sheetTitle: { ...TYPE.title, color: C.text, flex: 1 },
  iconBtn: { width: HIT.minTarget, height: HIT.minTarget, alignItems: "center", justifyContent: "center" },
  selected: {
    alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 6, minHeight: 36,
    paddingHorizontal: 12, borderRadius: 18, backgroundColor: EXPLORE.verified,
  },
  selectedText: { ...TYPE.smallBold, color: C.accentInk },
});
