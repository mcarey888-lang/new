import React, { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Check, Info, Search } from "lucide-react-native";
import { router } from "expo-router";
import { legacyMountainImageUri, legacyMountainTarget } from "@/utils/legacyMountainIntegration";
import { MountainThumbnail } from "../mountain/MountainCard";
import { useSearchLegacySummits, getSearchLegacySummitsQueryKey } from "@workspace/api-client-react";
import { normalisePeakId, type LegacyPeak } from "@workspace/mountain-legacy";
import { SP, TYPE } from "@/constants/tokens";
import { COLLECTIONS, formatMetres, peakFromCatalogue, type CollectionCode } from "./legacyModel";
import { Chip, Disclosure, Field, Notice, SkeletonBlock, LButton, useLegacyTheme, type LegacyTheme } from "./LegacyParts";
import { retrySummitSearch, summitPickerPlace } from "@/utils/summitPickerPresentation";

const STARTER_QUERIES = ["Ben Nevis", "Snowdon", "Scafell Pike", "Tryfan"] as const;

/** Canonical catalogue search with multi-select. Only validated catalogue
 *  records can be selected — free-text names are never turned into peaks. */
export function SummitSearch({
  selected, onToggle, collectedIds, initialQuery = "", initialCollection = null, disabled = false, testID = "legacy-search", compact = false, showStarterSuggestions = false, onQueryChange,
}: {
  selected: LegacyPeak[];
  onToggle: (peak: LegacyPeak) => void;
  collectedIds: Set<string>;
  initialQuery?: string;
  initialCollection?: CollectionCode | null;
  disabled?: boolean;
  testID?: string;
  compact?: boolean;
  showStarterSuggestions?: boolean;
  onQueryChange?: (value: string) => void;
}) {
  const t = useLegacyTheme();
  const s = useMemo(() => make_s(t), [t]);
  const [text, setText] = useState(initialQuery);
  const [q, setQ] = useState(initialQuery.trim());
  const [collection, setCollection] = useState<CollectionCode | null>(initialCollection);
  const [regionText, setRegionText] = useState("");
  const [region, setRegion] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setRegion(regionText.trim().slice(0, 100)), 300);
    return () => clearTimeout(timer);
  }, [regionText]);
  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim().slice(0, 80)), 300);
    return () => clearTimeout(t);
  }, [text]);
  const params = useMemo(() => ({
    ...(q ? { q } : {}), ...(collection ? { collection } : {}), ...(region ? { region } : {}),
  }), [q, collection, region]);
  const enabled = q.length >= 2 || !!collection || region.length >= 2;
  const search = useSearchLegacySummits(params, {
    query: { enabled, queryKey: getSearchLegacySummitsQueryKey(params), staleTime: 60_000,
      retry: retrySummitSearch, retryDelay: 600, placeholderData: undefined },
  });
  const starterEnabled = showStarterSuggestions && !enabled;
  const s0 = useSearchLegacySummits({ q: STARTER_QUERIES[0] }, { query: { enabled: starterEnabled, queryKey: getSearchLegacySummitsQueryKey({ q: STARTER_QUERIES[0] }), staleTime: 300_000, retry: 0 } });
  const s1 = useSearchLegacySummits({ q: STARTER_QUERIES[1] }, { query: { enabled: starterEnabled, queryKey: getSearchLegacySummitsQueryKey({ q: STARTER_QUERIES[1] }), staleTime: 300_000, retry: 0 } });
  const s2 = useSearchLegacySummits({ q: STARTER_QUERIES[2] }, { query: { enabled: starterEnabled, queryKey: getSearchLegacySummitsQueryKey({ q: STARTER_QUERIES[2] }), staleTime: 300_000, retry: 0 } });
  const s3 = useSearchLegacySummits({ q: STARTER_QUERIES[3] }, { query: { enabled: starterEnabled, queryKey: getSearchLegacySummitsQueryKey({ q: STARTER_QUERIES[3] }), staleTime: 300_000, retry: 0 } });
  const starterPeaks = useMemo(() => {
    if (!starterEnabled) return [];
    const seen = new Set<string>();
    const out: LegacyPeak[] = [];
    for (const res of [s0.data, s1.data, s2.data, s3.data]) {
      const first = (res?.peaks ?? [])
        .map(p => peakFromCatalogue(p as Record<string, unknown>))
        .find((p): p is LegacyPeak => !!p);
      if (first) {
        const nid = normalisePeakId(first.id);
        if (!seen.has(nid)) {
          seen.add(nid);
          out.push(first);
        }
      }
    }
    return out;
  }, [starterEnabled, s0.data, s1.data, s2.data, s3.data]);
  const starterLoading = starterEnabled && (s0.isLoading || s1.isLoading || s2.isLoading || s3.isLoading) && starterPeaks.length === 0;
  const waitingForQuery = text.trim().slice(0, 80) !== q || regionText.trim().slice(0, 100) !== region;
  const peaks = useMemo(
    () => (search.data?.peaks ?? []).map(p => peakFromCatalogue(p as Record<string, unknown>)).filter((p): p is LegacyPeak => !!p),
    [search.data],
  );
  const selectedIds = new Set(selected.map(p => normalisePeakId(p.id)));
  const displayedPeaks = enabled ? peaks : starterPeaks;

  return (
    <View style={{ gap: SP.md }} testID={testID}>
      <Field label="Find a summit" value={text} onChangeText={value => { setText(value); onQueryChange?.(value); }} placeholder="Name, e.g. Helvellyn"
        autoCorrect={false} returnKeyType="search" testID={`${testID}-input`} />
      <ScrollView horizontal showsHorizontalScrollIndicator accessibilityLabel="Summit collections. Scroll horizontally for more collections." contentContainerStyle={{ gap: SP.sm, paddingBottom: 6 }}>
        {COLLECTIONS.map(c => (
          <Chip key={c.code} label={c.label} on={collection === c.code} testID={`${testID}-collection-${c.code}`}
            onPress={() => setCollection(v => v === c.code ? null : c.code)} />
        ))}
      </ScrollView>
      <Disclosure label={region ? `Region · ${region}` : "Region"}>
        <Field label="Region" value={regionText} onChangeText={setRegionText} placeholder="e.g. Lake District" maxLength={100} testID={`${testID}-region`} />
        {regionText ? <LButton compact variant="quiet" label="Clear region" onPress={() => { setRegionText(""); setRegion(""); }} /> : null}
      </Disclosure>

      {waitingForQuery ? (
        <Text accessibilityLiveRegion="polite" style={s.helper}>Updating search…</Text>
      ) : !enabled && starterLoading ? (
        <View style={{ gap: SP.sm }}>
          <Text style={s.count}>Popular summits</Text>
          {[0, 1, 2, 3].map(i => <SkeletonBlock key={i} height={60} />)}
        </View>
      ) : !enabled && displayedPeaks.length === 0 ? (
        <Text style={s.helper}>Search by name, region or collection.</Text>
      ) : enabled && search.fetchStatus === "paused" ? (
        <Notice text="Search is waiting for a connection. Your selections are kept." />
      ) : enabled && search.isLoading ? (
        <View style={{ gap: SP.sm }}>
          <Text accessibilityLiveRegion="polite" style={s.helper}>{search.failureCount ? "Retrying once after a temporary connection problem…" : "Searching…"}</Text>
          {[0, 1, 2].map(i => <SkeletonBlock key={i} height={58} />)}
        </View>
      ) : enabled && search.isError ? (
        <View style={{ gap: SP.sm }}>
          <Notice tone="error" text="The summit catalogue could not be reached. Nothing has been changed." />
          <LButton label="Try again" variant="secondary" onPress={() => void search.refetch()} />
        </View>
      ) : displayedPeaks.length === 0 ? (
        <Text style={s.helper} testID={`${testID}-empty`}>No summits found. Try another name or region.</Text>
      ) : (
        <View style={{ gap: 6 }}>
          <Text style={s.count}>
            {!enabled
              ? `Popular summits${selected.length ? ` · ${selected.length} selected` : ""}`
              : `${peaks.length}${search.data?.truncated ? "+" : ""} ${peaks.length === 1 && !search.data?.truncated ? "summit" : "summits"}${compact ? " found" : selected.length ? ` · ${selected.length} selected` : ""}`}
          </Text>
          {displayedPeaks.map(p => {
            const id = normalisePeakId(p.id);
            const on = selectedIds.has(id);
            const have = collectedIds.has(id);
            const target = legacyMountainTarget(p);
            return (
              <View key={id} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <Pressable onPress={() => { if (!disabled) onToggle(p); }} disabled={disabled} testID={`${testID}-peak-${id}`}
                accessible accessibilityRole="checkbox" aria-checked={on} accessibilityState={{ checked: on, disabled }}
                accessibilityLabel={`${p.name}${summitPickerPlace(p) ? `, ${summitPickerPlace(p)}` : ""}${p.elevationM !== null ? `, ${Math.round(p.elevationM)} metres` : ""}${have ? ", already in your legacy" : ""}`}
                style={[s.row, on && s.rowOn, { flex: 1 }]}>
                <MountainThumbnail name={p.name} imageUri={legacyMountainImageUri(p)} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={s.name} numberOfLines={2}>{p.name}</Text>
                  <Text style={s.meta} numberOfLines={1}>
                    {[p.elevationM !== null ? formatMetres(p.elevationM) : null, compact ? summitPickerPlace(p) : [p.region, p.country].filter(Boolean).join(", ")].filter(Boolean).join(" · ") || "Location not recorded"}
                  </Text>
                  {have ? <View accessible accessibilityLabel="In your personal summit history; not GPS verification" style={{ flexDirection: "row", alignItems: "center", gap: 4 }}><Check size={12} color={t.verified} /><Text style={[s.have, { color: t.verified }]}>Visited before</Text></View> : null}
                </View>
                <View style={[s.box, on && s.boxOn]}>{on ? <Check size={13} color={t.accentInk} strokeWidth={3} /> : null}</View>
              </Pressable>
              {target ? <Pressable accessibilityRole="button" accessibilityLabel={`View ${p.name} mountain details`}
                testID={`${testID}-details-${id}`} disabled={disabled} onPress={() => router.push(target)}
                style={{ minWidth: 44, minHeight: 52, justifyContent: "center", alignItems: "center" }}>
                <Info size={19} color={t.accentText} />
              </Pressable> : null}
              </View>
            );
          })}
          {search.data?.truncated ? <Text style={s.helper}>Showing the first results. Refine the name to narrow down.</Text> : null}
          {search.data?.collectionCoverage ? compact
            ? <Disclosure label="About this catalogue"><Text style={s.helper}>{search.data.collectionCoverage}</Text></Disclosure>
            : <Text style={s.helper}>{search.data.collectionCoverage}</Text> : null}
        </View>
      )}
      {!enabled ? null : <View style={s.searchHint}><Search size={12} color={t.textDim} /><Text style={s.helper}>SummitReady summit catalogue</Text></View>}
    </View>
  );
}

const make_s = (t: LegacyTheme) => StyleSheet.create({
  helper: { ...TYPE.caption, color: t.textDim, lineHeight: 16 },
  count: { ...TYPE.eyebrow, color: t.textMuted, marginBottom: 2 },
  row: {
    minHeight: 58, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 9, flexDirection: "row", alignItems: "center", gap: 10,
    backgroundColor: t.panelSub, borderWidth: 1, borderColor: t.border,
  },
  rowOn: { borderColor: t.accentLine, backgroundColor: t.accentDim },
  name: { ...TYPE.bodyBold, color: t.text },
  meta: { ...TYPE.caption, color: t.textDim, marginTop: 2 },
  have: { ...TYPE.eyebrow, fontSize: 9, color: t.accentText },
  box: { width: 24, height: 24, borderRadius: 6, borderWidth: 1.5, borderColor: t.textFaint, alignItems: "center", justifyContent: "center" },
  boxOn: { backgroundColor: t.accent, borderColor: t.accent },
  searchHint: { flexDirection: "row", alignItems: "center", gap: 6 },
});
