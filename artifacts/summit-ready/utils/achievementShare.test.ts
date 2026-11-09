import { afterEach, describe, expect, it, vi } from "vitest";
import { shareAchievementImage, shareAchievementWith, ACHIEVEMENT_DOWNLOAD_URL } from "./achievementShare";

const native = vi.hoisted(() => ({
  available: vi.fn().mockResolvedValue(true),
  capture: vi.fn().mockResolvedValue("file://actual-adapter.png"),
  share: vi.fn().mockResolvedValue(undefined), release: vi.fn(),
}));
vi.mock("expo-sharing", () => ({ isAvailableAsync: native.available, shareAsync: native.share }));
vi.mock("react-native-view-shot", () => ({ captureRef: native.capture, releaseCapture: native.release }));
const web = vi.hoisted(() => ({ render: vi.fn() }));
vi.mock("html2canvas", () => ({ default: web.render }));
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.clearAllMocks(); });

function adapters() {
  return {
    available: vi.fn().mockResolvedValue(true),
    capture: vi.fn().mockResolvedValue("file://synthetic.png"),
    share: vi.fn().mockResolvedValue("shared"),
    release: vi.fn(),
  };
}
describe("achievement PNG sharing", () => {
  it("shares the captured image and cleans it up afterwards", async () => {
    const a = adapters();
    expect(await shareAchievementWith(a)).toBe("shared");
    expect(a.share).toHaveBeenCalledWith("file://synthetic.png");
    expect(a.release).toHaveBeenCalledWith("file://synthetic.png");
    expect(a.release.mock.invocationCallOrder[0]).toBeGreaterThan(a.share.mock.invocationCallOrder[0]);
  });
  it("refuses unsupported image sharing before capture", async () => {
    const a = adapters(); a.available.mockResolvedValue(false);
    await expect(shareAchievementWith(a)).rejects.toThrow("unavailable");
    expect(a.capture).not.toHaveBeenCalled();
    expect(a.share).not.toHaveBeenCalled();
  });
  it("does not silently substitute text on a capture error", async () => {
    const a = adapters(); a.capture.mockRejectedValue(new Error("capture"));
    await expect(shareAchievementWith(a)).rejects.toThrow("capture");
    expect(a.share).not.toHaveBeenCalled();
    expect(a.release).not.toHaveBeenCalled();
  });
  it("releases the image on a share failure and reports the failure", async () => {
    const a = adapters(); a.share.mockRejectedValue(new Error("share"));
    await expect(shareAchievementWith(a)).rejects.toThrow("share");
    expect(a.release).toHaveBeenCalledOnce();
  });
  it("handles a cancelled browser share without treating it as failure", async () => {
    const a = adapters(); a.share.mockRejectedValue(Object.assign(new Error(), { name: "AbortError" }));
    expect(await shareAchievementWith(a)).toBe("cancelled");
    expect(a.release).toHaveBeenCalledOnce();
  });
  it("does not share from a celebration closed during capture", async () => {
    const a = adapters(); let active = true;
    a.capture.mockImplementation(async () => { active = false; return "file://synthetic.png"; });
    expect(await shareAchievementWith(a, () => active)).toBe("cancelled");
    expect(a.share).not.toHaveBeenCalled();
    expect(a.release).toHaveBeenCalledOnce();
  });
  it("does not begin work after a celebration closes", async () => {
    const a = adapters();
    expect(await shareAchievementWith(a, () => false)).toBe("cancelled");
    expect(a.available).not.toHaveBeenCalled();
  });
  it("does not launch capture after closure during an availability check", async () => {
    const a = adapters(); let active = true;
    a.available.mockImplementation(async () => { active = false; return true; });
    expect(await shareAchievementWith(a, () => active)).toBe("cancelled");
    expect(a.capture).not.toHaveBeenCalled();
  });
  it("preserves successful sharing when temporary-file cleanup fails", async () => {
    const a = adapters(); a.release.mockImplementation(() => { throw new Error("cleanup"); });
    expect(await shareAchievementWith(a)).toBe("shared");
  });
  it("reports image downloads distinctly from a share", async () => {
    const a = adapters(); a.share.mockResolvedValue("downloaded");
    expect(await shareAchievementWith(a)).toBe("downloaded");
    expect(ACHIEVEMENT_DOWNLOAD_URL).toBe("https://summitready.uk");
  });
});

describe("actual platform adapters with synthetic file/media boundaries", () => {
  it.each(["android", "ios"])("attaches PNG bytes through native sharing on %s", async platform => {
    const target = {};
    expect(await shareAchievementImage(platform, target, "Synthetic expedition", () => true, 850)).toBe("shared");
    expect(native.capture).toHaveBeenCalledWith(target, {
      format: "png", quality: 1, result: "tmpfile", width: 1080, height: 2550,
    });
    expect(native.share).toHaveBeenCalledWith("file://actual-adapter.png", expect.objectContaining({
      mimeType: "image/png", UTI: "public.png",
    }));
    expect(native.release).toHaveBeenCalledWith("file://actual-adapter.png");
  });
  it("refuses native capture if file sharing is not available", async () => {
    native.available.mockResolvedValueOnce(false);
    await expect(shareAchievementImage("android", {}, "Synthetic", () => true)).rejects.toThrow("unavailable");
    expect(native.capture).not.toHaveBeenCalled();
  });
  function browser() {
    web.render.mockResolvedValue({
      toBlob: cb => cb(new Blob(["synthetic PNG boundary"], { type: "image/png" })),
    });
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:synthetic");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    const link = { click: vi.fn(), remove: vi.fn(), href: "", download: "" };
    vi.stubGlobal("document", { createElement: () => link, body: { appendChild: vi.fn() } });
    return link;
  }
  it("shares a browser image File and download link together when supported", async () => {
    browser();
    const share = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { share, canShare: () => true });
    expect(await shareAchievementImage("web", {}, "Synthetic", () => true)).toBe("shared");
    const payload = share.mock.calls[0][0];
    expect(payload.files[0]).toBeInstanceOf(File);
    expect(payload.files[0].type).toBe("image/png");
    expect(payload.text).toContain(ACHIEVEMENT_DOWNLOAD_URL);
    expect(native.capture).not.toHaveBeenCalled();
  });
  it("downloads the image rather than silently sharing text in unsupported browsers", async () => {
    const link = browser();
    vi.stubGlobal("navigator", {});
    expect(await shareAchievementImage("web", {}, "Synthetic", () => true)).toBe("downloaded");
    expect(link.click).toHaveBeenCalledOnce();
    expect(link.href).toBe("blob:synthetic");
    expect(link.download).toBe("SummitReady-achievement.png");
  });
});
