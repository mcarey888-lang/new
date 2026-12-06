import { beforeEach, describe, expect, it, vi } from "vitest";
const f = vi.hoisted(() => ({ pending: [] as { id: string; resolve: (b: Blob) => void }[] }));
vi.mock("react-native", () => ({ Platform: { OS: "web" } }));
vi.mock("@/utils/mountainLegacyStore", async () => import("../../utils/mountainLegacyStore"));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: { getItem: async () => null, setItem: async () => {} } }));
vi.mock("@workspace/api-client-react", () => ({
  prepareLegacyPhotoUpload: async () => { throw new Error("unused"); },
  completeLegacyPhotoUpload: async () => { throw new Error("unused"); },
  getLegacyPhoto: (id: string) => new Promise<Blob>(resolve => { f.pending.push({ id, resolve }); }),
}));
import { __legacyPhotoCacheSize, purgeLegacyPhotoCache, resolveLegacyPhoto } from "./legacyPhotoSync";
const auth = async () => ({ headers: { Authorization: "Bearer t" } });
const flush = () => new Promise(r => setTimeout(r, 0));
let created: string[] = []; let revoked: string[] = [];
beforeEach(() => {
  f.pending = []; created = []; revoked = [];
  (globalThis as any).URL.createObjectURL = () => { const u = `blob:u${created.length}`; created.push(u); return u; };
  (globalThis as any).URL.revokeObjectURL = (u: string) => { revoked.push(u); };
});

describe("photo cache generation fence", () => {
  it("logout while the download is unresolved: the late result is discarded, never cached or returned", async () => {
    const id = "33333333-3333-3333-3333-333333333333";
    const old = resolveLegacyPhoto("alice", id, auth);
    await flush();
    expect(f.pending).toHaveLength(1);
    await purgeLegacyPhotoCache("alice");
    // New owner loads independently while alice's request is still outstanding.
    const bob = resolveLegacyPhoto("bob", id, auth);
    // A fresh alice job after purge is not deduplicated onto the stale one.
    const fresh = resolveLegacyPhoto("alice", id, auth);
    await flush();
    expect(f.pending).toHaveLength(3);
    f.pending[0].resolve(new Blob(["old"]));
    await expect(old).rejects.toThrow(/account changed/);
    expect(created).toHaveLength(0);
    expect(__legacyPhotoCacheSize("alice")).toBe(0);
    f.pending[1].resolve(new Blob(["bob"]));
    await expect(bob).resolves.toBe("blob:u0");
    expect(__legacyPhotoCacheSize("bob")).toBe(1);
    // The stale job's finally must not have removed the newer inflight job.
    const again = resolveLegacyPhoto("alice", id, auth);
    await flush();
    expect(f.pending).toHaveLength(3);
    f.pending[2].resolve(new Blob(["new"]));
    await expect(fresh).resolves.toBe("blob:u1");
    await expect(again).resolves.toBe("blob:u1");
    expect(__legacyPhotoCacheSize("alice")).toBe(1);
    await purgeLegacyPhotoCache("alice");
    expect(revoked).toContain("blob:u1");
    expect(revoked).not.toContain("blob:u0");
    expect(__legacyPhotoCacheSize("bob")).toBe(1);
  });
});
