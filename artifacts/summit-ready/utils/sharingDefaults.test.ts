import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
const h = vi.hoisted(() => ({
  userId: "owner-a" as string | null, load: vi.fn(), save: vi.fn(), token: vi.fn(),
}));
vi.mock("react-native", () => ({
  Modal: "Modal", View: "View", Text: "Text", Pressable: "Pressable", ActivityIndicator: "Loading",
}));
vi.mock("@clerk/expo", () => ({ useAuth: () => ({ userId: h.userId, isLoaded: true, getToken: h.token }) }));
vi.mock("@/utils/activityAudience", () => ({ loadActivityAudience: h.load, saveActivityAudience: h.save }));
vi.mock("@/constants/tokens", () => ({ BASECAMP: { ink: "#000", textStrong: "#fff", textMuted: "#aaa", accent: "#0f0", panelBorder: "#333" } }));
import { SharingDefaults } from "../components/SharingDefaults";
let tree: ReactTestRenderer;
async function mount() { await act(async () => { tree = create(React.createElement(SharingDefaults)); }); }
const modal = () => tree.root.findByType("Modal" as any).props.visible;
const buttons = () => tree.root.findAllByType("Pressable" as any);
beforeEach(() => { vi.clearAllMocks(); h.userId = "owner-a"; h.load.mockResolvedValue(null); h.save.mockResolvedValue(undefined); });
afterEach(async () => { if (tree) await act(async () => tree.unmount()); });
describe("one-time, owner-scoped sharing defaults", () => {
  it("preselects public but does not persist or publish before confirmation", async () => {
    await mount(); expect(modal()).toBe(true);
    expect(buttons()[0].props.accessibilityState.checked).toBe(true); expect(h.save).not.toHaveBeenCalled();
  });
  it("confirms future public defaults through the existing preference API only", async () => {
    await mount(); await act(async () => buttons()[2].props.onPress());
    expect(h.save).toHaveBeenCalledWith("owner-a", "public", expect.any(Function)); expect(modal()).toBe(false);
  });
  it("allows a private default", async () => {
    await mount(); await act(async () => buttons()[1].props.onPress());
    await act(async () => buttons()[2].props.onPress());
    expect(h.save).toHaveBeenCalledWith("owner-a", "private", expect.any(Function));
  });
  it.each(["public", "private", "followers"])("preserves an already chosen %s preference without resaving", async value => {
    h.load.mockResolvedValue(value); await mount(); expect(modal()).toBe(false); expect(h.save).not.toHaveBeenCalled();
  });
  it("does not prompt guests", async () => {
    h.userId = null; await mount(); expect(modal()).toBe(false); expect(h.load).not.toHaveBeenCalled();
  });
  it("discards late preference reads after account switch", async () => {
    let resolve!: (value: null) => void;
    h.load.mockImplementationOnce(() => new Promise(r => { resolve = r; }));
    await mount(); h.userId = "owner-b"; h.load.mockResolvedValue("private");
    await act(async () => tree.update(React.createElement(SharingDefaults)));
    await act(async () => resolve(null)); expect(modal()).toBe(false); expect(h.save).not.toHaveBeenCalled();
  });
  it("keeps the choice visible after persistence failure", async () => {
    h.save.mockRejectedValue(new Error("synthetic storage failure")); await mount();
    await act(async () => buttons()[2].props.onPress()); expect(modal()).toBe(true);
    expect(tree.root.findByProps({ accessibilityRole: "alert" }).props.children).toContain("try again");
  });
  it("wires future post defaults without updating old posts or recordings", () => {
    const hub = readFileSync(new URL("../components/profile/CommunityHub.tsx", import.meta.url), "utf8");
    expect(hub).toContain('setAudience(value==="public"?"members":"private")');
    expect(hub).toContain("if(active&&!audienceTouched.current)");
    const profile = readFileSync(new URL("../app/edit-profile.tsx", import.meta.url), "utf8");
    expect(profile).toContain('button("Save changes"');
    expect(profile).not.toContain("<ActivityAudiencePicker");
  });
});
