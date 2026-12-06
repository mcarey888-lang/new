/**
 * Sync review surfaces for Mountain Legacy: private photo rendering, 409
 * conflict comparison, recording checks and private photo storage cleanup.
 */
import React, { useRef, createContext, useContext, useEffect, useMemo, useState } from "react";
import { Alert, Platform, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { conflictChanges } from "./legacyReviewHelpers";
import { Image as ExpoImage, type ImageStyle } from "expo-image";
import { ImageOff } from "lucide-react-native";
import type { GpsLegacyOuting, LegacyOuting } from "@workspace/mountain-legacy";
import { SP, TYPE } from "@/constants/tokens";
import { canKeepBoth, canKeepLocal, type LegacyConflict, type LegacyConflictChoice } from "@/utils/mountainLegacyStore";
import { formatLegacyDate, formatMetres, gpsSourceLabel, type LegacyInventory, type LegacyVerification } from "./legacyModel";
import { Disclosure, LButton, Notice, Panel, Pill, SkeletonBlock, useLegacyTheme, type LegacyTheme } from "./LegacyParts";

/* ── Private photo resolver ────────────────────────────────────────────── */
const PhotoResolverContext = createContext<((ref: string) => Promise<string>) | null>(null);
export const LegacyPhotoProvider = PhotoResolverContext.Provider;

export function PrivatePhoto({ photoRef, style, label = "Private memory photo", onResolved, onFailed }: {
  photoRef: string; style: ImageStyle; label?: string; onResolved?: () => void; onFailed?: () => void;
}) {
  const failedRef = useRef(onFailed); failedRef.current = onFailed;
  const resolve = useContext(PhotoResolverContext);
  const t = useLegacyTheme();
  const [uri, setUri] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    setUri(null); setFailed(false);
    if (!resolve) { setFailed(true); failedRef.current?.(); return; }
    resolve(photoRef).then(u => { if (live) setUri(u); }, () => { if (live) { setFailed(true); failedRef.current?.(); } });
    return () => { live = false; };
  }, [photoRef, resolve]);
  if (failed) return (
    <View style={[style as object, { alignItems: "center", justifyContent: "center", backgroundColor: t.panelSub }]} accessibilityLabel="Photo unavailable offline">
      <ImageOff size={18} color={t.textDim} />
    </View>
  );
  if (!uri) return <SkeletonBlock height={(style as { height?: number }).height ?? 80} style={style as object} />;
  return <ExpoImage source={{ uri }} style={style} contentFit="cover" accessibilityLabel={label} onLoad={onResolved} onError={() => { setFailed(true); failedRef.current?.(); }} cachePolicy="none" />;
}

/* ── Conflict compare & resolve ────────────────────────────────────────── */
export function describe(o: LegacyOuting | null): string[] {
  if (!o) return ["No longer on the server"];
  if (o.deleted) return [o.mergedInto ? "Merged into another outing" : "Deleted"];
  return [
    o.peaks.map(p => p.name).join(", "),
    formatLegacyDate(o.date),
    o.gain.source === "unknown" ? "Gain unknown" : `${formatMetres(o.gain.metres)} ${o.gain.source === "manual" ? "self-reported" : "route estimate"}`,
    o.route || "No route",
    `${o.notes ? `${o.notes.length} characters of notes` : "No notes"} · ${o.photos.length} photos`,
    `Edited ${new Date(o.updatedAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}`,
  ];
}

