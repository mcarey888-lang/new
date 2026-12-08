import React from "react";
import { act, create } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const f = vi.hoisted(() => ({
  platform: "android", saved: { analytics: false } as any, draft: null as any,
  save: vi.fn(async (_allowed: boolean) => {}), choose: vi.fn(), clear: vi.fn(),
  trial: null as null | { revoke: ReturnType<typeof vi.fn> },
}));
vi.mock("../components/ControlledTrialControls", () => ({ ControlledTrialControls: () => null }));
vi.mock("../lib/controlledTrialRuntime", () => ({ existingControlledTrial: () => f.trial }));
vi.mock("react-native", () => ({
  View: "View", Text: "Text", Pressable: "Pressable", Switch: "Switch",
  Platform: { get OS() { return f.platform; } }, StyleSheet: { create: (x: unknown) => x },
}));
vi.mock("@/constants/theme", () => ({ T: {} }));
vi.mock("@/lib/privacy", () => ({ privacyLoaded: () => true, privacySnapshot: () => f.saved,
  saveUsagePrivacyChoice: f.save, subscribePrivacy: () => () => {} }));
vi.mock("@/lib/registrationMeasurement", () => ({
  chooseRegistrationMeasurement: f.choose, clearRegistrationMeasurement: f.clear,
  registrationMeasurementSnapshot: () => f.draft, subscribeRegistrationMeasurement: () => () => {},
}));
import { RegistrationMeasurementChoices } from "../components/RegistrationMeasurementChoices";
let tree: ReturnType<typeof create>;
async function mount(busy = false) {
  await act(async () => { tree = create(React.createElement(RegistrationMeasurementChoices, { busy })); });
  return tree!;
}
const press = async (id: string) => act(async () => { await tree!.root.findByProps({ testID: id }).props.onPress(); });
const toggle = async (label: string, value: boolean) => act(async () => {
  tree!.root.findByProps({ accessibilityLabel: label }).props.onValueChange(value);
});
beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  vi.clearAllMocks(); f.saved = { analytics: false }; f.draft = null; f.platform = "android";
  f.trial = null;
  f.save.mockReset().mockResolvedValue(undefined);
  vi.stubGlobal("fetch", vi.fn(() => { throw new Error("No events"); }));
});
afterEach(async () => {
  if (tree!) await act(async () => tree.unmount());
  expect(fetch).not.toHaveBeenCalled(); vi.unstubAllGlobals();
});
describe("mounted optional registration choice: synthetic native UI and storage", () => {
  it("does not block, save or grant anything on mount or when ignored", async () => {
    await mount();
    expect(f.save).not.toHaveBeenCalled(); expect(f.choose).not.toHaveBeenCalled();
    expect(JSON.stringify(tree!.toJSON())).toContain("Privacy choices");
    await press("registration-measurement-expand");
    const expandedText = JSON.stringify(tree!.toJSON());
    expect(expandedText).toContain("Explore is free"); expect(expandedText).toContain("No card");
    expect(tree!.root.findAllByType("Switch" as any).map(s => s.props.value)).toEqual([false, false, false]);
  });
  it.each(["ChatGPT", "Reddit"])("saves %s independently, not Firebase or the other partner", async partner => {
    await mount(); await press("registration-measurement-expand");
    await toggle(`Allow ${partner} measurement before registration`, true);
    expect(f.choose).not.toHaveBeenCalled(); // Editing isn't an armed grant.
    await press("registration-measurement-save");
    expect(f.choose).toHaveBeenCalledExactlyOnceWith(partner === "ChatGPT", partner === "Reddit");
    expect(f.save).not.toHaveBeenCalled();
    expect(JSON.stringify(tree!.toJSON())).toContain("sharing remain OFF");
  });
  it("Firebase opt-in does not grant either advertising purpose", async () => {
    await mount(); await press("registration-measurement-expand");
    await toggle("Allow Firebase usage analytics before registration", true);
    await press("registration-measurement-save");
    expect(f.save).toHaveBeenCalledExactlyOnceWith(true);
    expect(f.choose).toHaveBeenCalledExactlyOnceWith(false, false);
  });
  it("revokes an existing controlled trial when a draft partner choice is edited", async () => {
    const revoke = vi.fn(async () => {});
    f.trial = { revoke };
    await mount(); await press("registration-measurement-expand");
    await toggle("Allow ChatGPT measurement before registration", true);
    expect(f.clear).toHaveBeenCalled();
    expect(revoke).toHaveBeenCalledExactlyOnceWith("registration_choice_edited");
    expect(f.choose).not.toHaveBeenCalled();
  });
  it("decline has equal button treatment and explicitly narrows every purpose", async () => {
    f.saved = { analytics: true };
    await mount(); await press("registration-measurement-expand");
    const decline = tree!.root.findByProps({ testID: "registration-measurement-decline" });
    const save = tree!.root.findByProps({ testID: "registration-measurement-save" });
    expect(decline.props.style).toEqual(save.props.style);
    await press("registration-measurement-decline");
    expect(f.save).toHaveBeenCalledWith(false);
    expect(f.choose).toHaveBeenCalledWith(false, false);
  });
  it("save failure grants nothing and explains free auth is still available; retry works", async () => {
    await mount(); await press("registration-measurement-expand");
    await toggle("Allow Firebase usage analytics before registration", true);
    await toggle("Allow ChatGPT measurement before registration", true);
    f.save.mockRejectedValueOnce(new Error("Synthetic storage failure"));
    await press("registration-measurement-save");
    expect(f.choose).not.toHaveBeenCalled();
    expect(JSON.stringify(tree!.toJSON())).toContain("still create a free account or sign in");
    await press("registration-measurement-save");
    expect(f.choose).toHaveBeenCalledWith(true, false);
  });
  it("auth busy disables choice saves without gating authentication", async () => {
    await mount(true); await press("registration-measurement-expand");
    expect(tree!.root.findByProps({ testID: "registration-measurement-save" }).props.disabled).toBe(true);
    await press("registration-measurement-save"); expect(f.choose).not.toHaveBeenCalled();
  });
  it("does not change the existing iOS authentication UI", async () => {
    f.platform = "ios"; await mount(); expect(tree!.toJSON()).toBeNull();
  });
});
