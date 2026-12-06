import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const f = vi.hoisted(() => ({
  owner: "alice" as string | null, storage: new Map<string, string>(), offline: false,
  remote: new Map<string, any[]>(), conflict: false, getFails: false, handoffs: [] as any[],
  prepares: [] as string[], puts: [] as any[], completes: [] as string[], putFails: false, gets: [] as any[], deletes: [] as string[], prepareConflict: false,
}));
const ownerOf = (options: RequestInit) => JSON.parse(atob((options.headers as any).Authorization.split(" ")[1].split(".")[1])).sub;
vi.mock("expo-crypto", () => ({ randomUUID: () => crypto.randomUUID() }));
vi.mock("@clerk/expo", () => ({
  useAuth: () => ({ userId: f.owner, isLoaded: true,
    getToken: async () => f.owner ? `test.${btoa(JSON.stringify({ sub: f.owner }))}.test` : null }),
}));
vi.mock("react-native", () => ({ Platform: { OS: "web" }, AppState: { addEventListener: () => ({ remove() {} }) } }));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: async (key: string) => f.storage.get(key) ?? null,
    setItem: async (key: string, value: string) => { f.storage.set(key, value); },
  },
}));
const appValue = { isLoading: false, exploreHikes: [] };
vi.mock("@/context/AppContext", () => ({ useApp: () => appValue }));
vi.mock("@/utils/authRequest", () => ({
  tokenBelongsToUser: (token: string, owner: string) => JSON.parse(atob(token.split(".")[1])).sub === owner,
}));
vi.mock("@/utils/mountainLegacyStore", async () => import("./mountainLegacyStore"));
vi.mock("@/components/legacy/legacyPhotoStorage", async () => import("../components/legacy/legacyPhotoStorage"));
vi.mock("@/components/legacy/legacyPhotoSync", async () => import("../components/legacy/legacyPhotoSync"));
vi.mock("@/components/legacy/legacyModel", async () => import("../components/legacy/legacyModel"));
vi.mock("@workspace/api-client-react", () => ({
  getGetLegacyLeaderboardQueryKey: (p: unknown) => ["/api/mountain-legacy/leaderboard", p],
  prepareLegacyPhotoUpload: async (body: any) => { if (f.offline) throw new Error("offline"); if (f.prepareConflict) throw Object.assign(new Error("ready"), { status: 409 }); f.prepares.push(body.photoId); return { photoId: body.photoId, uploadUrl: `/mountain-legacy/photos/${body.photoId}/content` }; },
  uploadLegacyPhotoBytes: async (id: string, body: Blob, options: RequestInit) => {
    if (f.putFails) throw new Error("offline");
    f.puts.push({ id, body, owner: ownerOf(options) });
    return null;
  },
  completeLegacyPhotoUpload: async (id: string) => { f.completes.push(id); return { reference: `legacy-photo:${id}` }; },
  getLegacyPhoto: async (id: string, options: RequestInit) => { f.gets.push({ id, owner: ownerOf(options) }); return new Blob(["x"]); },
  deleteLegacyPhoto: async (id: string) => { f.deletes.push(id); if (id === "a") throw Object.assign(new Error("in use"), { status: 409 }); return null; },
  getLegacyPhotoInventory: async () => ({ photos: [{ photoId: "a", sizeBytes: 10, state: "ready", referenced: false }], quotaBytes: 104857600, maxPhotos: 200 }),
  getLegacyRouteEstimates: async () => ({ status: "available", routes: [{ id: "r", name: "Route", ascentM: 1340, evidence: "" }] }),
  verifyLegacyRecording: async (id: string) => ({ status: "insufficient_evidence", reasons: [`Track ${id} too sparse`] }),
  getMountainLegacy: async (options: RequestInit) => {
    if (f.getFails) throw new Error("offline");
    return { outings: f.remote.get(ownerOf(options)) ?? [], gps: [], gpsCoverage: "Synthetic" };
  },
  syncMountainLegacy: async (body: any, options: RequestInit) => {
    if (f.offline) throw new Error("offline");
    f.handoffs.push({ owner: ownerOf(options), body });
    if (f.conflict) throw Object.assign(new Error("Conflict"), { status: 409 });
    f.remote.set(ownerOf(options), body.outings);
    return { ok: true };
  },
}));
import { useMountainLegacy } from "../hooks/useMountainLegacy";
import { legacyOutingSchema } from "@workspace/mountain-legacy";
import { legacyStorageKey } from "./mountainLegacyStore";
let current: ReturnType<typeof useMountainLegacy>;
let tree: ReactTestRenderer | undefined;
function Harness() { current = useMountainLegacy(); return null; }
const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 20)); });
const base = legacyOutingSchema.parse({
  id: "o1", revision: 1,
  peaks: [{ id: "p", name: "Synthetic peak", elevationM: 500, country: null, region: null, latitude: null, longitude: null }],
  date: { precision: "unknown" }, gain: { source: "manual", metres: 100 }, distanceKm: null,
  createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z",
});
const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
  if (init?.method === "PUT" || /mountain-legacy\/photos/.test(url)) throw new Error(`uploadUrl must never be fetched: ${url}`);
  return new Response(new Blob([new Uint8Array(2048)]), { status: 200 });
});
beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  (globalThis as any).fetch = fetchMock;
  f.owner = "alice"; f.storage.clear(); f.remote.clear(); f.handoffs = []; f.offline = false; f.conflict = false; f.getFails = false;
  fetchMock.mockClear();
  f.prepares = []; f.puts = []; f.completes = []; f.putFails = false; f.gets = []; f.deletes = []; f.prepareConflict = false;
});
afterEach(async () => { if (tree) await act(async () => tree!.unmount()); tree = undefined; });
async function mount() { await act(async () => { tree = create(<Harness />); }); await settle(); }
const stored = (owner = "alice") => JSON.parse(f.storage.get(legacyStorageKey(owner))!);

