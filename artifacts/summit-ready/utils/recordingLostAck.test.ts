import { beforeEach, describe, expect, it, vi } from "vitest";
const disk = vi.hoisted(() => new Map<string, string>());
vi.mock("@react-native-async-storage/async-storage", () => ({ default: {
  getItem: async (key: string) => disk.get(key) ?? null,
  setItem: async (key: string, value: string) => { disk.set(key, value); },
} }));
import { enqueueSyncPending, retrySyncOutbox, readOutbox, privateHikeBackupStatus } from "./syncOutbox";
const token = (owner: string) => `e30.${btoa(JSON.stringify({ sub: owner }))}.synthetic`;
const revision = "2026-11-02T00:00:00.000Z";
const item = {
  id: "private-hike:recording-a", kind: "private-hike" as const,
  url: "https://synthetic.invalid/recorded-hikes", method: "PUT" as const,
  body: { hikeId: "recording-a", revision, snapshot: { id: "recording-a" } },
};
beforeEach(() => { disk.clear(); vi.unstubAllGlobals(); });
describe("private recording lost acknowledgment / reconnect", () => {
  it("retains an unacknowledged commit then safely retries the same owner/hike/revision", async () => {
    const server = new Map<string, string>(); let writes = 0; let attempts = 0;
    vi.stubGlobal("fetch", vi.fn(async (_url, options) => {
      const body = JSON.parse(options.body);
      const id = `synthetic-a:${body.hikeId}`;
      if (!server.has(id)) { server.set(id, body.revision); writes++; }
      if (++attempts === 1) throw new Error("synthetic: committed but connection lost");
      return new Response(JSON.stringify({ ok: true, hikeId: body.hikeId, revision: body.revision }));
    }));
    await enqueueSyncPending("synthetic-a", item);
    await retrySyncOutbox("synthetic-a", async () => token("synthetic-a"));
    expect((await readOutbox("synthetic-a"))[0].state).toBe("failed");
    expect((await privateHikeBackupStatus("synthetic-a", "recording-a", revision)).state).not.toBe("synced");
    // Owner switch cannot send the queued private recording.
    await retrySyncOutbox("synthetic-a", async () => token("synthetic-b"));
    expect(attempts).toBe(1);
    // Three simultaneous reconnect triggers coalesce into one worker.
    await Promise.all([1, 2, 3].map(() =>
      retrySyncOutbox("synthetic-a", async () => token("synthetic-a"))));
    expect(attempts).toBe(2); expect(writes).toBe(1);
    expect(await readOutbox("synthetic-a")).toEqual([]);
    expect((await privateHikeBackupStatus("synthetic-a", "recording-a", revision)).state).toBe("synced");
    expect((await privateHikeBackupStatus("synthetic-b", "recording-a", revision)).state).not.toBe("synced");
  });
  it("does not remove a newer payload when the older in-flight acknowledgment arrives", async () => {
    let acknowledge!: () => void; let sent!: () => void;
    const started = new Promise<void>(resolve => { sent = resolve; });
    const wait = new Promise<void>(resolve => { acknowledge = resolve; });
    vi.stubGlobal("fetch", vi.fn(async (_url, options) => {
      const body = JSON.parse(options.body); sent(); await wait;
      return new Response(JSON.stringify({ ok: true, hikeId: body.hikeId, revision: body.revision }));
    }));
    await enqueueSyncPending("synthetic-a", item);
    const retry = retrySyncOutbox("synthetic-a", async () => token("synthetic-a"));
    await started;
    const nextRevision = "2026-11-02T00:00:01.000Z";
    await enqueueSyncPending("synthetic-a", { ...item, body: { ...item.body, revision: nextRevision } });
    acknowledge(); await retry;
    expect(await readOutbox("synthetic-a")).toHaveLength(1);
    expect((await privateHikeBackupStatus("synthetic-a", "recording-a", nextRevision)).state).not.toBe("synced");
    await retrySyncOutbox("synthetic-a", async () => token("synthetic-a"));
    expect((await privateHikeBackupStatus("synthetic-a", "recording-a", nextRevision)).state).toBe("synced");
  });
});
