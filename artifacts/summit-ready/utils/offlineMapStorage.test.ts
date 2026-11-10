import { beforeEach, describe, expect, it, vi } from "vitest";
const f = vi.hoisted(() => ({
  free: vi.fn(), copy: vi.fn(), create: vi.fn(),
}));
vi.mock("expo-file-system/legacy", () => ({
  documentDirectory: "file:///synthetic/",
  getFreeDiskStorageAsync: () => f.free(),
  copyAsync: (...args: unknown[]) => f.copy(...args),
  createDownloadResumable: (...args: unknown[]) => f.create(...args),
  getInfoAsync: async () => ({ exists: true, isDirectory: false, size: 100 }),
  readAsStringAsync: async () => "iVBORw0KGgo=", EncodingType: { Base64: "base64" },
}));
vi.mock("react-native", () => ({ AppState: {} }));
vi.mock("@react-native-community/netinfo", () => ({ default: {} }));
vi.mock("@/utils/osDayCacheStore", async () => import("./osDayCacheStore"));
vi.mock("@/utils/osTileRetry", async () => import("./osTileRetry"));
import { osTileFiles, reserveOfflineMapSpace } from "../hooks/useOsDayMap.native";
beforeEach(() => {
  f.free.mockReset().mockResolvedValue(100 * 1024 * 1024);
  f.copy.mockReset().mockResolvedValue(undefined);
  f.create.mockReset().mockReturnValue({ downloadAsync: async () => ({ status: 200, headers: {} }) });
});
describe("native map filesystem headroom", () => {
  it("checks free space before beginning a native tile transfer", async () => {
    f.free.mockResolvedValue(1024);
    await expect(osTileFiles.download("https://synthetic.invalid/tile", "file:///synthetic/tile")).rejects.toThrow("reserved for recordings");
    expect(f.create).not.toHaveBeenCalled();
  });
  it("cancellation during the native disk check cannot start a late transfer", async () => {
    const controller = new AbortController();
    f.free.mockImplementation(async () => { controller.abort(); return 100 * 1024 * 1024; });
    await expect(osTileFiles.download("https://synthetic.invalid/tile", "file:///synthetic/tile", controller.signal)).rejects.toThrow("cancelled");
    expect(f.create).not.toHaveBeenCalled();
  });
  it("checks headroom before making disposable display copies", async () => {
    f.free.mockResolvedValue(65 * 1024 * 1024);
    await expect(osTileFiles.copy("source", "destination")).rejects.toThrow("storage");
    expect(f.copy).not.toHaveBeenCalled();
  });
  it("does not ignore a native storage permission failure", async () => {
    f.free.mockRejectedValue(Error("synthetic permission failure"));
    await expect(reserveOfflineMapSpace()).rejects.toThrow("permission");
  });
  it("does not proceed when available space is unknown", async () => {
    f.free.mockResolvedValue(NaN);
    await expect(reserveOfflineMapSpace()).rejects.toThrow("storage");
  });
  it("retains ordinary copies with sufficient space", async () => {
    await osTileFiles.copy("source", "destination");
    expect(f.copy).toHaveBeenCalledWith({ from: "source", to: "destination" });
  });
  it("retains native PNG transfer/validation with sufficient space, without a real provider call", async () => {
    await expect(osTileFiles.download("https://synthetic.invalid/tile", "file:///synthetic/tile")).resolves.toBe(100);
    expect(f.create).toHaveBeenCalledOnce();
  });
});
