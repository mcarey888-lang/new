import React from "react";
import { act, create } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const f = vi.hoisted(() => ({ platform: "android" }));
// Isolate the unrelated enrollment UI/native device adapter. Its real behavior
// has its own controlled-trial tests; this suite exercises the actual panel.
vi.mock("../components/ControlledTrialControls", () => ({ ControlledTrialControls: () => null }));
vi.mock("react-native", () => ({ View: "View", Text: "Text", Pressable: "Pressable",
  StyleSheet: { create: (value: unknown) => value }, Platform: { get OS() { return f.platform; } } }));
vi.mock("expo-application", () => ({ nativeApplicationVersion: "synthetic-version", nativeBuildVersion: "synthetic-build" }));
vi.mock("expo-constants", () => ({ default: { expoConfig: {} } }));
vi.mock("@/constants/theme", () => ({ T: {} }));
vi.mock("@/lib/nativeAnalyticsAvailable", () => ({ nativeAnalyticsAvailable: () => true }));
vi.mock("@/lib/measurementDiagnostics", () => ({
  measurementSourceDisabled: () => true,
  runMeasurementDiagnostics: vi.fn(async () => []),
}));
beforeEach(() => {
  vi.stubEnv("EXPO_PUBLIC_BUILD_VARIANT", "measurement-internal");
  vi.stubEnv("EXPO_PUBLIC_SCREEN_DIAGNOSTICS", "true");
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); f.platform = "android"; });
describe("Android local screen diagnostic panel", () => {
  it.each(["android", "ios"])("refreshes counters only on Android; %s presentation", async platform => {
    f.platform = platform;
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const network = vi.fn(() => { throw new Error("No network permitted"); });
    vi.stubGlobal("fetch", network);
    const { MeasurementTestStatus } = await import("../components/MeasurementTestStatus");
    let tree!: ReturnType<typeof create>;
    await act(async () => { tree = create(React.createElement(MeasurementTestStatus)); });
    expect(tree.root.findAllByProps({ testID: "android-screen-diagnostics" })).toHaveLength(0);
    await act(async () => { await tree.root.findByProps({ testID: "run-measurement-checks" }).props.onPress(); });
    expect(tree.root.findAllByProps({ testID: "android-screen-diagnostics" })).toHaveLength(platform === "android" ? 1 : 0);
    if (platform === "android") expect(JSON.stringify(tree.toJSON())).toContain("NOT Firebase receipt");
    expect(network).not.toHaveBeenCalled();
    await act(async () => tree.unmount());
  });
  it("hides new technical diagnostics in ordinary Android settings without removing the existing status panel", async () => {
    vi.stubEnv("EXPO_PUBLIC_BUILD_VARIANT", "production");
    vi.stubEnv("EXPO_PUBLIC_SCREEN_DIAGNOSTICS", "false");
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    const { MeasurementTestStatus } = await import("../components/MeasurementTestStatus");
    let tree!: ReturnType<typeof create>;
    await act(async () => { tree = create(React.createElement(MeasurementTestStatus)); });
    await act(async () => { await tree.root.findByProps({ testID: "run-measurement-checks" }).props.onPress(); });
    expect(tree.root.findAllByProps({ testID: "android-screen-diagnostics" })).toHaveLength(0);
    expect(tree.root.findAllByProps({ testID: "measurement-test-status" })).toHaveLength(1);
    await act(async () => tree.unmount());
  });
});
