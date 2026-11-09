// @ts-nocheck -- the cached optional test renderer has no installed type package.
import React from "react";
import { act, create } from "react-test-renderer";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Transpile and mount the exact candidate component, not a recreated controller.
// Only media/native/animation boundaries are synthetic; no app/provider modules
// or real MP4 decoder are loaded. This is NOT browser or device playback.
const source = readFileSync(new URL("../components/CompletionCinematic.tsx", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: {
  module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, esModuleInterop: true,
  target: ts.ScriptTarget.ES2022,
} }).outputText;
const platform = { OS: "web" };
const timings: Array<{ value: number; duration: number }> = [];
const share = vi.fn();
const shareImage = vi.fn();
const nativeSeek = vi.fn();
const NativeVideo = React.forwardRef((props, ref) => {
  React.useImperativeHandle(ref, () => ({ setPositionAsync: nativeSeek }), []);
  return React.createElement("NativeVideo", props);
});
const imports = {
  react: React,
  "react-native": {
    Platform: platform, Share: { share }, Alert: { alert: vi.fn() },
    Modal: "Modal", View: "View", Text: "Text", TouchableOpacity: "TouchableOpacity",
    StyleSheet: { create: value => value, absoluteFill: {} },
  },
  "expo-av": { Video: NativeVideo, ResizeMode: { COVER: "cover" } },
  "expo-linear-gradient": { LinearGradient: "LinearGradient" },
  "react-native-safe-area-context": { useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) },
  "react-native-reanimated": {
    __esModule: true, default: { View: "AnimatedView" },
    useSharedValue: value => React.useRef({ value }).current,
    useAnimatedStyle: callback => callback(),
    withTiming: (value, options) => { timings.push({ value, duration: options.duration }); return value; },
  },
  "@/constants/theme": { T: {} },
  "../assets/videos/completion.mp4": "synthetic-completion.mp4",
  "./ExpeditionShareCard": { ExpeditionShareCard: React.forwardRef((props, ref) => {
    React.useImperativeHandle(ref, () => ({ syntheticCard: true }), []);
    React.useEffect(() => { props.onReady?.(); }, []);
    return React.createElement("ShareCard", props);
  }) },
  "../utils/achievementShare": {
    ACHIEVEMENT_DOWNLOAD_URL: "https://summitready.uk",
    shareAchievementImage: (...args) => shareImage(...args),
  },
};
const module = { exports: {} };
new Function("require", "module", "exports", compiled)((name: string) => {
  if (!(name in imports)) throw new Error(`Unexpected component dependency: ${name}`);
  return imports[name];
}, module, module.exports);
const { CompletionCinematic } = module.exports;

let tree;
let media;
let onContinue;
const props = () => ({
  visible: true, expeditionName: "Synthetic expedition", totalElevationM: 1234,
  totalDistanceKm: 12.3, summitNames: ["Synthetic summit"], onContinue,
});
function deferred() {
  let reject;
  const promise = new Promise((_resolve, rejecter) => { reject = rejecter; });
  return { promise, reject };
}
async function mount(os = "web", overrides = {}) {
  platform.OS = os;
  await act(async () => {
    tree = create(React.createElement(CompletionCinematic, { ...props(), ...overrides }), {
      createNodeMock: element => element.type === "video" ? media : null,
    });
  });
}
async function update(visible: boolean, overrides = {}) {
  await act(async () => {
    tree.update(React.createElement(CompletionCinematic, { ...props(), visible, ...overrides }));
  });
}
const video = () => tree.root.findByType(platform.OS === "web" ? "video" : "NativeVideo");
const hasContinue = () => tree.root.findAllByType("Text")
  .some(node => node.props.children === "Continue");
