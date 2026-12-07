import React from "react";
import { act, create } from "react-test-renderer";
import { beforeEach, describe, expect, it, vi } from "vitest";
const f = vi.hoisted(() => ({ owner: "user_A" as string | null, loaded: true, saved: null as any, save: vi.fn(async (..._args: unknown[]) => {}) }));
vi.mock("@clerk/expo", () => ({ useAuth: () => ({ userId: f.owner }) }));
vi.mock("react-native", () => ({ View: "View", Text: "Text", Switch: "Switch", Pressable: "Pressable",
  ScrollView: "ScrollView", Modal: ({ visible, children }: any) => visible ? children : null,
  StyleSheet: { create: (x: unknown) => x }, Platform: { OS: "android" } }));
vi.mock("@/constants/theme", () => ({ T: {} }));
vi.mock("@/lib/privacy", () => ({ privacySnapshot: () => f.saved, privacyLoaded: () => f.loaded,
  subscribePrivacy: () => () => {}, savePrivacyChoice: f.save, initialiseNativePrivacy: async () => {} }));
vi.mock("../components/MeasurementTestStatus", () => ({ MeasurementTestStatus: () => null }));
import { PrivacyChoices } from "../components/PrivacyChoices";
beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  f.owner = "user_A"; f.saved = null; f.loaded = true; f.save.mockReset().mockResolvedValue(undefined);
});
const af = (owner: string) => ({ owner, allowed: true, generation: "synthetic-generation", choiceAt: 1 });
describe("mounted independent measurement choices (synthetic identity, no SDK/provider)", () => {
  it("keeps the initial prompt compact, with no implicit grant and full choices on request", async () => {
    let tree: any;
    await act(async () => { tree = create(React.createElement(PrivacyChoices, { compact: true })); });
    expect(tree.root.findAllByType("Switch")).toHaveLength(0);
    expect(f.save).not.toHaveBeenCalled();
    await act(async () => tree.root.findByProps({ testID: "privacy-open-details" }).props.onPress());
    expect(tree.root.findByProps({ accessibilityLabel: "Allow usage analytics" }).props.value).toBe(false);
    expect(tree.root.findByProps({ accessibilityLabel: "Allow Reddit measurement via AppsFlyer" }).props.value).toBe(false);
    expect(tree.root.findByProps({ accessibilityLabel: "Allow ChatGPT measurement via AppsFlyer" }).props.value).toBe(false);
    await act(async () => tree.root.findByProps({ accessibilityLabel: "Close privacy choices without changing permission" }).props.onPress());
    expect(f.save).not.toHaveBeenCalled();
    await act(async () => tree.unmount());
  });
  it("Not now explicitly declines every optional purpose without blocking free use", async () => {
    let tree: any;
    await act(async () => { tree = create(React.createElement(PrivacyChoices, { compact: true })); });
    await act(async () => tree.root.findByProps({ testID: "privacy-not-now" }).props.onPress());
    expect(f.save).toHaveBeenCalledExactlyOnceWith(false, false, false, "user_A", false, false);
    await act(async () => tree.unmount());
  });
  it("announces saved permission rather than Firebase receipt, and clears success for an unsaved edit", async () => {
    let tree: any;
    await act(async () => { tree = create(React.createElement(PrivacyChoices, { settings: true })); });
    await act(async () => tree.root.findByProps({ accessibilityLabel: "Allow usage analytics" }).props.onValueChange(true));
    expect(f.save).not.toHaveBeenCalled();
    await act(async () => tree.root.findByProps({ testID: "privacy-save" }).props.onPress());
    expect(tree.root.findByProps({ testID: "privacy-save-feedback" }).props.children).toContain("Usage analytics allowed");
    expect(tree.root.findByProps({ testID: "privacy-save-feedback" }).props.children).toContain("Advertising sharing remains OFF");
    await act(async () => tree.root.findByProps({ accessibilityLabel: "Allow usage analytics" }).props.onValueChange(false));
    expect(tree.root.findAllByProps({ testID: "privacy-save-feedback" })).toHaveLength(0);
    await act(async () => tree.unmount());
  });
  it("shows a save failure and supports an explicit retry instead of reporting success", async () => {
    f.save.mockRejectedValueOnce(new Error("Synthetic storage/native failure"));
    let tree: any;
    await act(async () => { tree = create(React.createElement(PrivacyChoices, { settings: true })); });
    await act(async () => tree.root.findByProps({ testID: "privacy-save" }).props.onPress());
    expect(tree.root.findByProps({ testID: "privacy-save-error" }).props.children).toContain("Could not save");
    expect(tree.root.findAllByProps({ testID: "privacy-save-feedback" })).toHaveLength(0);
    await act(async () => tree.root.findByProps({ testID: "privacy-save" }).props.onPress());
    expect(tree.root.findByProps({ testID: "privacy-save-feedback" }).props.children).toContain("Usage analytics is OFF");
    expect(tree.root.findAllByProps({ testID: "privacy-save-error" })).toHaveLength(0);
    await act(async () => tree.unmount());
  });
  it("does not announce success while pending; duplicate taps do not start duplicate saves", async () => {
    let release!: () => void;
    f.save.mockImplementationOnce(() => new Promise<void>(resolve => { release = resolve; }));
    let tree: any, pending!: Promise<void>;
    await act(async () => { tree = create(React.createElement(PrivacyChoices, { settings: true })); });
    await act(async () => {
      pending = tree.root.findByProps({ testID: "privacy-save" }).props.onPress();
      void tree.root.findByProps({ testID: "privacy-save" }).props.onPress();
    });
    expect(f.save).toHaveBeenCalledOnce();
    expect(tree.root.findByProps({ testID: "privacy-save" }).props.disabled).toBe(true);
    expect(tree.root.findByProps({ accessibilityLabel: "Allow usage analytics" }).props.disabled).toBe(true);
    expect(tree.root.findAllByProps({ testID: "privacy-save-feedback" })).toHaveLength(0);
    await act(async () => { release(); await pending; });
    expect(tree.root.findByProps({ testID: "privacy-save" }).props.disabled).toBe(false);
    await act(async () => tree.unmount());
  });
  it("does not show a former account's late save success after account switching", async () => {
    let release!: () => void;
    f.save.mockImplementationOnce(() => new Promise<void>(resolve => { release = resolve; }));
    let tree: any, pending!: Promise<void>;
    await act(async () => { tree = create(React.createElement(PrivacyChoices, { settings: true })); });
    await act(async () => { pending = tree.root.findByProps({ testID: "privacy-save" }).props.onPress(); });
    f.owner = "user_B";
    await act(async () => tree.update(React.createElement(PrivacyChoices, { settings: true })));
    await act(async () => { release(); await pending; });
    expect(tree.root.findAllByProps({ testID: "privacy-save-feedback" })).toHaveLength(0);
    await act(async () => tree.unmount());
  });
  it("does not accept changes until the existing choice has loaded", async () => {
    f.loaded = false;
    let tree: any;
    await act(async () => { tree = create(React.createElement(PrivacyChoices, { settings: true })); });
    expect(tree.root.findByProps({ testID: "privacy-save" }).props.disabled).toBe(true);
    await act(async () => tree.root.findByProps({ testID: "privacy-save" }).props.onPress());
    expect(f.save).not.toHaveBeenCalled();
    await act(async () => tree.unmount());
  });
  it("does not preselect new Reddit consent from an old direct Reddit grant or ChatGPT grant", async () => {
    f.saved = { analytics: false, advertising: true, appsFlyer: af("user_A") };
    let tree: any;
    await act(async () => { tree = create(React.createElement(PrivacyChoices, { settings: true })); });
    expect(tree.root.findByProps({ accessibilityLabel: "Allow Reddit measurement via AppsFlyer" }).props.value).toBe(false);
    expect(tree.root.findByProps({ accessibilityLabel: "Allow ChatGPT measurement via AppsFlyer" }).props.value).toBe(true);
    await act(async () => tree.unmount());
  });
  it("saves explicit independent purposes and withdraws legacy direct grants", async () => {
    let tree: any;
    await act(async () => { tree = create(React.createElement(PrivacyChoices, { settings: true })); });
    await act(async () => tree.root.findByProps({ accessibilityLabel: "Allow Reddit measurement via AppsFlyer" }).props.onValueChange(true));
    const save = tree.root.findAllByType("Pressable").find((p: any) => p.findAllByType("Text").some((t: any) => t.props.children === "Save choices"));
    await act(async () => save.props.onPress());
    expect(f.save).toHaveBeenLastCalledWith(false, false, false, "user_A", false, true);
    const decline = tree.root.findAllByType("Pressable").find((p: any) => p.findAllByType("Text").some((t: any) => t.props.children === "Decline / withdraw all"));
    await act(async () => decline.props.onPress());
    expect(f.save).toHaveBeenLastCalledWith(false, false, false, "user_A", false, false);
    await act(async () => tree.unmount());
  });
  it("account switch clears both former user's visible grants; signed-out cannot opt in", async () => {
    f.saved = { analytics: false, appsFlyer: af("user_A"), redditAppsFlyer: af("user_A") };
    let tree: any;
    await act(async () => { tree = create(React.createElement(PrivacyChoices, { settings: true })); });
    f.owner = "user_B";
    await act(async () => tree.update(React.createElement(PrivacyChoices, { settings: true })));
    for (const partner of ["Reddit", "ChatGPT"])
      expect(tree.root.findByProps({ accessibilityLabel: `Allow ${partner} measurement via AppsFlyer` }).props.value).toBe(false);
    f.owner = null;
    await act(async () => tree.update(React.createElement(PrivacyChoices, { settings: true })));
    for (const partner of ["Reddit", "ChatGPT"])
      expect(tree.root.findByProps({ accessibilityLabel: `Allow ${partner} measurement via AppsFlyer` }).props.disabled).toBe(true);
    await act(async () => tree.unmount());
  });
});
