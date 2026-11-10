import { beforeEach, describe, expect, it, vi } from "vitest";
const f = vi.hoisted(() => ({
  save: vi.fn(), download: vi.fn(), list: vi.fn(),
  digest: vi.fn(), clock: 1_800_000_000_000,
}));
vi.mock("expo-file-system/legacy", () => ({ documentDirectory: "file:///synthetic/" }));
vi.mock("expo-crypto", () => ({ CryptoDigestAlgorithm: { SHA256: "SHA256" },
  digestStringAsync: (...args: any[]) => f.digest(...args) }));
vi.mock("../../utils/offlineMapPacks", async importOriginal => {
  const actual = await importOriginal<typeof import("../../utils/offlineMapPacks")>();
  return { ...actual, OfflineMapPacks: class { save = f.save; list = f.list; } };
});
vi.mock("../../hooks/useOsDayMap.native", () => ({
  osDayMapStore: {}, osTileFiles: {}, downloadOsRoute: (...args: any[]) => f.download(...args),
}));
import { prepareOfflinePack } from "./offlineMapRuntime.native";
import { tilesForRoute, tileKey } from "../../utils/dayCache";
const route = [{ latitude: 54.55, longitude: -3.1 }, { latitude: 54.551, longitude: -3.101 }];
beforeEach(() => {
  f.save.mockReset().mockResolvedValue(undefined);
  f.digest.mockReset().mockResolvedValue("a".repeat(64));
  f.download.mockReset().mockImplementation(async () => new Map(tilesForRoute(route).map(t =>
    [tileKey(t.z, t.x, t.y), { ...t, fetchedAt: Date.now(), bytes: 100 }])));
});
describe("actual native map preparation orchestration", () => {
  it("commits readiness only after actual complete cache coverage", async () => {
    const result = await prepareOfflinePack("user_A", "Synthetic", route, () => {}, new AbortController().signal);
    expect(result.state).toBe("saved");
    expect(f.save.mock.calls.map(c => c[0].state)).toEqual(["downloading", "saved"]);
    expect(f.save.mock.calls[1][0].route).toEqual(route);
  });
  it("preserves failed geometry and never claims incomplete maps are ready", async () => {
    f.download.mockResolvedValue(new Map());
    await expect(prepareOfflinePack("user_A", "Synthetic", route, () => {}, new AbortController().signal)).rejects.toThrow("complete route");
    expect(f.save.mock.calls.map(c => c[0].state)).toEqual(["downloading", "failed"]);
  });
  it("retains a retryable failed state after network/disk failure", async () => {
    f.download.mockRejectedValue(Error("synthetic failure"));
    await expect(prepareOfflinePack("user_A", "Synthetic", route, () => {}, new AbortController().signal)).rejects.toThrow();
    expect(f.save.mock.calls.at(-1)?.[0].state).toBe("failed");
  });
  it("rejects unsupported providers before storage or any tile requests", async () => {
    await expect(prepareOfflinePack("user_A", "Alps", [{ latitude: 45, longitude: 6 }, { latitude: 46, longitude: 7 }],
      () => {}, new AbortController().signal)).rejects.toThrow("Great Britain");
    expect(f.save).not.toHaveBeenCalled(); expect(f.download).not.toHaveBeenCalled();
  });
  it("cancelled account/screen changes cannot launch downloads after asynchronous hashing", async () => {
    const controller = new AbortController();
    f.digest.mockImplementation(async () => { controller.abort(); return "a".repeat(64); });
    await expect(prepareOfflinePack("user_A", "Synthetic", route, () => {}, controller.signal)).rejects.toThrow("cancelled");
    expect(f.download).not.toHaveBeenCalled(); expect(f.save).not.toHaveBeenCalled();
  });
  it("cancel after native download returns cannot claim success", async () => {
    const controller = new AbortController();
    f.download.mockImplementation(async () => { controller.abort(); return new Map(); });
    await expect(prepareOfflinePack("user_A", "Synthetic", route, () => {}, controller.signal)).rejects.toThrow("cancelled");
    expect(f.save.mock.calls.at(-1)?.[0].state).toBe("failed");
  });
});
