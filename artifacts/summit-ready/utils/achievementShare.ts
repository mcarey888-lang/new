/** Verified public landing page; store links are maintained there. */
export const ACHIEVEMENT_DOWNLOAD_URL = "https://summitready.uk";

export type ImageShareResult = "shared" | "downloaded" | "cancelled";
export interface AchievementImageAdapters {
  available(): Promise<boolean>;
  capture(): Promise<string>;
  share(uri: string): Promise<"shared" | "downloaded">;
  release(uri: string): void | Promise<void>;
}

/** Never replace a failed image share with an apparently successful text share. */
export async function shareAchievementWith(
  adapters: AchievementImageAdapters,
  isActive: () => boolean = () => true,
): Promise<ImageShareResult> {
  if (!isActive()) return "cancelled";
  if (!await adapters.available()) throw new Error("Image sharing is unavailable on this device.");
  if (!isActive()) return "cancelled";
  let uri: string | undefined;
  try {
    uri = await adapters.capture();
    if (!isActive()) return "cancelled";
    return await adapters.share(uri);
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") return "cancelled";
    throw error;
  } finally {
    if (uri) {
      // Cleanup must not turn an already completed share into a reported failure.
      try { await adapters.release(uri); } catch {}
    }
  }
}

export async function shareAchievementImage(
  platform: string,
  target: any,
  expeditionName: string,
  isActive: () => boolean,
  cardHeight = 640,
): Promise<ImageShareResult> {
  if (platform === "web") {
    // Native bundles never import the DOM capture library.
    const { default: html2canvas } = await import("html2canvas");
    let file: File;
    return shareAchievementWith({
      available: async () => true,
      capture: async () => {
        const canvas = await html2canvas(target, {
          scale: 3, backgroundColor: "#060D1B", logging: false, useCORS: false,
        });
        const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(
          value => value ? resolve(value) : reject(new Error("Could not create achievement image.")),
          "image/png",
        ));
        file = new File([blob], "SummitReady-achievement.png", { type: "image/png" });
        return URL.createObjectURL(blob);
      },
      share: async uri => {
        const payload = {
          files: [file], title: "Expedition complete",
          text: `I completed ${expeditionName} on SummitReady! ${ACHIEVEMENT_DOWNLOAD_URL}`,
        };
        if (navigator.share && navigator.canShare?.({ files: [file] })) {
          try { await navigator.share(payload); return "shared"; }
          catch (error) {
            // Capture can outlive a browser's short user-activation window.
            if (!(error instanceof Error) || error.name !== "NotAllowedError") throw error;
          }
        }
        const link = document.createElement("a");
        link.href = uri;
        link.download = file.name;
        document.body.appendChild(link);
        link.click();
        link.remove();
        return "downloaded";
      },
      release: uri => { setTimeout(() => URL.revokeObjectURL(uri), 2000); },
    }, isActive);
  }
  const [sharing, capture] = await Promise.all([
    import("expo-sharing"), import("react-native-view-shot"),
  ]);
  return shareAchievementWith({
    available: sharing.isAvailableAsync,
    capture: () => capture.captureRef(target, {
      format: "png", quality: 1, result: "tmpfile",
      width: 1080,
      height: Math.round(cardHeight * 3),
    }),
    share: async uri => {
      await sharing.shareAsync(uri, {
        mimeType: "image/png", UTI: "public.png",
        dialogTitle: "Share your SummitReady achievement",
      });
      return "shared";
    },
    release: capture.releaseCapture,
  }, isActive);
}
