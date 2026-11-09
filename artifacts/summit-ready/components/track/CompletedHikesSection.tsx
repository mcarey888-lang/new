import React, { useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { router } from "expo-router";
import { ChevronRight, Footprints, MoreHorizontal } from "lucide-react-native";
import { useApp, type ExploreHike } from "@/context/AppContext";
import { useAuth } from "@clerk/expo";
import { authenticatedJsonHeaders } from "@/utils/authRequest";
import { BASECAMP, TYPE } from "@/constants/tokens";
import { activityApiBase } from "@/utils/activityAudience";
import { deletedRecordingIds } from "@/utils/recordedHikeDeletion";

/** Local completed activities must remain accessible while server sync is down. */
export function CompletedHikesSection() {
  const { exploreHikes, isLoading, logExploreHike, deleteExploreHike } = useApp();
  const { userId, getToken } = useAuth();
  const owner = useRef(userId);
  owner.current = userId;
  const [restoring, setRestoring] = useState(false);
  const [showOptions, setShowOptions] = useState(false);
  const [restoreMessage, setRestoreMessage] = useState<string | null>(null);
  async function restoreBackups() {
    if (!userId) { setRestoreMessage("Sign in to restore your private backups."); return; }
    const originalOwner = userId;
    setRestoring(true); setRestoreMessage(null);
    try {
      const backups: Array<{hikeId:string;snapshot:unknown;deletedAt?:string|null}> = [];
      let cursor:string|null=null;
      for(let page=0;page<200;page++){
        const response=await fetch(`${activityApiBase}/recorded-hikes${cursor?`?cursor=${encodeURIComponent(cursor)}`:""}`,
          {headers:authenticatedJsonHeaders(await getToken({skipCache:true}))});
        if(!response.ok)throw new Error("Private backup page could not load");
        const result=await response.json() as {backups:Array<{hikeId:string;snapshot:unknown}>;nextCursor?:string|null};
        if(owner.current!==originalOwner)return;
        backups.push(...result.backups);
        if(!result.nextCursor){cursor=null;break;}
        if(result.nextCursor===cursor)throw new Error("Private backup pagination did not advance");
        cursor=result.nextCursor;
      }
      if(cursor)throw new Error("More than 20,000 hikes require another restore batch");
      let restored = 0;
      const deleted = await deletedRecordingIds(originalOwner);
      for (const item of backups) {
        if (owner.current !== originalOwner) return;
        if (item.deletedAt) {
          if (exploreHikes.some(h => h.id === item.hikeId)) await deleteExploreHike(item.hikeId);
          continue;
        }
        if (deleted.has(item.hikeId)) continue;
        if (exploreHikes.some(h => h.id === item.hikeId)) continue;
        const snapshot = item.snapshot as unknown as ExploreHike;
        const { id, ...recording } = snapshot;
        await logExploreHike({ ...recording, activityId: recording.activityId ?? id });
        restored++;
      }
      if (owner.current === originalOwner) setRestoreMessage(restored
        ? `${restored} private hike${restored === 1 ? "" : "s"} restored. Existing phone recordings were not replaced.`
        : "No missing hikes among your recent private backups. Existing phone recordings are unchanged.");
    } catch (error) {
      if (owner.current === originalOwner) setRestoreMessage("Private backups could not be loaded. Check your sign-in and connection; your phone recordings are unchanged.");
    } finally { if (owner.current === originalOwner) setRestoring(false); }
  }
  const hikes = useMemo(() => [...exploreHikes].sort((a, b) =>
    b.date.localeCompare(a.date)), [exploreHikes]);
  return (
    <View style={styles.section} testID="you-completed-hikes">
      <View style={styles.toolbar}>
        <Text style={styles.count}>{isLoading ? "" : `${hikes.length} completed ${hikes.length === 1 ? "hike" : "hikes"}`}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Completed hikes options"
          accessibilityState={{ expanded: showOptions }} testID="completed-hikes-options"
          onPress={() => setShowOptions(value => !value)} style={styles.options}>
          <MoreHorizontal size={22} color={BASECAMP.textMuted} />
        </Pressable>
      </View>
      {showOptions && <Pressable accessibilityRole="button" accessibilityLabel="Restore missing recorded hikes from private backups" disabled={restoring}
        onPress={() => { void restoreBackups(); }} style={{ paddingVertical: 12 }}>
        <Text style={{ ...TYPE.body, color: BASECAMP.accent }}>{restoring ? "Restoring…" : "Restore missing hikes from backup"}</Text>
      </Pressable>}
      {restoreMessage && <Text accessibilityRole="alert" style={styles.message}>{restoreMessage}</Text>}
      {isLoading ? <ActivityIndicator color={BASECAMP.accent} accessibilityLabel="Loading completed hikes" />
        : hikes.length === 0 ? <Text style={styles.message}>No completed hikes yet.</Text>
        : hikes.map(hike => (
          <Pressable key={hike.id} style={styles.row}
            testID={`you-completed-hike-${hike.id}`}
            accessibilityRole="button" accessibilityLabel={`Open completed hike: ${hike.name}`}
            onPress={() => router.push({ pathname: "/hike-detail", params: { id: hike.id } })}>
            <View style={styles.icon}><Footprints size={24} color={BASECAMP.accent} /></View>
            <View style={styles.copy}>
              <Text style={styles.name} numberOfLines={2}>{hike.name}</Text>
              <Text style={styles.meta}>{new Date(hike.date).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}</Text>
              <Text style={styles.stats}>{hike.distance.toFixed(1)} km · {Math.round(hike.elevationGain).toLocaleString("en-GB")} m ascent</Text>
            </View>
            <ChevronRight size={18} color={BASECAMP.textMuted} />
          </Pressable>
        ))}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { marginBottom: 20 },
  toolbar: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 },
  count: { ...TYPE.caption, color: BASECAMP.textMuted },
  options: { minHeight: 44, minWidth: 44, alignItems: "center", justifyContent: "center" },
  message: { ...TYPE.body, color: BASECAMP.textMuted, paddingVertical: 8 },
  row: { minHeight: 104, flexDirection: "row", alignItems: "center", gap: 12, padding: 16, marginBottom: 12, backgroundColor: BASECAMP.glass, borderRadius: 16, borderWidth: 1, borderColor: BASECAMP.hairline },
  icon: { width: 48, height: 56, alignItems: "center", justifyContent: "center", borderRadius: 12, backgroundColor: BASECAMP.accentDim },
  copy: { flex: 1, minWidth: 0 },
  name: { ...TYPE.body, color: BASECAMP.textStrong, fontFamily: "Inter_600SemiBold" },
  meta: { ...TYPE.caption, color: BASECAMP.textMuted, marginTop: 4 },
  stats: { ...TYPE.caption, color: BASECAMP.text, marginTop: 8 },
});
