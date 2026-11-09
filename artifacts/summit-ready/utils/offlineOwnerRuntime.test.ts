import { beforeEach, describe, expect, it, vi } from "vitest";
const f = vi.hoisted(() => ({
  secure: new Map<string, string>(), local: new Map<string, string>(),
  failSecureDelete: false, failLocalWrite: false, failLocalRead: false,
}));
vi.mock("expo-secure-store", () => ({
  AFTER_FIRST_UNLOCK: "after-first-unlock",
  getItemAsync: async (key: string) => f.secure.get(key) ?? null,
  setItemAsync: async (key: string, value: string) => { f.secure.set(key, value); },
  deleteItemAsync: async (key: string) => {
    if (f.failSecureDelete) throw Error("synthetic keychain failure");
    f.secure.delete(key);
  },
}));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: {
  getItem: async (key: string) => {
    if (f.failLocalRead) throw Error("synthetic local failure");
    return f.local.get(key) ?? null;
  },
  setItem: async (key: string, value: string) => {
    if (f.failLocalWrite) throw Error("synthetic local failure");
    f.local.set(key, value);
  },
  removeItem: async (key: string) => { f.local.delete(key); },
} }));
async function runtime() {
  vi.resetModules();
  return (await import("./offlineOwnerRuntime")).offlineOwner;
}
beforeEach(() => {
  f.secure.clear(); f.local.clear();
  f.failSecureDelete = f.failLocalWrite = f.failLocalRead = false;
});
describe("durable offline-owner revocation", () => {
  it("restores after process restart without putting the owner in ordinary storage", async () => {
    await (await runtime()).remember("user_A");
    expect(await (await runtime()).read()).toBe("user_A");
    expect([...f.local.values()]).not.toContain("user_A");
  });
  it("denies after process restart when Keychain deletion failed but the local tombstone succeeded", async () => {
    const owner = await runtime(); await owner.remember("user_A");
    f.failSecureDelete = true;
    await owner.clear();
    expect(f.secure.size).toBe(1);
    expect(await (await runtime()).read()).toBeNull();
  });
  it("denies after restart when local tombstone writing failed but Keychain deletion succeeded", async () => {
    const owner = await runtime(); await owner.remember("user_A");
    f.failLocalWrite = true; await owner.clear();
    expect(await (await runtime()).read()).toBeNull();
  });
  it("reports failure if neither store can durably revoke access", async () => {
    const owner = await runtime(); await owner.remember("user_A");
    f.failSecureDelete = f.failLocalWrite = true;
    await expect(owner.clear()).rejects.toThrow("Could not revoke");
    expect(await owner.read()).toBeNull();
  });
  it("does not open local account data if the revocation store cannot be read", async () => {
    await (await runtime()).remember("user_A");
    f.failLocalRead = true;
    expect(await (await runtime()).read()).toBeNull();
  });
  it("a later authenticated account replaces the old owner and clears its denial marker", async () => {
    const owner = await runtime(); await owner.remember("user_A");
    await owner.clear(); await owner.remember("user_B");
    expect(await (await runtime()).read()).toBe("user_B");
  });
});
