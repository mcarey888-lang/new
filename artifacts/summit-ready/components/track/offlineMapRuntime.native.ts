import * as FS from "expo-file-system/legacy";
import * as Crypto from "expo-crypto";
import { osDayMapStore, osTileFiles, downloadOsRoute } from "../../hooks/useOsDayMap.native";
import { OfflineMapPacks, offlineCoverage, validateOfflineRoute, type OfflineMapPack } from "../../utils/offlineMapPacks";
import { clerkTokenStoragePrefix } from "../../utils/clerkTokenStorage";
import type { RoutePoint } from "../../utils/offRoute";

const scope = clerkTokenStoragePrefix(process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY);
export const offlinePacks = FS.documentDirectory
  ? new OfflineMapPacks(`${FS.documentDirectory}${scope}offline-routes/`, osTileFiles) : null;

/** One transfer at a time, including across screen/account changes. */
let downloading = false;
export async function prepareOfflinePack(owner: string, name: string, route: readonly RoutePoint[],
  progress: (n: number) => void, signal: AbortSignal) {
  if (!offlinePacks || !osDayMapStore) throw Error("Device storage is unavailable.");
  if (downloading) throw Error("Another map download is finishing. Retry shortly.");
  validateOfflineRoute(route);
  downloading = true;
  try {
    const id = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, JSON.stringify(route));
    if (signal.aborted) throw Error("Map download cancelled.");
    const pack: OfflineMapPack = { id, owner, name: name.slice(0, 160), route: route.map(p => ({
      latitude: p.latitude, longitude: p.longitude,
    })), createdAt: Date.now(), state: "downloading" };
    await offlinePacks.save(pack);
    try {
      // The UI confirms Wi-Fi/mobile data before entering; every native transfer is cancellable.
      const cache = await downloadOsRoute(pack.route, "online", progress, signal);
      if (signal.aborted) throw Error("Map download cancelled.");
      if (!offlineCoverage(pack.route, cache, Date.now()).ready)
        throw Error("The complete route did not fit or some tiles expired. Download a shorter stage.");
      const saved: OfflineMapPack = { ...pack, state: "saved" };
      await offlinePacks.save(saved);
      return saved;
    } catch (error) {
      await offlinePacks.save({ ...pack, state: "failed" });
      throw error;
    }
  } finally { downloading = false; }
}
