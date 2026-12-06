import React, { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Platform, Pressable, ScrollView, StyleSheet, Switch, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Crypto from "expo-crypto";
import { WebView, type WebViewMessageEvent } from "react-native-webview";
import { ExternalLink } from "lucide-react-native";
import { useQueryClient } from "@tanstack/react-query";
import {
  useGetLegacyLeaderboard, useSetLegacyLeaderboardPreference,
} from "@workspace/api-client-react";
import { legacyOutingSchema, normalisePeakId, type LegacyOuting, type LegacyPeak } from "@workspace/mountain-legacy";
import { SP, TYPE } from "@/constants/tokens";
import { openMapPin } from "@/utils/openMaps";
import { COARSE_REGIONS, formatMetres, legacyLeaderboardKey, parseBoardPrefs, type CollectionCode, type CoarseRegion, type LeaderboardScope } from "./legacyModel";
import { Chip, Disclosure, Field, LButton, Notice, Panel, Segmented, SkeletonBlock, useLegacyTheme, type LegacyTheme } from "./LegacyParts";
import { SummitSearch } from "./SummitSearch";
import { legacyMapHtml, mappablePeaks } from "./legacyMapHtml";
import { SummitStatus } from "../mountain/MountainCard";

/* ── Quick Add ─────────────────────────────────────────────────────────── */
export function QuickAdd({
  collectedIds, initialQuery, initialPeaks = [], initialCollection, onSaveMany, onCancel, onDetails, onDirtyChange,
}: {
  collectedIds: Set<string>;
  initialQuery?: string;
  initialPeaks?: LegacyPeak[];
  initialCollection?: CollectionCode;
  onSaveMany: (outings: LegacyOuting[]) => Promise<void>;
  onCancel: () => void;
  onDetails?: (peaks: LegacyPeak[]) => void;
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const t = useLegacyTheme();
  const q = useMemo(() => makeQ(t), [t]);
  const insets = useSafeAreaInsets();
  const [selected, setSelected] = useState<LegacyPeak[]>(initialPeaks);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { onDirtyChange?.(selected.length > 0); }, [selected.length, onDirtyChange]);
  function toggle(p: LegacyPeak) {
    if (busy) return;
    const id = normalisePeakId(p.id);
    setSelected(cur => cur.some(x => normalisePeakId(x.id) === id) ? cur.filter(x => normalisePeakId(x.id) !== id) : [...cur, p]);
  }
  async function save() {
    setError(null);
    const now = new Date().toISOString();
    try {
      const outings = selected.map(peak => legacyOutingSchema.parse({
        id: Crypto.randomUUID(), revision: 1, peaks: [peak], date: { precision: "unknown" }, gain: { source: "unknown" },
        distanceKm: null, createdAt: now, updatedAt: now,
      }));
      setBusy(true);
      await onSaveMany(outings);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save these summits. Nothing was lost — try again.");
    } finally { setBusy(false); }
  }
  return (
    <View style={{ flex: 1 }} testID="legacy-quick-add">
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets
        contentContainerStyle={{ padding: SP.lg, gap: SP.md, paddingBottom: SP.xl }}>
        <Text style={q.lede}>Choose summits. Add dates and details later.</Text>
        <Disclosure label="Dates and repeat visits">Each selection saves a separate visit, with date and ascent unknown. Choose a summit marked “Visited before” to add another visit. For several peaks on the same hike, use “Log one outing” below.</Disclosure>
        <SummitSearch selected={selected} onToggle={toggle} collectedIds={collectedIds} initialQuery={initialQuery} initialCollection={initialCollection} disabled={busy} testID="legacy-quick-search" />
      </ScrollView>
      <View style={{ gap: SP.sm, padding: SP.md, paddingBottom: Math.max(insets.bottom, Platform.OS === "web" ? 34 : 12), backgroundColor: t.bg,
        borderTopWidth: 1, borderTopColor: t.border }} testID="legacy-quick-footer">
        {error ? <Notice tone="error" text={error} /> : null}
        <Text style={q.title} accessibilityLiveRegion="polite">{selected.length} selected</Text>
        <LButton testID="legacy-quick-save" label={busy ? "Saving…" : selected.length ? `Collect ${selected.length} ${selected.length === 1 ? "summit" : "summits"}` : "Select summits to collect"}
          onPress={() => void save()} disabled={busy || selected.length === 0} />
        {onDetails ? <LButton testID="legacy-quick-details" label={selected.length ? "Log selected peaks as one outing" : "Log one outing with details"} variant="secondary" onPress={() => onDetails(selected)} disabled={busy} /> : null}
        <LButton label="Cancel" variant="quiet" onPress={onCancel} disabled={busy} />
      </View>
    </View>
  );
}

/* ── Geographic map: OpenStreetMap tiles, canonical summit pins only ─────
   No device location is requested or shared; geolocation is disabled. */
export function LegacyMap({ peaks, onOpen }: { peaks: Array<LegacyPeak & { ascents: number }>; onOpen: (id: string) => void }) {
  const t = useLegacyTheme();
  const q = useMemo(() => makeQ(t), [t]);
  const pins = useMemo(() => mappablePeaks(peaks), [peaks]);
  const html = useMemo(() => legacyMapHtml(pins, t.verified), [pins, t.verified]);
  const [failed, setFailed] = useState(false);
  const iframe = useRef<HTMLIFrameElement | null>(null);
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const receive = (event: MessageEvent) => {
      if (event.source === iframe.current?.contentWindow && event.data?.type === "legacy-summit" &&
          pins.some(p => p.id === event.data.id)) onOpen(event.data.id);
    };
    window.addEventListener("message", receive);
    return () => window.removeEventListener("message", receive);
  }, [pins, onOpen]);
  if (!pins.length) return <Notice text="None of these summits have catalogue coordinates yet, so there is nothing to pin on the map." testID="legacy-map-empty" />;
  const onMessage = (e: WebViewMessageEvent) => {
    const id = e.nativeEvent.data;
    if (pins.some(p => p.id === id)) onOpen(id);
  };
  return (
    <View style={{ gap: SP.sm }} testID="legacy-map">
      <View style={[q.mapFrame, { borderColor: t.border, backgroundColor: t.panelSub }]}>
        {failed ? (
          <View style={{ flex: 1, padding: SP.lg, justifyContent: "center" }}>
            <Notice tone="warn" text="The map could not load. Open any summit below in your maps app instead." />
          </View>
        ) : Platform.OS === "web" ? (
          React.createElement("iframe", {
            ref: iframe,
            srcDoc: html, title: "Map of your summits", style: { border: 0, width: "100%", height: "100%" },
            sandbox: "allow-scripts",
          })
        ) : (
          <WebView source={{ html }} originWhitelist={["about:blank", "https://*"]} geolocationEnabled={false}
            javaScriptEnabled onMessage={onMessage} onError={() => setFailed(true)} style={{ flex: 1, backgroundColor: "transparent" }}
            accessibilityLabel={`Map with ${pins.length} summit pins`} />
        )}
      </View>
      <Text style={q.helper}>{pins.length} of {peaks.length} summits shown. Your location is not used.</Text>
       <Disclosure label="Map information">Summit positions come from the catalogue. Map data © OpenStreetMap contributors. Pins and names open mountain details and your private history; “Maps” opens another app.</Disclosure>
      {pins.map(p => (
        <View key={p.id} style={[q.pinRow, { borderColor: t.border }]}>
          <Pressable onPress={() => onOpen(p.id)} style={{ flex: 1, minHeight: 48, justifyContent: "center" }}
            accessibilityRole="button" accessibilityLabel={`View ${p.name} mountain details and private history`} testID={`legacy-map-summit-${p.id}`}>
            <Text style={q.title}>{p.name}</Text>
            <SummitStatus visits={p.ascents} />
          </Pressable>
          <LButton compact variant="quiet" label="Maps" icon={<ExternalLink size={14} color={t.textMuted} />}
            onPress={() => openMapPin(p.latitude, p.longitude, p.name)} testID={`legacy-map-external-${p.id}`} />
        </View>
      ))}
    </View>
  );
}

