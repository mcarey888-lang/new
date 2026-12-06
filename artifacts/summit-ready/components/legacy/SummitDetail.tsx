import React, { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Platform, ScrollView, StyleSheet, Text, View } from "react-native";
import { PrivatePhoto } from "./LegacySync";
import { Award, Camera, GitMerge, Link2, Pencil, Share2, Trash2 } from "lucide-react-native";
import {
  normalisePeakId, potentialLegacyDuplicates,
  type GpsLegacyOuting, type LegacyBadge, type LegacyOuting, type LegacyPeak,
} from "@workspace/mountain-legacy";
import { SP, TYPE } from "@/constants/tokens";
import { ascentTimeline, formatLegacyDate, formatMetres } from "./legacyModel";
import { Notice, PeakArt, LButton, Panel, useLegacyTheme, type LegacyTheme } from "./LegacyParts";

function confirm(title: string, body: string, action: string, run: () => void, destructive = false) {
  if (Platform.OS === "web") { if (window.confirm(`${title}\n\n${body}`)) run(); return; }
  Alert.alert(title, body, [{ text: "Cancel", style: "cancel" }, { text: action, style: destructive ? "destructive" : "default", onPress: run }]);
}

export function SummitDetail({
  peak, outings, gps, onEdit, onRemove, onMerge, onLinkGps, outingId, embedded = false,
}: {
  /** When viewing one (possibly multi-peak) outing, show only that outing's visits. */
  outingId?: string | null;
  /** Existing mountain page supplies its identity/artwork; history is not another detail page. */
  embedded?: boolean;
  peak: LegacyPeak & { ascents: number };
  outings: LegacyOuting[];
  gps: GpsLegacyOuting[];
  onEdit: (o: LegacyOuting) => void;
  onRemove: (id: string) => Promise<void>;
  onMerge: (keepId: string, removeId: string) => Promise<void>;
  onLinkGps: (manualId: string, gpsId: string) => Promise<void>;
}) {
  const t = useLegacyTheme();
  const d = useMemo(() => make_d(t), [t]);
  const pid = normalisePeakId(peak.id);
  const visits = useMemo(() => ascentTimeline(outings, gps).filter(a => a.peaks.some(p => normalisePeakId(p.id) === pid))
    .filter(a => !outingId || a.outingId === outingId || a.linkedGpsId === outingId || a.key.endsWith(`:${outingId}`)), [outings, gps, pid, outingId]);
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<void>) => () => { setError(null); fn().catch(e => setError(e instanceof Error ? e.message : "That change could not be saved.")); };
  const byId = new Map(outings.map(o => [o.id, o]));
  const gpsById = new Map(gps.map(g => [g.id, g]));

  return (
    <View style={{ gap: SP.lg }} testID="legacy-summit-detail">
      {!embedded ? <><PeakArt name={peak.name} height={200} />
      <View>
        <Text style={d.name}>{peak.name}</Text>
        <Text style={d.meta}>{[peak.elevationM !== null ? formatMetres(peak.elevationM) : "Height not recorded", peak.region, peak.country].filter(Boolean).join(" · ")}</Text>
        <Text style={d.count}>{peak.ascents} {peak.ascents === 1 ? "ascent" : "ascents"} in your legacy</Text>
      </View></> : null}
      {error ? <Notice tone="error" text={error} /> : null}
      {visits.map(v => {
        const outing = v.source === "manual" || byId.has(v.outingId) ? byId.get(v.outingId) : undefined;
        const recorded = v.linkedGpsId ? gpsById.get(v.linkedGpsId) : undefined;
        const distanceKm = recorded?.distanceKm ?? outing?.distanceKm;
        const dupes = outing ? potentialLegacyDuplicates(outing, outings, gps).filter(x => !(x.source === "gps" && outing.linkedGpsId === x.id)) : [];
        return (
          <Panel key={v.key}>
            <View style={d.card}>
              <View style={d.rowBetween}>
                <Text style={d.date}>{formatLegacyDate(v.date)}</Text>
                <Text style={d.source}>{v.source === "gps" ? "GPS hike" : v.source === "history" ? "Hike history" : "Self-reported"}</Text>
              </View>
              {v.route ? <Text style={d.body}>{v.route}</Text> : null}
              <Text style={d.metaSmall}>{v.peaks.length > 1 ? "Whole outing ascent: " : ""}{v.gain}{distanceKm != null ? ` · ${distanceKm} km for the outing` : ""}</Text>
              {v.peaks.length > 1 ? <Text style={d.metaSmall}>Summits on this outing: {v.peaks.map(p => p.name).join(", ")}</Text> : null}
              {v.source === "gps" && v.selfReportedPeaks ? <Text style={d.metaSmall}>The hike was GPS recorded. The summits are your own record, not verified by GPS.</Text> : null}
              {v.notes ? <Text style={d.notes}>{v.notes}</Text> : null}
              {v.photos.length ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
                  {v.photos.map(uri => <PrivatePhoto key={uri} photoRef={uri} style={d.photo} />)}
                </ScrollView>
              ) : null}
              {outing ? (
                <View style={d.actions}>
                  <LButton compact variant="secondary" label="Edit" icon={<Pencil size={13} color={t.textStrong} />} onPress={() => onEdit(outing)} />
                  <LButton compact variant="quiet" label="Delete" icon={<Trash2 size={13} color={t.textMuted} />}
                    onPress={() => confirm("Delete this saved outing?",
                      `Removes this outing's ${outing.peaks.length === 1 ? "summit visit" : `${outing.peaks.length} summit visits`}, memories and saved gain from your legacy. Other outings${outing.linkedGpsId ? " and the original GPS recording" : ""} are untouched.`,
                      "Delete", run(() => onRemove(outing.id)), true)} />
                </View>
              ) : null}
              {dupes.map(dup => dup.source === "manual" ? (
                <View key={dup.id} style={d.dupe}>
                  <Text style={d.metaSmall}>Possible duplicate: {byId.get(dup.id) ? formatLegacyDate(byId.get(dup.id)!.date) : "another record"}. {dup.reason}.</Text>
                  <LButton compact variant="secondary" label="Merge into this one" icon={<GitMerge size={13} color={t.textStrong} />}
                    onPress={() => confirm("Merge records?", "Keeps this record's gain, rather than adding both figures. Notes and photos are kept and both original records are retained. Only merge if these describe the same outing.", "Merge", run(() => onMerge(outing!.id, dup.id)))} />
                </View>
              ) : (
                <View key={dup.id} style={d.dupe}>
                  <Text style={d.metaSmall}>A GPS hike on {gpsById.get(dup.id)?.date.slice(0, 10) ?? "an overlapping date"} may be this same day{(gpsById.get(dup.id)?.peaks.length ?? 0) === 0 ? " (no verified summit on that recording)" : ""}. {dup.reason}.</Text>
                  <LButton compact variant="secondary" label="Attach to GPS hike" icon={<Link2 size={13} color={t.textStrong} />}
                    onPress={() => confirm("Attach memory to GPS hike?", "Your notes and photos join the recorded hike, and it counts once using the GPS figures.", "Attach", run(() => onLinkGps(outing!.id, dup.id)))} />
                </View>
              ))}
            </View>
          </Panel>
        );
      })}
    </View>
  );
}