export function ConflictResolver({ conflicts, onResolve }: {
  conflicts: LegacyConflict[]; onResolve: (id: string, choice: LegacyConflictChoice) => Promise<void>;
}) {
  const t = useLegacyTheme();
  const s = useMemo(() => make(t), [t]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const narrow = useWindowDimensions().width < 600;
  if (!conflicts.length) return null;
  const act = (id: string, choice: LegacyConflictChoice) => {
    setBusy(id); setError(null);
    onResolve(id, choice).catch(e => setError(e instanceof Error ? e.message : "Not resolved. Both copies are still kept.")).finally(() => setBusy(null));
  };
  return (
    <View style={{ gap: SP.sm }} testID="legacy-conflicts">
      <Text style={s.title}>Needs your decision</Text>
      <Text style={s.helper}>Changed on another device too. Nothing is overwritten until you choose.</Text>
      <Disclosure label="What happens when I choose">Both versions are archived on this device whichever you pick. A deleted outing is never brought back under its old identity; keeping both saves yours as a new outing.</Disclosure>
      {error ? <Notice tone="error" text={error} /> : null}
      {conflicts.map(c => {
        const deletedRace = !c.server || c.server.deleted || c.local.deleted;
        return (
          <Panel key={c.id} testID={`legacy-conflict-${c.id}`}>
            <View style={{ padding: SP.md, gap: SP.md }}>
              {deletedRace ? <Pill label="Deletion race" tone={t.warning} /> : null}
              <Text style={s.strong}>{c.local.peaks.map(p => p.name).join(", ") || "Outing"}</Text>
              {(() => {
                const rows = conflictChanges(c.local, c.server);
                if (!rows.length) return <Text style={s.line}>The details match; only the edit times differ.</Text>;
                return rows.map(r => (
                  <View key={r.field} style={{ gap: 4 }} accessibilityLabel={`${r.field}. On this device: ${r.mine}. On your account: ${r.server}.`}>
                    <Text style={s.eyebrow}>{r.field.toUpperCase()}</Text>
                    <View style={[s.compare, narrow && { flexDirection: "column" }]}>
                      <View style={s.side}><Text style={s.line}>On this device</Text><Text style={s.body}>{r.mine}</Text></View>
                      <View style={s.side}><Text style={s.line}>On your account</Text><Text style={s.body}>{r.server}</Text></View>
                    </View>
                  </View>
                ));
              })()}
              <Text style={s.line}>{`Edited here ${new Date(c.local.updatedAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}`}{c.server ? ` · on your account ${new Date(c.server.updatedAt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" })}` : ""}</Text>
              <View style={{ gap: 6 }}>
                <LButton compact variant="secondary" label={c.server?.deleted || !c.server ? "Keep deletion from server" : "Keep server version"} testID={`legacy-conflict-server-${c.id}`}
                  disabled={busy === c.id} onPress={() => act(c.id, "server")} />
                <LButton compact variant="secondary" label={c.local.deleted ? "Keep my deletion" : "Keep mine (apply on top)"} testID={`legacy-conflict-local-${c.id}`}
                  disabled={busy === c.id || !canKeepLocal(c)} onPress={() => act(c.id, "local")}
                  accessibilityHint={canKeepLocal(c) ? undefined : "Unavailable: a deleted outing is never restored under its old identity"} />
                <LButton compact variant="secondary" label="Keep both as separate outings" testID={`legacy-conflict-both-${c.id}`}
                  disabled={busy === c.id || !canKeepBoth(c)} onPress={() => act(c.id, "both")} />
              </View>
              {!canKeepLocal(c) ? <Text style={s.helper}>The other copy was deleted. A deleted outing is never brought back under the same identity; keep both to save yours as a new outing.</Text> : null}
            </View>
          </Panel>
        );
      })}
    </View>
  );
}

/* ── Recording checks ──────────────────────────────────────────────────── */
export function RecordingChecks({ gps, onVerify }: { gps: GpsLegacyOuting[]; onVerify: (hikeId: string) => Promise<LegacyVerification> }) {
  const t = useLegacyTheme();
  const s = useMemo(() => make(t), [t]);
  // Only owned device recordings that have a backup hikeId (sourceId) can be checked.
  const own = gps.filter(g => !!g.sourceId && (g.gainSource ?? "gps") === "gps" && (!g.context || g.context === "outdoor") && !g.validated).slice(0, 8);
  const [results, setResults] = useState<Record<string, LegacyVerification | { error: string } | "busy">>({});
  if (!own.length) return null;
  const check = (g: GpsLegacyOuting) => {
    const id = g.sourceId!;
    setResults(r => ({ ...r, [g.id]: "busy" }));
    onVerify(id).then(v => setResults(r => ({ ...r, [g.id]: v })),
      e => setResults(r => ({ ...r, [g.id]: { error: e instanceof Error ? e.message : "Check unavailable. Try again later." } })));
  };
  return (
    <View style={{ gap: SP.sm }} testID="legacy-recording-checks">
      <Text style={s.title}>Recording checks</Text>
      <Text style={s.helper}>Check whether a backed-up GPS hike can count on tables. Only newer recordings qualify.</Text>
      <Disclosure label="Who qualifies and what it checks">Sync first. Only recordings made after you joined the tables and after your eligibility date can qualify; older history is never backfilled. This is software validation of the track only. It is not device attestation and cannot prove a physical sensor recorded it.</Disclosure>
      {own.map(g => {
        const r = results[g.id];
        return (
          <Panel key={g.id}>
            <View style={{ padding: SP.md, gap: 6 }}>
              <View style={s.rowBetween}>
                <Text style={s.strong}>{g.datePrecision === "unknown" ? "Date unknown" : new Date(g.date).toLocaleDateString("en-GB", { dateStyle: "medium" })}</Text>
                <Text style={s.line}>{g.ascentM !== null ? `${formatMetres(g.ascentM)} · ${gpsSourceLabel(g)}` : "Gain not recorded"}</Text>
              </View>
              {r && r !== "busy" ? ("error" in r ? <Notice tone="warn" text={r.error} /> : (
                <View testID={`legacy-verify-result-${g.id}`} style={{ gap: 4 }}>
                  <Pill label={r.eligible ? "Eligible from now on tables" : `Not eligible (${r.status.replace(/_/g, " ")})`} tone={r.eligible ? t.accentText : t.warning} />
                  <Text style={s.line}>Software check of the recorded track only. Not sensor-attested.</Text>
                  {r.reasons.map((reason, i) => <Text key={i} style={s.line}>{reason}</Text>)}
                </View>
              )) : null}
              <LButton compact variant="quiet" label={r === "busy" ? "Checking…" : "Check this recording"} disabled={r === "busy"} onPress={() => check(g)} testID={`legacy-verify-${g.id}`} />
            </View>
          </Panel>
        );
      })}
    </View>
  );
}

/* ── Private photo storage ─────────────────────────────────────────────── */
export function PhotoStorage({ load, onDelete, backlog, pending = [], onDiscardPending }: {
  load: () => Promise<LegacyInventory>; onDelete: (photoId: string) => Promise<"deleted" | "in-use">; backlog: number;
  pending?: { photoId: string; state: string; sizeBytes: number | null }[];
  onDiscardPending?: (photoId: string) => Promise<"deleted" | "in-use">;
}) {
  const t = useLegacyTheme();
  const s = useMemo(() => make(t), [t]);
  const [inv, setInv] = useState<LegacyInventory | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "error">("idle");
  const [note, setNote] = useState<string | null>(null);
  const fetchInv = () => { setState("loading"); load().then(v => { setInv(v); setState("idle"); }, () => setState("error")); };
  const remove = (photoId: string) => {
    const go = () => onDelete(photoId).then(r => {
      setNote(r === "in-use" ? "That photo is still used by an outing, so it was kept." : "Photo removed from your private storage.");
      fetchInv();
    }, () => setNote("Could not remove the photo. Try again."));
    const msg = "This permanently removes the backed-up copy. It is not attached to any outing.";
    if (Platform.OS === "web") { if (window.confirm(msg)) void go(); return; }
    Alert.alert("Remove unused photo?", msg, [{ text: "Cancel", style: "cancel" }, { text: "Remove", style: "destructive", onPress: () => void go() }]);
  };
  const unused = inv?.photos.filter(p => !p.referenced) ?? [];
  return (
    <View style={{ gap: SP.sm }} testID="legacy-photo-storage">
      <Text style={s.title}>Photo backup</Text>
      <Text style={s.helper}>Private to your account.{backlog ? ` ${backlog} waiting to back up.` : ""}</Text>
      <Disclosure label="Backup details">Photos back up privately to your account, up to 5 MB each and 20 per outing. Originals stay on this device until the backup and its outing are confirmed.</Disclosure>
      {state === "error" ? <Notice tone="warn" text="Photo storage could not be loaded." /> : null}
      {inv ? (
        <Panel><View style={{ padding: SP.md, gap: SP.sm }}>
          <Text style={s.strong}>{(inv.usedBytes / 1048576).toFixed(1)} MB of {(inv.quotaBytes / 1048576).toFixed(0)} MB · {inv.photos.length} of {inv.maxPhotos} photos</Text>
          <View style={s.track} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(inv.usedBytes / inv.quotaBytes * 100) }}>
            <View style={[s.fill, { width: `${Math.min(100, Math.max(1.5, inv.usedBytes / inv.quotaBytes * 100))}%` }]} />
          </View>
          {unused.length ? unused.map(p => (
            <View key={p.photoId} style={s.rowBetween}>
              <Text style={s.line}>Unused photo · {(p.sizeBytes / 1048576).toFixed(1)} MB · {p.state}</Text>
              <LButton compact variant="quiet" label="Remove" onPress={() => remove(p.photoId)} testID={`legacy-photo-delete-${p.photoId}`} />
            </View>
          )) : <Text style={s.line}>No unused photos. Photos still attached to an outing are never removed here.</Text>}
        </View></Panel>
      ) : null}
      {pending.length && onDiscardPending ? (
        <Panel><View style={{ padding: SP.md, gap: SP.sm }} testID="legacy-pending-uploads">
          <Text style={s.strong}>Waiting to back up</Text>
          <Disclosure label="What clearing does">Clearing only releases this upload's reservation. It does not stop backup permanently: the photo stays on this device and in its outing, and backup tries again on the next sync.</Disclosure>
          {pending.map(p => (
            <View key={p.photoId} style={s.rowBetween}>
              <Text style={s.line}>Pending upload · {p.sizeBytes ? `${(p.sizeBytes / 1048576).toFixed(1)} MB · ` : ""}{p.state}</Text>
              <LButton compact variant="quiet" label="Clear and retry later" testID={`legacy-pending-discard-${p.photoId}`}
                onPress={() => void onDiscardPending(p.photoId).then(r => setNote(r === "in-use" ? "That upload is already used by an outing, so it was kept." : "Upload reservation cleared. It will try again on the next sync; your original is untouched."), () => setNote("Could not clear the upload. Try again."))} />
            </View>
          ))}
        </View></Panel>
      ) : null}
      {note ? <Notice text={note} /> : null}
      <LButton compact variant="secondary" label={state === "loading" ? "Loading…" : inv ? "Refresh storage" : "Show storage"} disabled={state === "loading"} onPress={fetchInv} testID="legacy-photo-inventory" />
    </View>
  );
}

const make = (t: LegacyTheme) => StyleSheet.create({
  title: { ...TYPE.heading, color: t.text },
  helper: { ...TYPE.caption, color: t.textDim, lineHeight: 16 },
  eyebrow: { ...TYPE.eyebrow, color: t.accentText, fontSize: 10 },
  strong: { ...TYPE.bodyBold, color: t.text },
  body: { ...TYPE.small, color: t.textStrong },
  line: { ...TYPE.caption, color: t.textMuted, lineHeight: 16 },
  compare: { flexDirection: "row", gap: SP.sm },
  side: { flex: 1, gap: 3, padding: SP.sm, borderRadius: 8, backgroundColor: t.panelSub, borderWidth: 1, borderColor: t.border },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: SP.sm, flexWrap: "wrap" },
  track: { height: 6, borderRadius: 3, backgroundColor: t.border, overflow: "hidden" },
  fill: { height: 6, borderRadius: 3, backgroundColor: t.accent },
});
