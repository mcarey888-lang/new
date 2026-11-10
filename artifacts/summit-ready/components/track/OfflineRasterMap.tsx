import React, { useEffect, useMemo, useRef, useState } from "react";
import { AppState, Image, PanResponder, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import Svg, { Circle, Polyline } from "react-native-svg";
import { useOsDayMap } from "../../hooks/useOsDayMap.native";
import { isFresh, tileKey, MIN_CACHE_ZOOM, MAX_CACHE_ZOOM } from "../../utils/dayCache";
import { mercator, visibleOfflineTiles } from "../../utils/offlineMapPacks";
import type { RoutePoint } from "../../utils/offRoute";
import { T } from "../../constants/theme";

export function OfflineRasterMap({ route, position, recorded }: {
  route: readonly RoutePoint[]; position?: RoutePoint | null; recorded: readonly RoutePoint[];
}) {
  const { lease, error } = useOsDayMap(route);
  const [size, setSize] = useState({ width: 400, height: 600 });
  const [zoom, setZoom] = useState(14);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const origin = useRef(pan); origin.current = pan;
  const [follow, setFollow] = useState(true);
  const [now, setNow] = useState(Date.now());
  const [active, setActive] = useState(AppState.currentState === "active");
  const [imageError, setImageError] = useState(false);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    const sub = AppState.addEventListener("change", state => {
      setActive(state === "active"); setNow(Date.now());
    });
    return () => { clearInterval(timer); sub.remove(); };
  }, []);
  useEffect(() => { setImageError(false); setPan({ x: 0, y: 0 }); }, [lease?.path]);
  const responder = useMemo(() => {
    let start = { x: 0, y: 0 };
    return PanResponder.create({
      onStartShouldSetPanResponder: () => false,
      onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dx) + Math.abs(g.dy) > 5,
      onPanResponderGrant: () => { start = origin.current; setFollow(false); },
      onPanResponderMove: (_, g) => setPan({ x: start.x - g.dx, y: start.y - g.dy }),
    });
  }, []);
  const base = mercator((follow && position) || route[0] || { latitude: 54.5, longitude: -3 }, zoom);
  const center = { x: base.x + pan.x, y: base.y + pan.y };
  const usable = active && lease && now >= lease.createdAt && now + 1000 < lease.expiresAt;
  const addresses = visibleOfflineTiles(center, zoom, size.width, size.height);
  const visible = usable ? addresses.filter(t => {
    const record = lease.cache.get(tileKey(t.z, t.x, t.y));
    return record && record.bytes > 0 && isFresh(record, now + 1000);
  }) : [];
  const points = (list: readonly RoutePoint[]) => list.filter((_, i) =>
    i % Math.max(1, Math.ceil(list.length / 4000)) === 0 || i === list.length - 1).map(point => {
    const p = mercator(point, zoom);
    return `${p.x - center.x + size.width / 2},${p.y - center.y + size.height / 2}`;
  }).join(" ");
  const dot = position && mercator(position, zoom);
  return <View testID="offline-native-raster" style={styles.map}
    onLayout={e => setSize(e.nativeEvent.layout)} {...responder.panHandlers}>
    {visible.map(t => <Image key={`${lease!.path}${t.z}/${t.x}/${t.y}`} fadeDuration={0}
      source={{ uri: `${lease!.path}${t.z}/${t.x}/${t.y}` }}
      onError={() => setImageError(true)}
      style={{ position: "absolute", width: 256, height: 256, left: t.left, top: t.top }} />)}
    <Svg pointerEvents="none" width={size.width} height={size.height} style={StyleSheet.absoluteFill}>
      <Polyline points={points(route)} stroke={T.orange} strokeWidth={4} fill="none" />
      <Polyline points={points(recorded)} stroke={T.green} strokeWidth={4} fill="none" />
      {dot && <Circle cx={dot.x - center.x + size.width / 2} cy={dot.y - center.y + size.height / 2}
        r={7} fill={T.green} stroke={T.text} strokeWidth={2} />}
    </Svg>
    <View style={styles.controls}>
      {[{ label: "+", run: () => setZoom(z => Math.min(MAX_CACHE_ZOOM, z + 1)) },
        { label: "−", run: () => setZoom(z => Math.max(MIN_CACHE_ZOOM, z - 1)) },
        { label: "GPS", run: () => { setFollow(true); setPan({ x: 0, y: 0 }); } },
        { label: "Route", run: () => { setFollow(false); setPan({ x: 0, y: 0 }); } }].map(c =>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={c.label} key={c.label}
          style={styles.button} onPress={c.run}><Text style={styles.text}>{c.label}</Text></TouchableOpacity>)}
    </View>
    <View pointerEvents="none" style={styles.notice}>
      <Text style={styles.text}>{imageError ? "Map file unreadable — clear downloaded maps and retry online."
        : error ? "Map storage unavailable — recording remains available."
        : !usable ? "No usable downloaded map. Route line only; GPS can still record."
        : visible.length < addresses.length ? "Outside downloaded coverage — blank areas have no map."
        : "Downloaded 2D • no network • north up"}</Text>
      <Text style={styles.small}>Orange: planned route · Green: recorded GPS. Not turn-by-turn guidance.</Text>
      <Text style={styles.small}>© Crown copyright and database rights {new Date(now).getFullYear()} Ordnance Survey</Text>
    </View>
  </View>;
}
const styles = StyleSheet.create({
  map: { flex: 1, overflow: "hidden", backgroundColor: T.bg },
  controls: { position: "absolute", right: 8, top: 58, gap: 6 },
  button: { backgroundColor: T.surface, borderColor: T.border, borderWidth: 1, padding: 12, borderRadius: 8 },
  text: { color: T.text, fontSize: 12 },
  small: { color: T.textMuted, fontSize: 10, marginTop: 3 },
  notice: { position: "absolute", left: 8, right: 74, top: 60, padding: 10, borderRadius: 8, backgroundColor: T.surface },
});