/* ── Celebration + private branded share card ──────────────────────────── */
export function Celebration({
  peaks, badges, totalSummits, onDone, photo,
}: { peaks: LegacyPeak[]; badges: LegacyBadge[]; totalSummits: number; onDone: () => void; photo?: string | null }) {
  const t = useLegacyTheme();
  const d = useMemo(() => make_d(t), [t]);
  const cardRef = useRef<View>(null);
  const [sharing, setSharing] = useState(false);
  const [shareError, setShareError] = useState<string | null>(null);
  const headline = peaks.length === 1 ? peaks[0].name : `${peaks.length} summits`;
  // Capture waits for the private photo to be visibly rendered; a failed photo
  // deterministically falls back to the branded peak art card.
  // Default is branded artwork. A personal photo is only used after explicit confirmation.
  const [includePhoto, setIncludePhoto] = useState(false);
  const usePhoto = !!photo && includePhoto;
  const [photoState, setPhotoState] = useState<"pending" | "ready" | "fallback">("fallback");
  useEffect(() => { setPhotoState(usePhoto ? "pending" : "fallback"); }, [usePhoto, photo]);
  function togglePhoto() {
    if (includePhoto) { setIncludePhoto(false); return; }
    const title = "Include your personal photo?", body = "Your private photo will appear in the image you share. You choose who receives it; nothing is posted.";
    if (Platform.OS === "web") { if (window.confirm(`${title}\n\n${body}`)) setIncludePhoto(true); return; }
    Alert.alert(title, body, [{ text: "Keep artwork", style: "cancel" }, { text: "Include photo", onPress: () => setIncludePhoto(true) }]);
  }

  async function share() {
    if (sharing || (usePhoto && photoState === "pending")) return;
    setSharing(true); setShareError(null);
    try {
      if (Platform.OS === "web") throw new Error("Image sharing is available in the mobile app.");
      const [Sharing, Shot] = await Promise.all([import("expo-sharing"), import("react-native-view-shot")]);
      if (!(await Sharing.isAvailableAsync())) throw new Error("Sharing is not available on this device.");
      await new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() => r())));
      const uri = await Shot.captureRef(cardRef, { format: "png", quality: 1, result: "tmpfile" });
      await Sharing.shareAsync(uri, { mimeType: "image/png", UTI: "public.png", dialogTitle: "Share your summit" });
    } catch (e) {
      setShareError(e instanceof Error ? e.message : "The image could not be shared.");
    } finally { setSharing(false); }
  }

  return (
    <View style={{ gap: SP.lg }} testID="legacy-celebration">
      <View ref={cardRef} collapsable={false} style={d.shareCard}>
        {usePhoto && photoState !== "fallback" ? <PrivatePhoto photoRef={photo} style={{ width: "100%", height: 230 }} label="Your private summit photo"
            onResolved={() => setPhotoState("ready")} onFailed={() => setPhotoState("fallback")} />
          : <PeakArt name={peaks[0]?.name ?? "Summit"} height={230} rounded={0} />}
        <View style={d.shareBody}>
          <Text style={d.brand}>SUMMITREADY · MOUNTAIN LEGACY</Text>
          <Text style={d.shareTitle} numberOfLines={2} adjustsFontSizeToFit>{headline}</Text>
          <Text style={d.shareSub}>{peaks.length === 1 && peaks[0].elevationM !== null ? `${formatMetres(peaks[0].elevationM)} · ` : ""}{totalSummits} unique summits collected</Text>
        </View>
      </View>
      {badges.length ? (
        <View style={{ gap: SP.sm }}>
          <Text style={d.eyebrow}>NEW IN YOUR LEGACY</Text>
          {badges.map(b => (
            <View key={b.id} style={d.badge} testID={`legacy-new-badge-${b.id}`}>
              <View style={d.badgeMark}><Award size={18} color={t.accentInk} /></View>
              <View style={{ flex: 1 }}><Text style={d.date}>{b.title}</Text><Text style={d.metaSmall}>{b.description}</Text></View>
            </View>
          ))}
        </View>
      ) : null}
      {photo ? (
        <LButton compact variant="quiet" testID="legacy-celebration-photo-toggle"
          label={includePhoto ? "Use branded artwork instead" : "Include my photo"} icon={<Camera size={13} color={t.textMuted} />} onPress={togglePhoto} />
      ) : null}
      {usePhoto && photoState === "fallback" ? <Text style={d.metaSmall}>Your photo could not be loaded, so the branded artwork will be shared.</Text> : null}
      {shareError ? <Notice tone="warn" text={shareError} /> : null}
      <LButton testID="legacy-celebration-share" label={sharing ? "Preparing image…" : usePhoto && photoState === "pending" ? "Loading photo…" : "Share image"} variant="secondary" icon={<Share2 size={15} color={t.textStrong} />} onPress={() => void share()} disabled={sharing || (usePhoto && photoState === "pending")} />
      <Text style={d.metaSmall}>Sharing creates an image only you send. Nothing is posted to the community.</Text>
      <LButton label="Back to my legacy" onPress={onDone} />
    </View>
  );
}

