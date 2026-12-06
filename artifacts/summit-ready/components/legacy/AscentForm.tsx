import React, { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import * as Crypto from "expo-crypto";
import { ChevronDown, ImagePlus, X } from "lucide-react-native";
import { HIT } from "@/constants/tokens";
import { isFormDirty, type FormSnapshot } from "./legacyReviewHelpers";
import {
  legacyOutingSchema, normalisePeakId, potentialLegacyDuplicates,
  type GpsLegacyOuting, type LegacyDate, type LegacyOuting, type LegacyPeak,
} from "@workspace/mountain-legacy";
import { SP, TYPE } from "@/constants/tokens";
import { buildLegacyDate, formatMetres, type LegacyRoute, type LegacyRouteEstimates } from "./legacyModel";
import { PrivatePhoto } from "./LegacySync";
import { LEGACY_PHOTO_MAX_BYTES, photoContentType } from "@/utils/mountainLegacyStore";
import { legacyPhotoDir } from "./legacyPhotoStorage";
import { Disclosure, Field, Notice, LButton, Segmented, useLegacyTheme, type LegacyTheme } from "./LegacyParts";
import { SummitSearch } from "./SummitSearch";

type Precision = LegacyDate["precision"];
const PRECISIONS: { value: Precision; label: string }[] = [
  { value: "day", label: "Day" }, { value: "month", label: "Month" }, { value: "year", label: "Year" }, { value: "unknown", label: "Unknown" },
];

/** Copies a picked image into app documents so it survives cache clearing. Device-only. */
async function persistPhoto(uri: string, ownerId: string): Promise<string> {
  if (Platform.OS === "web") return uri;
  const fs = await import("expo-file-system/legacy");
  if (!fs.documentDirectory) return uri;
  const dir = legacyPhotoDir(fs.documentDirectory, ownerId);
  await fs.makeDirectoryAsync(dir, { intermediates: true }).catch(() => {});
  const ext = uri.split("?")[0].split(".").pop()?.slice(0, 5) || "jpg";
  const dest = `${dir}${Crypto.randomUUID()}.${ext}`;
  await fs.copyAsync({ from: uri, to: dest });
  return dest;
}

export function AscentForm({
  initial, initialPeaks = [], outings, gps, ownerId, collectedIds, onSave, onCancel, loadRoutes, onDirtyChange,
}: {
  /** Reports unsaved changes so the parent can guard header/system navigation. */
  onDirtyChange?: (dirty: boolean) => void;
  loadRoutes?: (mountainId: string) => Promise<LegacyRouteEstimates>;
  initial?: LegacyOuting | null;
  initialPeaks?: LegacyPeak[];
  outings: LegacyOuting[];
  gps: GpsLegacyOuting[];
  ownerId: string;
  collectedIds: Set<string>;
  onSave: (outing: LegacyOuting) => Promise<void>;
  onCancel: () => void;
}) {
  const t = useLegacyTheme();
  const f = useMemo(() => make_f(t), [t]);
  const d = initial?.date;
  const parts = d && d.precision !== "unknown" ? d.value.split("-") : [];
  const [peaks, setPeaks] = useState<LegacyPeak[]>(initial?.peaks ?? initialPeaks);
  const [precision, setPrecision] = useState<Precision>(d?.precision ?? "unknown");
  const [year, setYear] = useState(parts[0] ?? "");
  const [month, setMonth] = useState(parts[1] ?? "");
  const [day, setDay] = useState(parts[2] ?? "");
  const [gainKnown, setGainKnown] = useState<"unknown" | "manual" | "route">(initial?.gain.source === "manual" ? "manual" : initial?.gain.source === "route_estimate" ? "route" : "unknown");
  const [routeState, setRouteState] = useState<LegacyRouteEstimates | "loading" | "error" | null>(null);
  const [picked, setPicked] = useState<LegacyRoute | null>(null);
  const [gain, setGain] = useState(initial?.gain.source === "manual" ? String(initial.gain.metres) : "");
  const [distance, setDistance] = useState(initial?.distanceKm != null ? String(initial.distanceKm) : "");
  const [route, setRoute] = useState(initial?.route ?? "");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [photos, setPhotos] = useState<string[]>(initial?.photos ?? []);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const [showDay, setShowDay] = useState(!!(initial && (initial.route || initial.distanceKm != null || initial.gain.source !== "unknown")));
  const [showMemories, setShowMemories] = useState(!!(initial && (initial.notes || initial.photos.length)));
  const snapshot: FormSnapshot = { peakIds: peaks.map(p => normalisePeakId(p.id)), precision, year, month, day, gainKnown, gain,
    pickedRouteId: picked?.id ?? null, distance, route, notes, photos };
  const baseline = useRef(snapshot);
  const saved = useRef(false);
  const dirty = !saved.current && isFormDirty(snapshot, baseline.current, !initial);
  const dirtyCb = useRef(onDirtyChange); dirtyCb.current = onDirtyChange;
  useEffect(() => { dirtyCb.current?.(dirty); }, [dirty]);
  /* Owner fence: a picker or save that resolves after this form is gone
     (owner switch, cancel) must not write state or attach photos. */
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  function toggle(p: LegacyPeak) {
    const id = normalisePeakId(p.id);
    setPeaks(cur => cur.some(x => normalisePeakId(x.id) === id) ? cur.filter(x => normalisePeakId(x.id) !== id) : [...cur, p].slice(0, 100));
  }

  async function addPhotos() {
    if (picking || photos.length >= 20) return;
    setPicking(true);
    try {
      const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!permission.granted) { Alert.alert("Photo access needed", "Allow photo access to keep pictures with this memory."); return; }
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], allowsMultipleSelection: true, selectionLimit: 20 - photos.length, quality: 0.85 });
      if (result.canceled || !alive.current) return;
      const accepted = result.assets.filter(a => (a.fileSize == null || a.fileSize <= LEGACY_PHOTO_MAX_BYTES) &&
        (Platform.OS === "web" || photoContentType(a.uri) !== null || a.mimeType === "image/jpeg" || a.mimeType === "image/png" || a.mimeType === "image/webp"));
      if (accepted.length < result.assets.length) Alert.alert("Some photos skipped", "Each photo must be a JPEG, PNG or WebP of 5 MB or less.");
      const saved = await Promise.all(accepted.map(a => persistPhoto(a.uri, ownerId)));
      if (!alive.current) return;
      setPhotos(cur => [...new Set([...cur, ...saved])].slice(0, 20));
    } catch {
      Alert.alert("Photo not added", "That photo could not be kept on this device. Please try again.");
    } finally { if (alive.current) setPicking(false); }
  }

  useEffect(() => {
    if (gainKnown !== "route" || !loadRoutes || peaks.length !== 1) { setRouteState(null); return; }
    let live = true;
    setRouteState("loading");
    loadRoutes(peaks[0].id).then(r => { if (live && alive.current) setRouteState(r); }, () => { if (live && alive.current) setRouteState("error"); });
    return () => { live = false; };
  }, [gainKnown, loadRoutes, peaks]);

  function build(): LegacyOuting | null {
    if (gainKnown === "route" && !picked && initial?.gain.source !== "route_estimate") { setError("Choose one of the listed published routes, or set gain to Not known."); return null; }
    const now = new Date().toISOString();
    const distanceKm = distance.trim() ? Number(distance.replace(",", ".")) : null;
    const metres = Number(gain);
    if (gainKnown === "manual" && (!gain.trim() || !Number.isInteger(metres))) { setError("Enter your recorded gain in whole metres, or choose Unknown."); return null; }
    if (distanceKm !== null && !Number.isFinite(distanceKm)) { setError("Distance must be a number in kilometres."); return null; }
    const parsed = legacyOutingSchema.safeParse({
      id: initial?.id ?? Crypto.randomUUID(),
      revision: initial ? initial.revision + 1 : 1,
      peaks,
      date: buildLegacyDate(precision, year, month, day),
      gain: gainKnown === "manual" ? { source: "manual", metres }
        : gainKnown === "route" && picked ? { source: "route_estimate", metres: picked.ascentM, routeId: picked.id, evidence: picked.evidence }
        : gainKnown === "route" && initial?.gain.source === "route_estimate" ? initial.gain : { source: "unknown" },
      distanceKm, route: route.trim(), notes: notes.trim(), photos,
      createdAt: initial?.createdAt ?? now, updatedAt: now,
      deleted: false, mergedInto: null, linkedGpsId: initial?.linkedGpsId ?? null, mergedOriginals: initial?.mergedOriginals ?? [],
    });
    if (!parsed.success) {
      setError(peaks.length === 0 ? "Choose at least one summit from the catalogue." : parsed.error.issues[0]?.message ?? "Check the details and try again.");
      return null;
    }
    return parsed.data;
  }

  async function commit(outing: LegacyOuting) {
    setBusy(true);
    try { await onSave(outing); saved.current = true; dirtyCb.current?.(false); }
    catch (e) { if (alive.current) setError(e instanceof Error ? e.message : "Could not save. Your entry is still here."); }
    finally { if (alive.current) setBusy(false); }
  }

  function submit() {
    setError(null);
    const outing = build();
    if (!outing) return;
    const dupes = potentialLegacyDuplicates(outing, outings, gps);
    if (dupes.length === 0) { void commit(outing); return; }
    const msg = `${dupes.length} existing ${dupes.length === 1 ? "record looks" : "records look"} similar (${dupes[0].reason.toLowerCase()}). Save as a separate ascent? You can merge or link it from the summit page later.`;
    if (Platform.OS === "web") { if (window.confirm(msg)) void commit(outing); return; }
    Alert.alert("Possible duplicate", msg, [{ text: "Cancel", style: "cancel" }, { text: "Save separately", onPress: () => void commit(outing) }]);
  }

  function cancel() {
    if (!dirty) { onCancel(); return; }
    const title = "Discard this entry?", body = "Your unsaved changes will be lost. Nothing already in your legacy is affected.";
    if (Platform.OS === "web") { if (window.confirm(`${title}\n\n${body}`)) onCancel(); return; }
    Alert.alert(title, body, [{ text: "Keep editing", style: "cancel" }, { text: "Discard", style: "destructive", onPress: onCancel }]);
  }

  const section = (label: string, open: boolean, set: (v: boolean) => void, summary: string, testID: string) => (
    <Pressable onPress={() => set(!open)} style={f.sectionToggle} accessibilityRole="button" accessibilityState={{ expanded: open }}
      accessibilityLabel={`${label}. ${summary}`} testID={testID}>
      <View style={{ flex: 1 }}><Text style={f.step}>{label}</Text><Text style={f.helper}>{summary}</Text></View>
      <ChevronDown size={16} color={t.accent} style={open ? { transform: [{ rotate: "180deg" }] } : undefined} />
    </Pressable>
  );
  const daySummary = [route.trim() && "Route added", distance.trim() && "Distance added", gainKnown !== "unknown" && "Gain set"].filter(Boolean).join(" · ") || "Optional: route, distance and elevation gain";
  const memSummary = [notes.trim() && "Notes added", photos.length && `${photos.length} ${photos.length === 1 ? "photo" : "photos"}`].filter(Boolean).join(" · ") || "Optional: notes and private photos";

  return (
    <View style={{ gap: SP.xl }} testID="legacy-ascent-form">
      <View style={{ gap: SP.sm }}>
        <Text style={f.step}>SUMMITS ON THIS OUTING</Text>
        {peaks.length ? (
          <View style={f.selected}>
            {peaks.map(p => (
              <Pressable key={p.id} onPress={() => toggle(p)} style={f.tag} hitSlop={HIT.slop} accessibilityRole="button" accessibilityLabel={`Remove ${p.name}`}>
                <Text style={f.tagText}>{p.name}</Text><X size={12} color={t.accentInk} />
              </Pressable>
            ))}
          </View>
        ) : null}
        <SummitSearch selected={peaks} onToggle={toggle} collectedIds={collectedIds} testID="legacy-form-search" />
      </View>

      <View style={{ gap: SP.sm }}>
        <Text style={f.step}>WHEN</Text>
        <Segmented options={PRECISIONS} value={precision} onChange={setPrecision} />
        {precision !== "unknown" ? (
          <View style={f.dateRow}>
            {precision === "day" ? <View style={{ flex: 1 }}><Field label="Day" value={day} onChangeText={setDay} keyboardType="number-pad" maxLength={2} placeholder="DD" testID="legacy-date-day" /></View> : null}
            {precision !== "year" ? <View style={{ flex: 1 }}><Field label="Month" value={month} onChangeText={setMonth} keyboardType="number-pad" maxLength={2} placeholder="MM" testID="legacy-date-month" /></View> : null}
            <View style={{ flex: 1.4 }}><Field label="Year" value={year} onChangeText={setYear} keyboardType="number-pad" maxLength={4} placeholder="YYYY" testID="legacy-date-year" /></View>
          </View>
        ) : <Text style={f.helper}>That is fine. Old memories rarely come with a date.</Text>}
      </View>

      {section("ROUTE AND ASCENT", showDay, setShowDay, daySummary, "legacy-form-day-toggle")}
      {showDay ? <View style={{ gap: SP.md }}>
        <Field label="Route (optional)" value={route} onChangeText={setRoute} placeholder="e.g. Striding Edge from Glenridding" maxLength={500} testID="legacy-route" />
        <Field label="Distance in km (optional)" value={distance} onChangeText={setDistance} keyboardType="decimal-pad" placeholder="—" testID="legacy-distance" />
        <Text style={f.fieldLabel}>ELEVATION GAIN</Text>
        <Segmented options={[{ value: "unknown", label: "Not known" }, { value: "manual", label: "I recorded it" }, ...(loadRoutes ? [{ value: "route" as const, label: "Route estimate" }] : [])]} value={gainKnown} onChange={v => { setGainKnown(v); setPicked(null); }} />
        {gainKnown === "route" ? (
          <View style={{ gap: SP.sm }} testID="legacy-route-estimates">
            {initial?.gain.source === "route_estimate" && !picked ? <Text style={f.helper}>Current: {formatMetres(initial.gain.metres)} route estimate. {initial.gain.evidence}</Text> : null}
            {peaks.length !== 1 ? <Text style={f.helper}>Route estimates are available only when one summit is selected.</Text>
              : routeState === "loading" ? <Text style={f.helper}>Looking for published routes…</Text>
              : routeState === "error" ? <Notice tone="warn" text="Route estimates could not be loaded. Gain stays unknown unless you choose otherwise." />
              : routeState && routeState.status === "available" ? routeState.routes.map(r => (
                <Pressable key={r.id} onPress={() => setPicked(r)} style={[f.routeOption, picked?.id === r.id && f.routeOn]} accessibilityRole="radio"
                  accessibilityState={{ selected: picked?.id === r.id }} accessibilityLabel={`${r.name}, ${r.ascentM} metres route ascent`} testID={`legacy-route-${r.id}`}>
                  <Text style={f.routeName}>{r.name} · {formatMetres(r.ascentM)} ascent</Text>
                  <Text style={f.helper}>{r.evidence}</Text>
                </Pressable>
              ))
              : routeState ? <Notice tone="warn" testID="legacy-route-unavailable" text={`Route estimate unavailable. ${routeState.reason}`} /> : null}
            <Text style={f.helper}>Uses the route's published ascent, never the summit's height. Labelled as an estimate.</Text>
          </View>
        ) : gainKnown === "manual" ? (
          <Field label="Gain in metres" value={gain} onChangeText={setGain} keyboardType="number-pad" maxLength={6} testID="legacy-gain"
            hint="Only a figure you actually recorded. It is labelled as self-reported." />
        ) : <Text style={f.helper}>Unknown gain is kept honestly as unknown — it never turns into a guess.</Text>}
      </View> : null}

      {section("PHOTOS AND MEMORIES", showMemories, setShowMemories, memSummary, "legacy-form-memories-toggle")}
      {showMemories ? <View style={{ gap: SP.md }}>
        <Field label="Notes (optional)" value={notes} onChangeText={setNotes} multiline maxLength={10000} placeholder="Who you were with, the weather, what you saw." testID="legacy-notes" />
        <View style={f.photos}>
          {photos.map(uri => (
            <View key={uri} style={f.photo}>
              <PrivatePhoto photoRef={uri} style={{ width: 88, height: 88 }} label="Memory photo" />
              <Pressable onPress={() => setPhotos(cur => cur.filter(x => x !== uri))} style={f.photoX} accessibilityRole="button" accessibilityLabel="Remove photo" testID="legacy-remove-photo">
                <View style={f.photoXDot}><X size={14} color={t.text} /></View>
              </Pressable>
            </View>
          ))}
          {photos.length < 20 ? (
            <Pressable onPress={() => void addPhotos()} style={[f.photo, f.addPhoto]} accessibilityRole="button" accessibilityLabel="Add photos" testID="legacy-add-photos" disabled={picking}>
              <ImagePlus size={20} color={t.accent} />
            </Pressable>
          ) : null}
        </View>
        <Text style={f.helper}>Photos stay private to you.</Text>
        <Disclosure label="Photo details">Kept on this device and backed up only to your own account. JPEG, PNG or WebP, up to 5 MB each, 20 per outing. Removing a photo here never deletes it from other outings.</Disclosure>
      </View> : null}

      {error ? <Notice tone="error" text={error} testID="legacy-form-error" /> : null}
      <View style={{ gap: SP.sm }}>
        <LButton label={busy ? "Saving…" : initial ? "Save changes" : "Add to my legacy"} onPress={submit} disabled={busy} />
        <LButton label="Cancel" variant="quiet" onPress={cancel} disabled={busy} testID="legacy-form-cancel" />
      </View>
    </View>
  );
}

