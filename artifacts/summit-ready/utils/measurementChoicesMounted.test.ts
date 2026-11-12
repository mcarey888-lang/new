import React from "react";
import { act, create } from "react-test-renderer";
import { beforeEach, describe, expect, it, vi } from "vitest";
const f = vi.hoisted(() => ({ owner: "user_A" as string | null, saved: null as any, save: vi.fn(async (..._args: unknown[]) => {}) }));
vi.mock("@clerk/expo", () => ({ useAuth: () => ({ userId: f.owner }) }));
vi.mock("react-native", () => ({ View: "View", Text: "Text", Switch: "Switch", Pressable: "Pressable",
  StyleSheet: { create: (x: unknown) => x }, Platform: { OS: "android" } }));
vi.mock("@/constants/theme", () => ({ T: {} }));
vi.mock("@/lib/privacy", () => ({ privacySnapshot: () => f.saved, privacyLoaded: () => true,
  subscribePrivacy: () => () => {}, savePrivacyChoice: f.save, initialiseNativePrivacy: async () => {} }));
vi.mock("../components/MeasurementTestStatus", () => ({ MeasurementTestStatus: () => null }));
import { PrivacyChoices } from "../components/PrivacyChoices";
beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  f.owner = "user_A"; f.saved = null; f.save.mockClear();
});
const af = (owner: string) => ({ owner, allowed: true, generation: "synthetic-generation", choiceAt: 1 });
describe("mounted independent measurement choices (synthetic identity, no SDK/provider)", () => {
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
