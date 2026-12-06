import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const f = vi.hoisted(() => ({
  owner: "alice" as string | null, storage: new Map<string, string>(), offline: false,
  foreground: null as null | ((state: string) => void), handoffs: [] as Array<{ owner: string; body: any }>,
  remote: new Map<string, any[]>(), hold: null as null | Promise<void>,
  app: { isLoading: false, exploreHikes: [{ id: "stale-alice-hike", elevationGain: 9999 }] },
}));
vi.mock("@clerk/expo", () => ({
  useAuth: () => ({ userId: f.owner, isLoaded: true,
    getToken: async () => f.owner ? `test.${btoa(JSON.stringify({ sub: f.owner }))}.test` : null }),
}));
vi.mock("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }));
vi.mock("react-native", () => ({
  Platform: { OS: "web" },
  AppState: { addEventListener: (_event: string, callback: typeof f.foreground) => {
    f.foreground = callback; return { remove() { f.foreground = null; } };
  } },
}));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (key: string) => f.storage.get(key) ?? null,
    setItem: async (key: string, value: string) => { f.storage.set(key, value); },
  },
}));
vi.mock("@/context/AppContext", () => ({ useApp: () => f.app }));
vi.mock("@/utils/authRequest", () => ({
  tokenBelongsToUser: (token: string, owner: string) => JSON.parse(atob(token.split(".")[1])).sub === owner,
}));
vi.mock("@/utils/mountainLegacyStore", async () => import("./mountainLegacyStore"));
vi.mock("@/components/legacy/legacyPhotoSync", async () => import("../components/legacy/legacyPhotoSync"));
vi.mock("@/components/legacy/legacyModel", async () => import("../components/legacy/legacyModel"));
vi.mock("@workspace/api-client-react", () => ({
  getGetLegacyLeaderboardQueryKey: (p: unknown) => ["/api/mountain-legacy/leaderboard", p],
  prepareLegacyPhotoUpload: async () => { throw new Error("unused"); },
  completeLegacyPhotoUpload: async () => { throw new Error("unused"); },
  getLegacyPhoto: async () => { throw new Error("unused"); },
  deleteLegacyPhoto: async () => ({}), getLegacyPhotoInventory: async () => ({}),
  getLegacyRouteEstimates: async () => ({}), verifyLegacyRecording: async () => ({}),
  getMountainLegacy: async (options: RequestInit) => {
    if (f.offline) throw new Error("Synthetic offline");
    const owner = JSON.parse(atob((options.headers as any).Authorization.split(".")[1])).sub;
    return { outings: f.remote.get(owner) ?? [], gps: [], gpsCoverage: "Synthetic isolated history" };
  },
  syncMountainLegacy: async (body: any, options: RequestInit) => {
    if (f.offline) throw new Error("Synthetic offline");
    const owner = JSON.parse(atob((options.headers as any).Authorization.split(".")[1])).sub;
    f.handoffs.push({ owner, body });
    if (f.hold) await f.hold;
    f.remote.set(owner, body.outings);
    return { ok: true };
  },
}));
import { useMountainLegacy } from "../hooks/useMountainLegacy";
import { useCollectedSummits } from "../hooks/useCollectedSummits";
import { newMountainVisit } from "./legacyMountainIntegration";
vi.mock("@/utils/legacyMountainIntegration", () => import("./legacyMountainIntegration"));
import { legacyOutingSchema } from "@workspace/mountain-legacy";
let current: ReturnType<typeof useMountainLegacy>;
let tree: ReactTestRenderer | undefined;
function Harness() { current = useMountainLegacy(); return null; }
const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 15)); });
const outing = legacyOutingSchema.parse({
  id: "synthetic", revision: 1,
  peaks: [{ id: "p", name: "Synthetic peak", elevationM: 500, country: null, region: null, latitude: null, longitude: null }],
  date: { precision: "unknown" }, gain: { source: "manual", metres: 100 }, distanceKm: null,
  createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z",
});
beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  f.owner = "alice"; f.storage.clear(); f.remote.clear(); f.handoffs = [];
  f.offline = false; f.hold = null;
});
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined;
});
async function mount() { await act(async () => { tree = create(<Harness />); }); await settle(); }
describe("actual Mountain Legacy hook orchestration with isolated adapters", () => {
  it("indexes canonical pending visits after an offline remount without leaking them across owners", async () => {
    const id = "11111111-1111-4111-8111-111111111111";
    f.offline = true;
    await mount();
    const visit = newMountainVisit({ ...outing.peaks[0], id }, "pending-visit", outing.createdAt);
    await act(async () => { await current.save(visit); }); await settle();
    await act(async () => tree!.unmount());
    let index!: ReturnType<typeof useCollectedSummits>;
    function Index() { index = useCollectedSummits(); return null; }
    await act(async () => { tree = create(<Index />); }); await settle();
    expect(index.counts.get(id)).toBe(1);
    expect(index.ownerId).toBe("alice");
    f.owner = "bob";
    await act(async () => tree!.update(<Index />)); await settle();
    expect(index.counts.size).toBe(0);
    f.owner = "alice";
    await act(async () => tree!.update(<Index />)); await settle();
    expect(index.counts.get(id)).toBe(1);
    f.owner = null;
    await act(async () => tree!.update(<Index />)); await settle();
    expect(index.counts.size).toBe(0);
    expect(index.ownerId).toBeNull();
  });
  it("saves offline, survives a hook remount and retries idempotently on foreground", async () => {
    f.offline = true;
    await mount();
    await act(async () => { await current.save(outing); }); await settle();
    expect(current.stats.manualM).toBe(100);
    expect(current.syncStatus).toBe("error");
    await act(async () => tree!.unmount()); tree = undefined;
    await mount();
    expect(current.stats.uniqueSummits).toBe(1);
    f.offline = false;
    await act(async () => { f.foreground?.("active"); }); await settle();
    expect(current.syncStatus).toBe("synced");
    expect(f.handoffs).toHaveLength(1);
    await act(async () => { await current.refresh(); });
    expect(f.handoffs).toHaveLength(1);
  });
  it("never exposes stale AppContext GPS when switching account or signing out", async () => {
    f.storage.set("summitready_explore_hikes_alice", JSON.stringify([{
      id: "real-alice-hike", date: "2025-01-01", trackPoints: [{}, {}], elevationGain: 300, distance: 5,
    }]));
    await mount();
    expect(current.stats.trackedM).toBe(300);
    f.owner = "bob";
    await act(async () => tree!.update(<Harness />)); await settle();
    expect(current.stats.combinedM).toBe(0);
    expect(current.gps).toEqual([]);
    f.owner = null;
    await act(async () => tree!.update(<Harness />)); await settle();
    expect(current.outings).toEqual([]);
    expect(current.gps).toEqual([]);
  });
  it("collapses multiple offline edits and recalculates deletion without touching GPS", async () => {
    f.offline = true; await mount();
    await act(async () => { await current.save(outing); }); await settle();
    await act(async () => { await current.save({ ...outing, gain: { source: "manual", metres: 200 } }); }); await settle();
    expect(current.stats.manualM).toBe(200);
    expect(current.outings[0].revision).toBe(1);
    await act(async () => { await current.remove(outing.id); }); await settle();
    expect(current.stats.uniqueSummits).toBe(0);
    expect(current.stats.manualM).toBe(0);
  });
  it("does not redirect a pending owner handoff into another account", async () => {
    await mount();
    let release!: () => void;
    f.hold = new Promise<void>(resolve => { release = resolve; });
    await act(async () => { await current.save(outing); }); await settle();
    expect(f.handoffs[0].owner).toBe("alice");
    f.owner = "bob";
    await act(async () => tree!.update(<Harness />));
    f.hold = null; release(); await settle();
    expect(current.stats.combinedM).toBe(0);
    expect(f.handoffs.every(handoff => handoff.owner === "alice")).toBe(true);
  });
});