describe("409 conflict orchestration", () => {
  it("retains an offline outing across unmount/relaunch and retries the same identity once", async () => {
    f.offline = true; f.getFails = true;
    await mount();
    await act(async () => { await current.save({ ...base, notes: "offline before relaunch" }); }); await settle();
    expect(stored().pending).toEqual(["o1"]);
    await act(async () => tree!.unmount()); tree = undefined;
    // New mounted client, same durable bytes; no in-memory hook state survives.
    f.offline = false; f.getFails = false;
    await mount();
    expect(stored().pending).toEqual([]);
    expect(f.remote.get("alice")).toEqual([expect.objectContaining({ id: "o1", notes: "offline before relaunch" })]);
    const delivered = f.handoffs.length;
    await act(async () => { await current.refresh(); }); await settle();
    expect(f.handoffs).toHaveLength(delivered);
    expect(stored().outings).toHaveLength(1);
  });
  it("persists an explicit keep-mine decision offline and archives both versions through relaunch", async () => {
    f.remote.set("alice", [{ ...base, revision: 2, notes: "server version" }]);
    f.storage.set(legacyStorageKey("alice"), JSON.stringify({ version: 1,
      outings: [{ ...base, revision: 2, notes: "pending local version" }], acknowledged: { o1: 1 }, pending: ["o1"] }));
    f.conflict = true; await mount();
    f.offline = true;
    await act(async () => { await current.resolveConflict("o1", "local"); }); await settle();
    expect(stored().pending).toContain("o1");
    expect(stored().resolutions).toHaveLength(1);
    await act(async () => tree!.unmount()); tree = undefined;
    f.offline = false; f.conflict = false;
    await mount();
    expect(stored().pending).toEqual([]);
    expect(f.remote.get("alice")?.find(o => o.id === "o1")?.notes).toBe("pending local version");
    const archive = JSON.stringify(stored().resolutions);
    expect(archive).toContain("server version");
    expect(archive).toContain("pending local version");
  });
  it("fetches server history on 409, exposes the conflict and keeps pending work", async () => {
    f.remote.set("alice", [{ ...base, revision: 2, notes: "edited elsewhere" }]);
    f.storage.set(legacyStorageKey("alice"), JSON.stringify({ version: 1, outings: [{ ...base, revision: 2, notes: "mine" }], acknowledged: { o1: 1 }, pending: ["o1"] }));
    f.conflict = true;
    await mount();
    expect(current.syncStatus).toBe("conflict");
    expect(current.conflicts).toHaveLength(1);
    expect(current.conflicts[0].server?.notes).toBe("edited elsewhere");
    expect(stored().pending).toContain("o1");
    expect(current.outings.find(o => o.id === "o1")?.notes).toBe("mine");
  });
  it("keeps pending work when the 409 follow-up fetch fails", async () => {
    f.conflict = true; f.getFails = true;
    await mount();
    await act(async () => { await current.save(base); }); await settle();
    expect(current.syncStatus).toBe("conflict");
    expect(current.error).toMatch(/preserved/);
    expect(stored().pending).toEqual(["o1"]);
  });
  it("keep-both after a server deletion never resurrects the tombstone id", async () => {
    f.remote.set("alice", [{ ...base, revision: 2, deleted: true }]);
    f.storage.set(legacyStorageKey("alice"), JSON.stringify({ version: 1, outings: [{ ...base, revision: 2, notes: "mine" }], acknowledged: { o1: 1 }, pending: ["o1"] }));
    f.conflict = true;
    await mount();
    await expect(current.resolveConflict("o1", "local")).rejects.toThrow(/deleted/);
    f.conflict = false;
    await act(async () => { await current.resolveConflict("o1", "both"); }); await settle();
    const s = stored();
    expect(s.outings.find((o: any) => o.id === "o1").deleted).toBe(true);
    const copy = s.outings.find((o: any) => o.id !== "o1");
    expect(copy.notes).toBe("mine");
    expect(copy.mergedOriginals.length).toBe(2);
    expect(s.resolutions[0]).toMatchObject({ id: "o1", choice: "both" });
    expect(current.conflicts).toEqual([]);
  });
});

