import { describe, expect, it, vi } from "vitest";
import { createOfflineOwnerStore } from "./offlineRecordingOwner";

function fixture(raw: string | null = null) {
  let value = raw;
  const storage = {
    getItemAsync: vi.fn(async () => value),
    setItemAsync: vi.fn(async (_key: string, next: string) => { value = next; }),
    deleteItemAsync: vi.fn(async () => { value = null; }),
  };
  return { storage, owner: createOfflineOwnerStore(storage, "fixture-only") };
}
function deferred() {
  let resolve!: () => void;
  return { promise: new Promise<void>(yes => { resolve = yes; }), resolve: () => resolve() };
}

describe("restricted offline recording owner (not authentication)", () => {
  it("has no default owner for a first installation", async () => {
    expect(await fixture().owner.read()).toBeNull();
  });
  it("restores only an explicitly remembered owner, not tokens or paid flags", async () => {
    const { owner, storage } = fixture();
    await owner.remember("user_A");
    expect(await owner.read()).toBe("user_A");
    expect(storage.setItemAsync.mock.calls[0][1]).toBe('{"version":1,"owner":"user_A"}');
  });
  it.each(['{broken', '{"version":1,"owner":"guest"}', '{"version":9,"owner":"user_A"}'])(
    "fails closed for invalid metadata: %s", async raw => {
      expect(await fixture(raw).owner.read()).toBeNull();
    });
  it("fails closed when secure storage cannot be read", async () => {
    const { owner, storage } = fixture();
    storage.getItemAsync.mockRejectedValue(Error("fixture storage failure"));
    expect(await owner.read()).toBeNull();
  });
  it("fences a delayed read across logout", async () => {
    const { owner, storage } = fixture('{"version":1,"owner":"user_A"}');
    const gate = deferred();
    storage.getItemAsync.mockImplementation(async () => { await gate.promise; return '{"version":1,"owner":"user_A"}'; });
    const read = owner.read();
    await Promise.resolve();
    const logout = owner.clear();
    gate.resolve();
    await logout;
    expect(await read).toBeNull();
  });
  it("orders a delayed remember before logout and cannot resurrect after process restart", async () => {
    const { owner, storage } = fixture();
    const gate = deferred();
    storage.setItemAsync.mockImplementationOnce(async () => { await gate.promise; });
    const write = owner.remember("user_A");
    await Promise.resolve();
    const clear = owner.clear();
    gate.resolve(); await Promise.all([write, clear]);
    expect(await createOfflineOwnerStore(storage, "fixture-only").read()).toBeNull();
  });
  it("keeps the new account when a previous deletion is delayed", async () => {
    const { owner, storage } = fixture();
    const gate = deferred();
    storage.deleteItemAsync.mockImplementationOnce(async () => { await gate.promise; });
    const clear = owner.clear();
    await Promise.resolve();
    const remember = owner.remember("user_B");
    gate.resolve(); await Promise.all([clear, remember]);
    expect(await owner.read()).toBe("user_B");
  });
  it("revokes mounted access synchronously and reports failed durable logout", async () => {
    const { owner, storage } = fixture();
    await owner.remember("user_A");
    const revoked = vi.fn();
    owner.subscribe(revoked);
    storage.deleteItemAsync.mockRejectedValue(Error("fixture delete failure"));
    const clear = owner.clear();
    expect(revoked).toHaveBeenCalledOnce();
    expect(await owner.read()).toBeNull();
    await expect(clear).rejects.toThrow("fixture delete failure");
  });
});
