import React, { act } from "react";
import { create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const f = vi.hoisted(() => ({
  owner: "fixture-a" as string | null, read: vi.fn<(key: string) => Promise<string | null>>(),
}));
vi.mock("@clerk/expo", () => ({ useAuth: () => ({ userId: f.owner }) }));
vi.mock("expo-router", async () => {
  const { useEffect } = await import("react");
  return { useFocusEffect: (fn: () => (() => void)) => useEffect(fn, [fn]) };
});
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: (key: string) => f.read(key) } }));
vi.mock("@/utils/legacyProfile", async () => import("./legacyProfile"));
import { useLegacyExpeditionCount } from "../hooks/useLegacyExpeditionCount";
let current: number | null, tree: ReactTestRenderer | null = null;
function Probe() { current = useLegacyExpeditionCount(1); return null; }
beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true; f.owner = "fixture-a"; f.read.mockReset();
});
afterEach(async () => { if (tree) await act(async () => tree!.unmount()); tree = null; });
async function mount() { await act(async () => { tree = create(<Probe />); }); }
describe("current-account completion count", () => {
  it("reads only the explicitly current owner key", async () => {
    f.read.mockResolvedValue('[{"id":"one","expeditionStatus":"complete"}]');
    await mount();
    expect(f.read).toHaveBeenCalledWith("summitready_expeditions_fixture-a");
    expect(current).toBe(1);
  });
  it("does not show another owner's late response during account switch", async () => {
    let release!: (s: string) => void;
    f.read.mockImplementation(key => key.endsWith("fixture-a") ? new Promise(r => { release = r; }) : Promise.resolve("[]"));
    await mount(); expect(current).toBeNull();
    f.owner = "fixture-b";
    await act(async () => tree!.update(<Probe />));
    expect(current).toBe(0);
    await act(async () => release('[{"id":"old","expeditionStatus":"complete"}]'));
    expect(current).toBe(0);
  });
  it("shows unknown after read failure and clears on logout", async () => {
    f.read.mockRejectedValue(new Error("Synthetic read error"));
    await mount(); expect(current).toBeNull();
    f.owner = null;
    await act(async () => tree!.update(<Probe />));
    expect(current).toBeNull();
    expect(f.read).toHaveBeenCalledTimes(1);
  });
  it("immediately hides a previously loaded positive count on logout", async () => {
    f.read.mockResolvedValue('[{"id":"one","expeditionStatus":"complete"}]');
    await mount(); expect(current).toBe(1);
    f.owner = null;
    await act(async () => tree!.update(<Probe />));
    expect(current).toBeNull();
    expect(f.read).toHaveBeenCalledTimes(1);
  });
});