const button = label => tree.root.findAllByType("TouchableOpacity")
  .find(node => node.findAllByType("Text").some(text => text.props.children === label));
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  timings.length = 0;
  share.mockReset().mockResolvedValue(undefined);
  shareImage.mockReset().mockResolvedValue("shared");
  nativeSeek.mockReset().mockResolvedValue(undefined);
  onContinue = vi.fn();
  media = { currentTime: 0, play: vi.fn().mockResolvedValue(undefined) };
  vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("External network forbidden"); }));
});
afterEach(async () => {
  if (tree) await act(async () => { tree.unmount(); });
  tree = undefined;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("mounted actual completion cinematic with isolated media fixtures", () => {
  it("reveals achievement and Continue after rejected web play", async () => {
    media.play.mockRejectedValue(new Error("synthetic playback denied"));
    await mount();
    expect(hasContinue()).toBe(true);
    expect(timings).toContainEqual({ value: 1, duration: 600 });
    const displayedText = tree.root.findAllByType("Text")
      .map(node => React.Children.toArray(node.props.children).join(""));
    expect(displayedText).toContain("1,234m");
    expect(displayedText).toContain("12.3km");
    await act(async () => { await button("Share Achievement").props.onPress(); });
    expect(shareImage).toHaveBeenCalledWith("web", expect.objectContaining({ syntheticCard: true }),
      "Synthetic expedition", expect.any(Function), 640);
    expect(share).not.toHaveBeenCalled();
    await act(async () => { await button("Share download link").props.onPress(); });
    expect(share).toHaveBeenCalledWith(expect.objectContaining({
      message: expect.stringContaining("https://summitready.uk"),
    }));
    await act(async () => { button("Continue").props.onPress(); });
    expect(onContinue).toHaveBeenCalledOnce();
  });
  it("reveals fallback after a synchronous web play exception", async () => {
    media.play.mockImplementation(() => { throw new Error("synthetic play failure"); });
    await mount();
    expect(hasContinue()).toBe(true);
  });
  it("reveals fallback on a web media error", async () => {
    await mount();
    expect(typeof video().props.onError).toBe("function");
    await act(async () => { video().props.onError(); });
    expect(hasContinue()).toBe(true);
  });
  it("reveals fallback on a native unloaded status with an actual error", async () => {
    await mount("android");
    await act(async () => {
      video().props.onPlaybackStatusUpdate({ isLoaded: false, error: "synthetic decode failure" });
    });
    expect(hasContinue()).toBe(true);
  });
  it("reveals fallback on the native media onError callback", async () => {
    await mount("android");
    expect(typeof video().props.onError).toBe("function");
    await act(async () => { video().props.onError("synthetic native error"); });
    expect(hasContinue()).toBe(true);
  });
  it("does not convert normal native loading or buffering into failure", async () => {
    vi.useFakeTimers();
    await mount("android");
    await act(async () => {
      video().props.onPlaybackStatusUpdate({ isLoaded: false });
      video().props.onPlaybackStatusUpdate({
        isLoaded: true, isBuffering: true, isPlaying: false, positionMillis: 0, durationMillis: 20000,
      });
      await vi.advanceTimersByTimeAsync(120000);
    });
    expect(hasContinue()).toBe(false);
    expect(timings).not.toContainEqual({ value: 1, duration: 600 });
  });
  it("keeps web successful loading and near-end timing", async () => {
    await mount();
    expect(hasContinue()).toBe(false);
    await act(async () => {
      video().props.onCanPlay();
      video().props.onTimeUpdate({ currentTarget: { currentTime: 18, duration: 20 } });
    });
    expect(timings).toContainEqual({ value: 1, duration: 200 });
    expect(hasContinue()).toBe(false);
    await act(async () => {
      video().props.onTimeUpdate({ currentTarget: { currentTime: 19, duration: 20 } });
    });
    expect(hasContinue()).toBe(true);
  });
  it("keeps native first-playing-frame fade and near-end timing", async () => {
    await mount("android");
    await act(async () => {
      video().props.onPlaybackStatusUpdate({
        isLoaded: true, isPlaying: true, positionMillis: 18000, durationMillis: 20000,
      });
    });
    expect(timings).toContainEqual({ value: 1, duration: 200 });
    expect(hasContinue()).toBe(false);
    await act(async () => {
      video().props.onPlaybackStatusUpdate({
        isLoaded: true, isPlaying: true, positionMillis: 19000, durationMillis: 20000,
      });
    });
    expect(hasContinue()).toBe(true);
  });
  it.each(["web", "android"])("retains the %s finished event fallback when duration is unknown", async os => {
    await mount(os);
    await act(async () => {
      if (os === "web") video().props.onEnded();
      else video().props.onPlaybackStatusUpdate({ isLoaded: true, didJustFinish: true });
    });
    expect(hasContinue()).toBe(true);
  });
  it("ignores a delayed rejected promise from a closed previous celebration", async () => {
    const old = deferred();
    media.play.mockReturnValue(old.promise);
    await mount();
    await update(false);
    media = { currentTime: 0, play: vi.fn().mockResolvedValue(undefined) };
    await update(true);
    await act(async () => { old.reject(new Error("synthetic old playback failure")); });
    expect(hasContinue()).toBe(false);
    await act(async () => { video().props.onEnded(); });
    expect(hasContinue()).toBe(true);
  });
  it("ignores old native error and success callbacks after close/reopen", async () => {
    await mount("android");
    const old = video().props;
    await update(false);
    await update(true);
    await act(async () => {
      old.onPlaybackStatusUpdate({ isLoaded: false, error: "synthetic late failure" });
      old.onError?.("synthetic late decode failure");
      old.onPlaybackStatusUpdate({ isLoaded: true, didJustFinish: true });
    });
    expect(hasContinue()).toBe(false);
    await act(async () => {
      video().props.onPlaybackStatusUpdate({ isLoaded: true, didJustFinish: true });
    });
    expect(hasContinue()).toBe(true);
  });
  it("retains hidden web preload without starting a celebration", async () => {
    await mount("web", { visible: false, preload: true });
    expect(tree.root.findAllByType("video").some(node => node.props.preload === "auto")).toBe(true);
    expect(hasContinue()).toBe(false);
    expect(media.play).not.toHaveBeenCalled();
  });
});