describe("photo upload orchestration", () => {
  it("uploads a Blob once with a stable id, retries offline without re-uploading, sends refs only in payload", async () => {
    await mount();
    f.putFails = true;
    await act(async () => { await current.save({ ...base, photos: ["blob:http://local/a"] }); }); await settle();
    expect(f.handoffs).toHaveLength(0);
    expect(current.photoBacklog).toBe(1);
    const firstId = stored().photos["blob:http://local/a"].photoId;
    f.putFails = false;
    await act(async () => { await current.refresh(); }); await settle();
    expect(f.puts).toHaveLength(1);
    expect(f.puts[0].body).toBeInstanceOf(Blob);
    expect(f.puts[0]).toMatchObject({ id: firstId, owner: "alice" });
    // Only device blob reads go through fetch; never the informational uploadUrl or with owner headers.
    for (const [u, init] of fetchMock.mock.calls) {
      expect(String(u)).toMatch(/^blob:/);
      expect((init as RequestInit | undefined)?.headers).toBeUndefined();
    }
    expect(new Set(f.prepares)).toEqual(new Set([firstId]));
    expect(f.handoffs[0].body.outings[0].photos).toEqual([`legacy-photo:${firstId}`]);
    // Local record still renders from the retained device file.
    expect(current.outings[0].photos[0]).toBe(`legacy-photo:${firstId}`);
    expect(await current.photoUri(`legacy-photo:${firstId}`)).toBe("blob:http://local/a");
    await act(async () => { await current.refresh(); }); await settle();
    expect(f.puts).toHaveLength(1);
  });
  it("loads private photos through the owner-token resolver and reports 409 deletes as in use", async () => {
    await mount();
    const id = "11111111-1111-1111-1111-111111111111";
    (globalThis as any).URL.createObjectURL = () => "blob:private";
    (globalThis as any).URL.revokeObjectURL = () => {};
    expect(await current.photoUri(`legacy-photo:${id}`)).toBe("blob:private");
    expect(f.gets).toEqual([{ id, owner: "alice" }]);
    expect(await current.deleteServerPhoto("a")).toBe("in-use");
    const v = await current.verifyRecording("h1");
    expect(v.eligible).toBe(false);
    expect(v.reasons[0]).toMatch(/sparse/);
    const routes = await current.routeEstimates("ben-nevis");
    expect(routes.status).toBe("unavailable");
  });

  it("fails closed for another account's file, https: and data: references", async () => {
    await mount();
    for (const bad of ["file:///docs/mountain-legacy/bob/x.jpg", "https://evil.example/x.jpg", "data:image/png;base64,AAAA", "content://x"]) {
      await expect(current.photoUri(bad)).rejects.toThrow(/not stored for your account/);
    }
    // A malicious device path inside an outing is never read, uploaded or sent.
    await act(async () => { await current.save({ ...base, photos: ["file:///docs/mountain-legacy/bob/x.jpg"] }); }); await settle();
    expect(f.puts).toHaveLength(0);
    expect(f.handoffs).toHaveLength(0);
    expect(stored().pending).toEqual(["o1"]);
    expect(stored().photos).toEqual({});
  });
  it("normalizes archived mergedOriginals photos to refs and keeps the device snapshot", async () => {
    await mount();
    const archived = { ...base, id: "old", photos: ["blob:http://local/old"], mergedOriginals: [] };
    await act(async () => { await current.save({ ...base, photos: [], mergedOriginals: [archived] }); }); await settle();
    const id = stored().photos["blob:http://local/old"].photoId;
    expect(f.handoffs).toHaveLength(1);
    const sent = JSON.stringify(f.handoffs[0].body);
    expect(sent).not.toMatch(/blob:/);
    expect(f.handoffs[0].body.outings[0].mergedOriginals[0].photos).toEqual([`legacy-photo:${id}`]);
    // The device original stays mapped and still renders locally after the server copy reconciles.
    expect(stored().photos["blob:http://local/old"].state).toBe("ready");
    expect(await current.photoUri(`legacy-photo:${id}`)).toBe("blob:http://local/old");
  });
  it("cancels a pending upload reservation without touching the outing original", async () => {
    await mount();
    f.putFails = true;
    await act(async () => { await current.save({ ...base, photos: ["blob:http://local/p"] }); }); await settle();
    const id = current.pendingUploads[0].photoId;
    let r: string = "";
    await act(async () => { r = await current.discardPendingUpload(id); });
    expect(r).toBe("deleted");
    expect(f.deletes).toEqual([id]);
    expect(stored().photos).toEqual({});
    expect(stored().outings[0].photos).toEqual(["blob:http://local/p"]);
    expect(stored().pending).toEqual(["o1"]);
  });
  it("revokes object URLs and refuses the cache on account change", async () => {
    const revoked: string[] = [];
    (globalThis as any).URL.createObjectURL = () => `blob:private-${f.gets.length}`;
    (globalThis as any).URL.revokeObjectURL = (u: string) => { revoked.push(u); };
    await mount();
    const id = "22222222-2222-2222-2222-222222222222";
    await current.photoUri(`legacy-photo:${id}`);
    const { purgeLegacyPhotoCache, __legacyPhotoCacheSize } = await import("../components/legacy/legacyPhotoSync");
    expect(__legacyPhotoCacheSize("alice")).toBeGreaterThan(0);
    await purgeLegacyPhotoCache("alice");
    expect(revoked.length).toBeGreaterThan(0);
    expect(__legacyPhotoCacheSize("alice")).toBe(0);
    f.owner = "bob";
    await act(async () => { tree!.update(<Harness />); }); await settle();
    await current.photoUri(`legacy-photo:${id}`);
    expect(f.gets.at(-1)).toEqual({ id, owner: "bob" });
  });
  it("prepare 409 (already ready) skips the byte upload and completes the same id", async () => {
    await mount();
    f.prepareConflict = true;
    await act(async () => { await current.save({ ...base, photos: ["blob:http://local/r"] }); }); await settle();
    const id = stored().photos["blob:http://local/r"].photoId;
    expect(f.puts).toHaveLength(0);
    expect(f.completes).toEqual([id]);
    expect(f.handoffs[0].body.outings[0].photos).toEqual([`legacy-photo:${id}`]);
  });
});