const make_f = (t: LegacyTheme) => StyleSheet.create({
  step: { ...TYPE.eyebrow, color: t.accentText, letterSpacing: 1.6 },
  fieldLabel: { ...TYPE.eyebrow, color: t.textMuted },
  helper: { ...TYPE.caption, color: t.textDim, lineHeight: 16 },
  selected: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  tag: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, minHeight: 44, borderRadius: 22, backgroundColor: t.accent },
  tagText: { ...TYPE.smallBold, color: t.accentInk },
  dateRow: { flexDirection: "row", gap: SP.sm },
  routeOption: { padding: SP.md, borderRadius: 8, borderWidth: 1, borderColor: t.border, backgroundColor: t.panelSub, gap: 4 },
  routeOn: { borderColor: t.accent },
  routeName: { ...TYPE.bodyBold, color: t.text },
  photos: { flexDirection: "row", flexWrap: "wrap", gap: SP.sm },
  photo: { width: 88, height: 88, borderRadius: 8, overflow: "hidden", backgroundColor: t.panelSub },
  addPhoto: { alignItems: "center", justifyContent: "center", borderWidth: 1, borderStyle: "dashed", borderColor: t.accentLine },
  photoX: { position: "absolute", top: 0, right: 0, width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  photoXDot: { width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: t.photoLabelSurface },
  sectionToggle: { flexDirection: "row", alignItems: "center", gap: SP.sm, minHeight: 52, paddingHorizontal: SP.md, borderRadius: 10, borderWidth: 1, borderColor: t.border, backgroundColor: t.panel },
});
