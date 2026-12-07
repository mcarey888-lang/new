import React, { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const f = vi.hoisted(() => ({
  returnTo: "summit-selection" as unknown, history: false, values: new Map<string, string>(),
  replace: vi.fn(), back: vi.fn(), rejectRead: false,
}));
vi.mock("expo-router", () => ({
  useLocalSearchParams: () => ({ returnTo: f.returnTo }),
  router: { replace: f.replace, back: f.back, canGoBack: () => f.history },
}));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: {
  getItem: async (key: string) => { if (f.rejectRead) throw new Error("isolated storage failure"); return f.values.get(key) ?? null; },
} }));
import { useSummitSignupBack, hasSignupSummitReview } from "./useSummitSignupBack";
import { PENDING_SUMMITS_KEY, writePendingSelection } from "./pendingSummits";
let id = 0, tree: ReactTestRenderer | null;
const storage = {
  getItem: async (key: string) => f.values.get(key) ?? null,
  setItem: async (key: string, value: string) => { f.values.set(key, value); },
  removeItem: async (key: string) => { f.values.delete(key); },
};
const peak = { id: "fixture-helvellyn", name: "Helvellyn", elevationM: 950, country: "England", region: "Lake District",
  latitude: 54.527, longitude: -3.017, classificationCodes: [] };
function Harness() {
  const result = useSummitSignupBack();
  return React.createElement("Back", { accessibilityLabel: result.label, onPress: result.back, disabled: result.busy });
}
async function mount() { await act(async () => { tree = create(<Harness />); }); }
async function tap() { await act(async () => { await tree!.root.findByType("Back").props.onPress(); }); }
async function select() { await writePendingSelection(storage, [peak], null, () => `fixture-${++id}`); }
function mutate(update: Record<string, unknown>) {
  const draft = JSON.parse(f.values.get(PENDING_SUMMITS_KEY)!);
  f.values.set(PENDING_SUMMITS_KEY, JSON.stringify({ ...draft, ...update }));
}
beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  f.values.clear(); f.returnTo = "summit-selection"; f.history = false; f.rejectRead = false; id = 0; tree = null;
  vi.clearAllMocks();
});
afterEach(async () => { if (tree) await act(async () => tree!.unmount()); });
describe("actual signup Back hook with durable anonymous draft", () => {
  it.each([false, true])("returns to review after remount/reload regardless of browser history=%s", async history => {
    await select(); f.history = history; await mount();
    await act(async () => tree!.unmount()); tree = null; await mount();
    expect(tree!.root.findByType("Back").props.accessibilityLabel).toBe("Back to selected summit review");
    const before = f.values.get(PENDING_SUMMITS_KEY);
    await tap();
    expect(f.replace).toHaveBeenCalledExactlyOnceWith("/add-summits?review=1");
    expect(f.back).not.toHaveBeenCalled();
    expect(f.values.get(PENDING_SUMMITS_KEY)).toBe(before);
  });
  it.each(["expired", "cleared", "empty", "saved", "other-owner", "corrupt"])("uses ordinary Back for %s selection", async kind => {
    await select(); f.history = true;
    if (kind === "expired") mutate({ expiresAt: Date.now() - 1 });
    if (kind === "cleared") f.values.clear();
    if (kind === "empty") mutate({ entries: [] });
    if (kind === "saved") mutate({ saved: true });
    if (kind === "other-owner") mutate({ owner: "synthetic-private-owner" });
    if (kind === "corrupt") f.values.set(PENDING_SUMMITS_KEY, "invalid json");
    await mount();
    expect(tree!.root.findByType("Back").props.accessibilityLabel).toBe("Back");
    await tap(); expect(f.back).toHaveBeenCalledOnce(); expect(f.replace).not.toHaveBeenCalled();
  });
  it.each(["training", undefined, "paywall"])("does not hijack normal signup intent %s despite an existing draft", async returnTo => {
    await select(); f.returnTo = returnTo; await mount(); await tap();
    expect(f.replace).toHaveBeenCalledExactlyOnceWith("/");
    expect(tree!.root.findByType("Back").props.accessibilityLabel).toBe("Back");
  });
  it.each(["expire", "clear"])("revalidates a draft that changes after the label renders: %s", async kind => {
    await select(); f.history = true; await mount();
    expect(tree!.root.findByType("Back").props.accessibilityLabel).toContain("summit review");
    if (kind === "expire") mutate({ expiresAt: Date.now() - 1 }); else f.values.clear();
    await tap(); expect(f.back).toHaveBeenCalledOnce(); expect(f.replace).not.toHaveBeenCalled();
  });
  it("fails closed on storage failure and guards same-frame double taps", async () => {
    await select(); await mount(); f.rejectRead = true;
    await act(async () => {
      const press = tree!.root.findByType("Back").props.onPress;
      await Promise.all([press(), press()]);
    });
    expect(f.replace).toHaveBeenCalledExactlyOnceWith("/");
  });
  it("does not even read storage for an unrelated route", async () => {
    const getItem = vi.fn();
    expect(await hasSignupSummitReview({ ...storage, getItem }, "paywall")).toBe(false);
    expect(getItem).not.toHaveBeenCalled();
  });
});