const make_d = (t: LegacyTheme) => StyleSheet.create({
  name: { ...TYPE.hero, fontSize: 32, lineHeight: 36, color: t.text },
  meta: { ...TYPE.small, color: t.textMuted, marginTop: 4 },
  count: { ...TYPE.eyebrow, color: t.accentText, marginTop: SP.sm },
  card: { padding: SP.md, gap: 8 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: SP.sm },
  date: { ...TYPE.bodyBold, color: t.text },
  source: { ...TYPE.eyebrow, fontSize: 9, color: t.textDim },
  body: { ...TYPE.small, color: t.textStrong },
  notes: { fontFamily: "Inter_400Regular", fontSize: 13.5, lineHeight: 20, color: t.textMuted, fontStyle: "italic" },
  metaSmall: { ...TYPE.caption, color: t.textDim, lineHeight: 16 },
  photo: { width: 92, height: 92, borderRadius: 8 },
  actions: { flexDirection: "row", gap: SP.sm, marginTop: 4 },
  dupe: { gap: 6, paddingTop: SP.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.hairline },
  shareCard: { borderRadius: 14, overflow: "hidden", backgroundColor: t.bg, borderWidth: 1, borderColor: t.accentLine },
  shareBody: { padding: SP.lg, marginTop: -64 },
  brand: { ...TYPE.eyebrow, color: t.accentText, letterSpacing: 2 },
  shareTitle: { ...TYPE.hero, fontSize: 36, lineHeight: 40, color: t.text, marginTop: 6 },
  shareSub: { ...TYPE.small, color: t.textMuted, marginTop: 4 },
  eyebrow: { ...TYPE.eyebrow, color: t.textMuted },
  badge: { flexDirection: "row", gap: SP.md, alignItems: "center", padding: SP.md, borderRadius: 10, backgroundColor: t.accentDim, borderWidth: 1, borderColor: t.accentLine },
  badgeMark: { width: 38, height: 38, borderRadius: 19, backgroundColor: t.accent, alignItems: "center", justifyContent: "center" },
});
