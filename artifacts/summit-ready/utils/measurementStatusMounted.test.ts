import React, { act } from "react";
import { create } from "react-test-renderer";
import { describe, expect, it, vi } from "vitest";
const f = vi.hoisted(() => ({ installed: true, native: vi.fn() }));
vi.mock("../components/ControlledTrialControls", () => ({ ControlledTrialControls: () => null }));
vi.mock("react-native", () => ({ View: "View", Text: "Text", Pressable: "Pressable",
  Platform: { OS: "android" }, StyleSheet: { create: (x: unknown) => x } }));
vi.mock("expo-application", () => ({ nativeApplicationVersion: "9.9.9-synthetic", nativeBuildVersion: "99001" }));
vi.mock("expo-constants", () => ({ default: { expoConfig: { version: "0.0.0-preview" } } }));
vi.mock("@/constants/theme", () => ({ T: { text: "text", textMuted: "muted", border: "border" } }));
vi.mock("@/lib/nativeAnalyticsAvailable", () => ({ nativeAnalyticsAvailable: () => f.installed }));
vi.mock("@/lib/measurementDiagnostics", () => import("../lib/measurementDiagnostics"));
vi.mock("react-native-appsflyer", () => { f.native(); throw new Error("No SDK import"); });
import { MeasurementTestStatus } from "../components/MeasurementTestStatus";
describe("regular tester status without admin access, identity or provider calls", () => {
  it("renders installed version/build, source OFF and honest local checks", async () => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true; f.installed = true;
    let tree: any; await act(async () => { tree = create(React.createElement(MeasurementTestStatus)); });
    expect(JSON.stringify(tree.toJSON())).toContain("99001");
    expect(JSON.stringify(tree.toJSON())).toContain("OFF");
    await act(async () => tree.root.findByProps({ testID: "run-measurement-checks" }).props.onPress());
    const text = JSON.stringify(tree.toJSON());
    expect(text).toContain("NOT VERIFIED"); expect(text).not.toContain("user_diagnostic");
    expect(f.native).not.toHaveBeenCalled(); await act(async () => tree.unmount());
  });
  it("does not mistake the Expo Go host version for the installed application", async () => {
    f.installed = false; let tree: any;
    await act(async () => { tree = create(React.createElement(MeasurementTestStatus)); });
    const text = JSON.stringify(tree.toJSON());
    expect(text).toContain("Preview configuration"); expect(text).not.toContain("99001");
    expect(text).not.toContain("9.9.9-synthetic"); await act(async () => tree.unmount());
  });
});
