import React, { useEffect, useRef, useState } from "react";
import { Alert, AppState, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import NetInfo from "@react-native-community/netinfo";
import type { OfflineTrackMapProps } from "./offlineMapTypes";
import { OfflineRasterMap } from "./OfflineRasterMap";
import { offlinePacks, prepareOfflinePack } from "./offlineMapRuntime.native";
import { clearOsDayMaps, osDayMapStore } from "../../hooks/useOsDayMap.native";
import { offlineCoverage, type OfflineMapPack } from "../../utils/offlineMapPacks";
import { type CachedTile } from "../../utils/dayCache";
import { formatBytes } from "../../utils/offlineRegions";
import { T } from "../../constants/theme";

export function OfflineTrackMap(props: OfflineTrackMapProps) {
  const { owner, route, name, offline, position, recorded, children } = props;
  const [packs, setPacks] = useState<OfflineMapPack[]>([]);
  const [loadedOwner, setLoadedOwner] = useState<string | null>(null);
  const [selected, setSelected] = useState<OfflineMapPack | null>(null);
  const [cache, setCache] = useState<Map<string, CachedTile>>(new Map());
  const [open, setOpen] = useState(false);
  const [twoD, setTwoD] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [clock, setClock] = useState(Date.now());
  const run = useRef<AbortController | null>(null);
  const generation = useRef(0);
  const refresh = async () => {
    const ticket = generation.current;
    if (!owner || !offlinePacks || !osDayMapStore) return;
    try {
      const [list, snapshot] = await Promise.all([offlinePacks.list(owner), osDayMapStore.snapshot()]);
      if (ticket !== generation.current) return;
      setPacks(list); setCache(snapshot); setLoadedOwner(owner);
    } catch {
      if (ticket === generation.current) {
        setCache(new Map());
        setError("Offline map storage could not be read. GPS recording is still available.");
      }
    }
  };
  useEffect(() => {
    generation.current++;
    setPacks([]); setSelected(null); setLoadedOwner(null); setError(null); setProgress(null);
    void refresh();
    const app = AppState.addEventListener("change", state => {
      if (state === "active") { setClock(Date.now()); void refresh(); }
    });
    // No tile re-download on reconnect. Revalidate only filesystem/expiry.
    const network = NetInfo.addEventListener(() => { void refresh(); });
    const timer = setInterval(() => setClock(Date.now()), 1000);
    return () => { generation.current++; run.current?.abort(); app.remove(); network(); clearInterval(timer); };
  }, [owner]);
  const ownPacks = loadedOwner === owner ? packs : [];
  const selectedPack = selected?.owner === owner ? selected : null;
  const displayRoute = selectedPack?.route ?? route;
  const download = async (points: typeof route, label: string) => {
    if (!owner || run.current) return;
    const controller = new AbortController(); run.current = controller;
    const ticket = generation.current;
    setError(null); setProgress(0);
    try {
      const network = await NetInfo.fetch();
      if (!network.isConnected || network.isInternetReachable !== true)
        throw Error("An internet connection is required to download. GPS can start without maps.");
      if (controller.signal.aborted) return;
      const pack = await prepareOfflinePack(owner, label, points, value => {
        if (generation.current === ticket) setProgress(value);
      }, controller.signal);
      if (ticket !== generation.current) return;
      setSelected(pack); setTwoD(true);
    } catch (e) {
      if (ticket === generation.current)
        setError(e instanceof Error ? e.message : "Download failed. Retry when connected.");
    } finally {
      if (run.current === controller) run.current = null;
      if (ticket === generation.current) { setProgress(null); await refresh(); }
    }
  };
  const button = (label: string, action: () => void, disabled = false) =>
    <TouchableOpacity accessibilityRole="button" disabled={disabled} onPress={action}
      style={[s.button, disabled && { opacity: 0.45 }]}><Text style={s.text}>{label}</Text></TouchableOpacity>;
  const coverage = offlineCoverage(displayRoute, cache, clock);
  return <View style={s.root}>
    {offline || twoD
      ? <OfflineRasterMap key={owner ?? "none"} route={displayRoute} position={position} recorded={recorded} />
      : children}
    <View style={s.bar} pointerEvents="box-none">
      {button(progress !== null ? `Downloading ${Math.round(progress * 100)}%` : "Ready for Offline", () => { setOpen(true); void refresh(); })}
      {!offline && button(twoD ? "Online map / 3D" : "Downloaded 2D", () => setTwoD(v => !v))}
    </View>
    <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
      <View style={s.modal}>
        <ScrollView contentContainerStyle={{ padding: 22, paddingTop: 58, paddingBottom: 50 }}>
          <Text style={s.title}>Ready for Offline</Text>
          <Text style={s.text}>Download on Wi-Fi before leaving. Mobile data may incur charges. Start and Save never wait for maps.</Text>
          <Text style={s.small}>Great Britain OS 2D only · zooms 11–17 · route corridor plus one tile of margin. No offline 3D terrain.</Text>
          <Text style={s.text}>{coverage.ready ? "Map coverage complete" : `${coverage.available}/${coverage.total} route-corridor tiles available`}</Text>
          <Text style={s.small}>{displayRoute.length >= 2 ? `${displayRoute.length} selected route points. Download also saves geometry for use offline.` : "No selected route geometry. Open a saved personal/canonical hike in Track first, or select a downloaded route below."}</Text>
          <Text style={s.small}>{formatBytes(coverage.bytes)} available for this route. {coverage.expiresAt
            ? `Earliest map expiry: ${new Date(coverage.expiresAt).toLocaleString()}.`
            : "Maps not downloaded or expired."}</Text>
          <Text style={s.small}>Tiles expire within 22 hours of their original fetch, even offline. Geometry remains private until removed. A refreshed tile must be downloaded again; reopening does not renew it.</Text>
          {error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
          {progress !== null
            ? <>{<Text style={s.text}>Downloading {Math.round(progress * 100)}% — not ready yet</Text>}
                {button("Cancel download", () => run.current?.abort())}</>
            : button("Download selected route + maps", () => { void download(route, name); }, !owner || route.length < 2)}
          {ownPacks.map(pack => {
            const state = offlineCoverage(pack.route, cache, clock);
            return <View key={pack.id} style={s.card}>
              <Text style={s.text}>{pack.name}</Text>
              <Text style={s.small}>Route geometry saved · {state.ready ? "Map ready" : pack.state === "downloading" ? "Interrupted download — resume below" : "Map incomplete / expired"}
                {" · "}{state.available}/{state.total} tiles · {formatBytes(state.bytes)}</Text>
              {state.expiresAt && <Text style={s.small}>Map expires {new Date(state.expiresAt).toLocaleString()}</Text>}
              {button("Use route in downloaded 2D", () => { setSelected(pack); setTwoD(true); setOpen(false); })}
              {button("Resume / refresh maps", () => { void download(pack.route, pack.name); }, progress !== null)}
              {button("Remove private route geometry", () => {
                if (!owner) return;
                void offlinePacks!.remove(owner, pack.id).then(() => {
                  if (selected?.id === pack.id) setSelected(null);
                  return refresh();
                }).catch(() => setError("Could not remove this route. Retry."));
              }, progress !== null)}
            </View>;
          })}
          <Text style={s.small}>Up to 10 private routes per account, 256 MiB / 4,000 shared public raster tiles; temporary renderer copies can use another 256 MiB. Oldest tiles are evicted at the limit. Readiness is checked against actual files, not the download label.</Text>
          <Text style={s.small}>Map storage in use: {formatBytes([...cache.values()].filter(t => t.bytes > 0 && clock >= t.fetchedAt && clock - t.fetchedAt < 22 * 3600_000).reduce((sum, t) => sum + t.bytes, 0))} / 256 MiB.</Text>
          {button("Remove all my downloaded route geometry", () => {
            if (!owner) return;
            Alert.alert("Remove private downloads?", "This removes your downloaded route geometry, not your saved hikes or GPS checkpoints.", [
              { text: "Cancel", style: "cancel" }, { text: "Remove", style: "destructive", onPress: () => {
                void offlinePacks?.clearOwner(owner).then(() => { setSelected(null); return refresh(); })
                  .catch(() => setError("Route deletion failed. Retry."));
              } },
            ]);
          }, progress !== null)}
          {button("Clear all downloaded map tiles on this device", () => Alert.alert("Clear maps?", "This removes map tiles for every downloaded route on this device, not hike recordings or private route geometry.", [
            { text: "Cancel", style: "cancel" }, { text: "Clear maps", style: "destructive", onPress: () => {
              void clearOsDayMaps().then(() => { setTwoD(false); return refresh(); })
                .catch(() => setError("Map deletion failed. Do not assume storage was freed."));
            } },
          ]), progress !== null)}
          <Text style={s.small}>A planned line is not verified trail safety or turn-by-turn guidance. Carry a separate navigation aid.</Text>
          {button("Continue — maps are optional", () => setOpen(false))}
        </ScrollView>
      </View>
    </Modal>
  </View>;
}
const s = StyleSheet.create({
  root: { flex: 1 },
  bar: { position: "absolute", top: 4, left: 8, right: 8, flexDirection: "row", gap: 6 },
  modal: { flex: 1, backgroundColor: T.bg },
  title: { color: T.text, fontSize: 24, fontWeight: "700", marginBottom: 14 },
  text: { color: T.text, fontSize: 14, marginVertical: 5 },
  small: { color: T.textMuted, fontSize: 12, marginVertical: 6 },
  error: { color: T.orange, marginVertical: 12 },
  button: { borderRadius: 8, backgroundColor: T.surface, borderWidth: 1, borderColor: T.border, padding: 12, marginVertical: 4 },
  card: { padding: 12, borderWidth: 1, borderColor: T.border, borderRadius: 10, marginTop: 12 },
});