/* ── Leaderboard ───────────────────────────────────────────────────────── */
type Period = "week" | "month" | "all";
type Metric = "elevation" | "summits" | "days" | "distance";
interface Board { status?: string; reason?: string; optIn?: boolean; rows?: Array<{ rank: number; name: string; value: number; isMe: boolean }>; myRank?: number | null }

export const SCOPE_DEPENDENCY: Record<LeaderboardScope, string> = {
  global: "Everyone who has opted in.",
  following: "People you follow on SummitReady, whether or not they follow you back.",
  mutual: "Mutual friends only: you follow each other.",
  local: "People who separately chose the same country-scale region. Never derived from GPS.",
};
const SCOPE_LABEL: Record<LeaderboardScope, string> = { global: "Everyone", following: "Following", mutual: "Mutual friends", local: "Local" };

export function LegacyLeaderboard({ ownerId, defaultName }: { ownerId: string; defaultName: string }) {
  const t = useLegacyTheme();
  const q = useMemo(() => makeQ(t), [t]);
  const [period, setPeriod] = useState<Period>("month");
  const [metric, setMetric] = useState<Metric>("elevation");
  const [scope, setScope] = useState<LeaderboardScope>("global");
  const [name, setName] = useState(defaultName.slice(0, 50));
  const params = { period, metric, scope };
  const qc = useQueryClient();
  const board = useGetLegacyLeaderboard(params, { query: { queryKey: legacyLeaderboardKey(ownerId, params) } });
  const pref = useSetLegacyLeaderboardPreference();
  const data = board.data as Board | undefined;
  const prefs = parseBoardPrefs(board.data);
  const [region, setRegion] = useState<CoarseRegion | null>(null);
  const shownRegion = region ?? prefs.coarseRegion;
  const unit = (v: number) => metric === "elevation" ? formatMetres(v) : metric === "distance" ? `${v.toLocaleString("en-GB", { maximumFractionDigits: 1 })} km` : v.toLocaleString("en-GB");

  function savePref(next: { optIn: boolean; localOptIn: boolean; coarseRegion: CoarseRegion | null }) {
    const display = (prefs.displayName ?? name).trim().slice(0, 50);
    if (next.optIn && !display) { Alert.alert("Display name needed", "Choose the name other walkers will see."); return; }
    if (next.localOptIn && !next.coarseRegion) { Alert.alert("Choose a region", "Pick the country you want to be compared within."); return; }
    pref.mutate({ data: { optIn: next.optIn, displayName: display || "Walker", localOptIn: next.localOptIn, coarseRegion: next.localOptIn ? next.coarseRegion : null } }, {
      onSuccess: () => void qc.invalidateQueries({ queryKey: ["/api/mountain-legacy/leaderboard"] }),
      onError: () => (Platform.OS === "web" ? window.alert("Your choice could not be saved.") : Alert.alert("Not saved", "Your choice could not be saved. Please try again.")),
    });
  }
  const current = { optIn: !!data?.optIn, localOptIn: prefs.localOptIn, coarseRegion: shownRegion };

  return (
    <View style={{ gap: SP.md }} testID="legacy-leaderboard">
      <Text style={q.lede}>Only qualifying GPS hikes after you join. Your personal history stays separate.</Text>
      <Segmented testID="legacy-lb-period" options={[{ value: "week", label: "Week" }, { value: "month", label: "Month" }, { value: "all", label: "All time" }]} value={period} onChange={setPeriod} />
      <Segmented testID="legacy-lb-metric" options={[{ value: "elevation", label: "Ascent" }, { value: "summits", label: "Summits" }, { value: "days", label: "Days" }, { value: "distance", label: "Km" }]} value={metric} onChange={setMetric} />
      {data?.optIn ? <Text style={q.title}>Your rank: {data.myRank ?? "not yet ranked"}</Text> : null}
      <Disclosure label={`Compare with · ${SCOPE_LABEL[scope]}`} testID="legacy-lb-scope-settings">
        <Segmented testID="legacy-lb-scope" options={[{ value: "global", label: "Everyone" }, { value: "following", label: "Following" }, { value: "mutual", label: "Mutual" }, { value: "local", label: "Local" }]} value={scope} onChange={setScope} />
        <Text style={q.helper} testID="legacy-lb-scope-help">{SCOPE_DEPENDENCY[scope]}</Text>
      </Disclosure>
      <Disclosure label={data?.optIn ? "Privacy and participation" : "Join leaderboards · optional"} testID="legacy-lb-settings">
      <Panel>
        <View style={{ padding: SP.md, gap: SP.sm }}>
          <View style={q.rowBetween}>
            <Text style={q.title}>Show me on leaderboards</Text>
            <Switch value={!!data?.optIn} onValueChange={v => savePref({ ...current, optIn: v, localOptIn: v && current.localOptIn })} disabled={pref.isPending || board.isLoading}
              trackColor={{ true: t.accent, false: t.border }} accessibilityLabel="Opt in to leaderboards" testID="legacy-leaderboard-optin" />
          </View>
          {!data?.optIn ? <Field label="Display name" value={name} onChangeText={setName} maxLength={50} /> : prefs.displayName ? <Text style={q.helper}>Shown as {prefs.displayName}</Text> : null}
          <Text style={q.helper}>{data?.optIn ? (prefs.eligibleAfter ? `GPS hikes count from ${new Date(prefs.eligibleAfter).toLocaleDateString("en-GB", { dateStyle: "medium" })}.` : "Only future qualifying GPS hikes count.") : "Private by default. Joining shares a nickname and qualified totals, never your precise location."}</Text>
          {data?.optIn ? <Disclosure label="Local comparison · separate choice" testID="legacy-lb-local-settings">
          <Text style={q.helper}>Choose a country, then enable local comparison. It is never inferred from GPS.</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }} accessibilityRole="radiogroup">
            {COARSE_REGIONS.map(r => (
              <Chip key={r.value} label={r.label} on={shownRegion === r.value} testID={`legacy-region-${r.value}`}
                onPress={() => { setRegion(r.value); if (prefs.localOptIn) savePref({ ...current, coarseRegion: r.value }); }} />
            ))}
          </View>
          <View style={q.rowBetween}>
            <Text style={[q.title, { flex: 1 }]}>Join local leaderboard</Text>
            <Switch value={prefs.localOptIn} onValueChange={v => { if (current.optIn) savePref({ ...current, localOptIn: v }); }} disabled={pref.isPending || board.isLoading || !data?.optIn}
              trackColor={{ true: t.accent, false: t.border }} accessibilityLabel="Opt in to the local leaderboard" testID="legacy-leaderboard-local-optin" />
          </View>
          </Disclosure> : null}
          {data?.optIn ? <LButton compact variant="quiet" label="Leave all leaderboards" onPress={() => savePref({ optIn: false, localOptIn: false, coarseRegion: null })} disabled={pref.isPending} testID="legacy-leaderboard-leave" /> : null}
        </View>
      </Panel>
      </Disclosure>
      <Disclosure label="What counts">{"No prizes or streaks. Manual, estimated, indoor and virtual history never counts. Only GPS hikes recorded after you join that pass software checks can count. Software checks cannot prove which sensor recorded a track. Periods use UTC."}</Disclosure>
      {board.isLoading ? <View style={{ gap: 6 }}>{[0, 1, 2, 3].map(i => <SkeletonBlock key={i} height={44} />)}</View>
        : board.isError ? <View style={{ gap: SP.sm }}><Notice tone="error" text="The leaderboard could not be loaded." /><LButton label="Try again" variant="secondary" onPress={() => void board.refetch()} /></View>
        : data?.status !== "ready" ? (
          <Notice tone="warn" testID="legacy-leaderboard-unavailable"
            text={`${SCOPE_LABEL[scope]} leaderboard unavailable. ${data?.reason ? `${data.reason}. ` : ""}Your legacy is unaffected.`} />
        ) : (
          <>
            {(data.rows ?? []).length === 0 ? <Notice text="Nobody has qualifying verified activity in this period yet." /> : (data.rows ?? []).map(r => (
              <View key={`${r.rank}-${r.name}`} style={[q.lbRow, r.isMe && q.lbMe]}>
                <Text style={q.rank}>{r.rank}</Text>
                <Text style={[q.title, { flex: 1 }]} numberOfLines={1}>{r.name}{r.isMe ? "  (you)" : ""}</Text>
                <Text style={q.value}>{unit(r.value)}</Text>
              </View>
            ))}
          </>
        )}
    </View>
  );
}

const makeQ = (t: LegacyTheme) => StyleSheet.create({
  lede: { fontFamily: "Inter_400Regular", fontSize: 13.5, lineHeight: 20, color: t.textMuted },
  helper: { ...TYPE.caption, color: t.textDim, lineHeight: 16 },
  title: { ...TYPE.bodyBold, color: t.text },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SP.md },
  lbRow: { flexDirection: "row", alignItems: "center", gap: SP.md, minHeight: 48, paddingHorizontal: SP.md, borderRadius: 8, backgroundColor: t.panelSub },
  lbMe: { backgroundColor: t.accentDim, borderWidth: 1, borderColor: t.accentLine },
  rank: { width: 28, fontFamily: "Inter_700Bold", fontSize: 15, color: t.accentText },
  value: { fontFamily: "Inter_600SemiBold", fontSize: 14, color: t.textStrong },
  mapFrame: { height: 340, borderRadius: 12, overflow: "hidden", borderWidth: 1 },
  pinRow: { flexDirection: "row", alignItems: "center", minHeight: 44, borderBottomWidth: StyleSheet.hairlineWidth, gap: SP.sm },
});
