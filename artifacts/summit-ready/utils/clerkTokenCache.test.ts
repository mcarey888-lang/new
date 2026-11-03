import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clerkTokenStoragePrefix } from "./clerkTokenStorage";

const storage = vi.hoisted(() => ({
  values: new Map<string, string>(),
  platform: { OS: "android" },
  getItemAsync: vi.fn(),
  setItemAsync: vi.fn(),
  deleteItemAsync: vi.fn(),
}));

vi.mock("react-native", () => ({ Platform: storage.platform }));
vi.mock("expo-secure-store", () => ({
  AFTER_FIRST_UNLOCK: "after-first-unlock",
  getItemAsync: storage.getItemAsync,
  setItemAsync: storage.setItemAsync,
  deleteItemAsync: storage.deleteItemAsync,
}));

const LIVE = "pk_live_testFixture";
const DEVELOPMENT = "pk_test_testFixture";
const CLIENT_KEY = "__clerk_client_jwt";

async function cacheFor(key: string) {
  vi.stubEnv("EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY", key);
  vi.resetModules();
  return (await import("./clerkTokenCache")).clerkTokenCache;
}

function deferred<T = void>() {
  let resolve!: (value: T) => void, reject!: (error: Error) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

beforeEach(() => {
  storage.values.clear();
  storage.platform.OS = "android";
  storage.getItemAsync.mockReset().mockImplementation(async key =>
    storage.values.get(key) ?? null);
  storage.setItemAsync.mockReset().mockImplementation(async (key, value) => {
    storage.values.set(key, value);
  });
  storage.deleteItemAsync.mockReset().mockImplementation(async key => {
    storage.values.delete(key);
  });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("instance-scoped Clerk token storage", () => {
  it.each(["ios", "android"])("retains a successfully restored %s credential if secure storage later fails", async platform => {
    storage.platform.OS = platform;
    storage.values.set(`${clerkTokenStoragePrefix(LIVE)}${CLIENT_KEY}`, "synthetic-restored-token");
    const cache = await cacheFor(LIVE);
    expect(await cache.getToken(CLIENT_KEY)).toBe("synthetic-restored-token");
    storage.getItemAsync.mockRejectedValue(new Error("synthetic temporary secure-storage failure"));
    expect(await cache.getToken(CLIENT_KEY)).toBe("synthetic-restored-token");
    await cache.clearAll();
    expect(await cache.getToken(CLIENT_KEY)).toBeNull();
  });

  it("uses supported storage characters and distinct, stable namespaces", () => {
    expect(clerkTokenStoragePrefix(LIVE)).toMatch(/^[a-zA-Z0-9._-]+$/);
    expect(clerkTokenStoragePrefix(LIVE)).toBe(clerkTokenStoragePrefix(LIVE));
    expect(clerkTokenStoragePrefix(LIVE)).not.toBe(clerkTokenStoragePrefix(DEVELOPMENT));
    expect(clerkTokenStoragePrefix("pk_live_a/b")).not.toBe(clerkTokenStoragePrefix("pk_live_a_b"));
  });

  it("never reads the legacy unscoped client credential after upgrading", async () => {
    storage.values.set(`summitready_clerk_v2_${CLIENT_KEY}`, "old-client-fixture");
    const cache = await cacheFor(LIVE);
    expect(await cache.getToken(CLIENT_KEY)).toBeNull();
    expect(storage.getItemAsync).not.toHaveBeenCalledWith(
      `summitready_clerk_v2_${CLIENT_KEY}`, expect.anything(),
    );
  });

  it("does not reuse a development client JWT in a live instance", async () => {
    const dev = await cacheFor(DEVELOPMENT);
    await dev.saveToken(CLIENT_KEY, "development-client-fixture");
    const live = await cacheFor(LIVE);
    expect(await live.getToken(CLIENT_KEY)).toBeNull();
    await live.saveToken(CLIENT_KEY, "live-client-fixture");
    const devReloaded = await cacheFor(DEVELOPMENT);
    expect(await devReloaded.getToken(CLIENT_KEY)).toBe("development-client-fixture");
  });

  it("preserves authentication across reloads of the same instance", async () => {
    const first = await cacheFor(LIVE);
    await first.saveToken(CLIENT_KEY, "live-client-fixture");
    const reloaded = await cacheFor(LIVE);
    expect(await reloaded.getToken(CLIENT_KEY)).toBe("live-client-fixture");
  });

  it("clears only tracked credentials in the current instance", async () => {
    const dev = await cacheFor(DEVELOPMENT);
    await dev.saveToken(CLIENT_KEY, "development-client-fixture");
    storage.values.set("recorded-hike-fixture", "private-hike-fixture");
    const live = await cacheFor(LIVE);
    await live.saveToken(CLIENT_KEY, "live-client-fixture");
    await live.clearAll();
    expect(storage.values.get(`${clerkTokenStoragePrefix(DEVELOPMENT)}${CLIENT_KEY}`))
      .toBe("development-client-fixture");
    expect(storage.values.get("recorded-hike-fixture")).toBe("private-hike-fixture");
    expect(await live.getToken(CLIENT_KEY)).toBeNull();
  });

  it("still bounds a stalled native token read", async () => {
    vi.useFakeTimers();
    storage.getItemAsync.mockImplementation(() => new Promise(() => {}));
    const cache = await cacheFor(LIVE);
    const token = cache.getToken(CLIENT_KEY);
    await vi.advanceTimersByTimeAsync(2000);
    expect(await token).toBeNull();
    expect(storage.deleteItemAsync).not.toHaveBeenCalled();
  });

  it.each(["ios", "android"])("reads the memory fallback after a failed %s native write", async platform => {
    storage.platform.OS = platform;
    storage.setItemAsync.mockRejectedValue(new Error("synthetic keychain failure"));
    const cache = await cacheFor(LIVE);
    await cache.saveToken(CLIENT_KEY, "synthetic-fallback");
    expect(await cache.getToken(CLIENT_KEY)).toBe("synthetic-fallback");
    expect(storage.getItemAsync).not.toHaveBeenCalled();
    await cache.clearToken(CLIENT_KEY);
    expect(await cache.getToken(CLIENT_KEY)).toBeNull();
  });

  it("does not delete an existing credential on a temporary native read failure", async () => {
    const storedKey = `${clerkTokenStoragePrefix(LIVE)}${CLIENT_KEY}`;
    storage.values.set(storedKey, "synthetic-durable-token");
    storage.getItemAsync.mockRejectedValueOnce(new Error("synthetic device locked"));
    const cache = await cacheFor(LIVE);
    expect(await cache.getToken(CLIENT_KEY)).toBeNull();
    expect(storage.values.get(storedKey)).toBe("synthetic-durable-token");
    expect(storage.deleteItemAsync).not.toHaveBeenCalled();
    expect(await cache.getToken(CLIENT_KEY)).toBe("synthetic-durable-token");
  });

  it("keeps a stalled write bounded and reads the same-process fallback", async () => {
    vi.useFakeTimers();
    storage.setItemAsync.mockImplementation(() => new Promise(() => {}));
    const cache = await cacheFor(LIVE);
    const save = cache.saveToken(CLIENT_KEY, "synthetic-fallback");
    await vi.advanceTimersByTimeAsync(2000);
    await save;
    expect(await cache.getToken(CLIENT_KEY)).toBe("synthetic-fallback");
  });

  it("does not revive an in-flight read after explicit sign-out", async () => {
    let resolveRead!: (value: string) => void;
    storage.getItemAsync.mockImplementation(() => new Promise(resolve => { resolveRead = resolve; }));
    const cache = await cacheFor(LIVE);
    const read = cache.getToken(CLIENT_KEY);
    await cache.clearAll();
    resolveRead("synthetic-old-token");
    expect(await read).toBeNull();
  });

  it("clears fallback credentials on explicit sign-out", async () => {
    storage.setItemAsync.mockRejectedValue(new Error("synthetic storage failure"));
    const cache = await cacheFor(LIVE);
    await cache.saveToken(CLIENT_KEY, "synthetic-fallback");
    await cache.clearAll();
    expect(await cache.getToken(CLIENT_KEY)).toBeNull();
  });

  it.each(["ios", "android"])("serializes a timed-out %s write before logout deletion and stays signed out after reload", async platform => {
    vi.useFakeTimers();
    storage.platform.OS = platform;
    const gate = deferred();
    storage.setItemAsync.mockImplementationOnce(async (key, value) => {
      await gate.promise; storage.values.set(key, value);
    });
    const cache = await cacheFor(LIVE);
    const save = cache.saveToken(CLIENT_KEY, "old-user");
    await vi.advanceTimersByTimeAsync(0);
    const logout = cache.clearAll();
    await vi.advanceTimersByTimeAsync(2000);
    await Promise.all([save, logout]);
    expect(storage.deleteItemAsync).not.toHaveBeenCalled();
    expect(await cache.getToken(CLIENT_KEY)).toBeNull();
    gate.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(storage.deleteItemAsync).toHaveBeenCalledOnce();
    expect(storage.values.size).toBe(0);
    const reloaded = await cacheFor(LIVE);
    expect(await reloaded.getToken(CLIENT_KEY)).toBeNull();
  });

  it("serializes account switching after a timed-out old write, preserving only the new user's credential", async () => {
    vi.useFakeTimers();
    const gate = deferred();
    storage.setItemAsync.mockImplementationOnce(async (key, value) => {
      await gate.promise; storage.values.set(key, value);
    });
    const cache = await cacheFor(LIVE);
    const oldSave = cache.saveToken(CLIENT_KEY, "old-user");
    await vi.advanceTimersByTimeAsync(0);
    const logout = cache.clearToken(CLIENT_KEY);
    const newSave = cache.saveToken(CLIENT_KEY, "new-user");
    expect(await cache.getToken(CLIENT_KEY)).toBe("new-user");
    await vi.advanceTimersByTimeAsync(2000);
    await Promise.all([oldSave, logout, newSave]);
    gate.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(storage.values.get(`${clerkTokenStoragePrefix(LIVE)}${CLIENT_KEY}`)).toBe("new-user");
    expect(await (await cacheFor(LIVE)).getToken(CLIENT_KEY)).toBe("new-user");
  });

  it("does not let a delayed old logout delete the new account's persisted credential", async () => {
    vi.useFakeTimers();
    const cache = await cacheFor(LIVE);
    await cache.saveToken(CLIENT_KEY, "old-user");
    const gate = deferred();
    storage.deleteItemAsync.mockImplementationOnce(async key => {
      await gate.promise; storage.values.delete(key);
    });
    const logout = cache.clearAll();
    await vi.advanceTimersByTimeAsync(0);
    const login = cache.saveToken(CLIENT_KEY, "new-user");
    await vi.advanceTimersByTimeAsync(2000);
    await Promise.all([logout, login]);
    expect(storage.setItemAsync).toHaveBeenCalledTimes(1);
    gate.resolve();
    await vi.advanceTimersByTimeAsync(0);
    expect(await (await cacheFor(LIVE)).getToken(CLIENT_KEY)).toBe("new-user");
  });

  it("skips obsolete queued saves and keeps the latest durable credential", async () => {
    vi.useFakeTimers();
    const gate = deferred();
    storage.setItemAsync.mockImplementationOnce(async (key, value) => {
      await gate.promise; storage.values.set(key, value);
    });
    const cache = await cacheFor(LIVE);
    const first = cache.saveToken(CLIENT_KEY, "first-user");
    await vi.advanceTimersByTimeAsync(0);
    const obsolete = cache.saveToken(CLIENT_KEY, "obsolete-user");
    const latest = cache.saveToken(CLIENT_KEY, "latest-user");
    gate.resolve();
    await vi.advanceTimersByTimeAsync(0);
    await Promise.all([first, obsolete, latest]);
    expect(storage.setItemAsync.mock.calls.map(call => call[1])).toEqual(["first-user", "latest-user"]);
    expect(await (await cacheFor(LIVE)).getToken(CLIENT_KEY)).toBe("latest-user");
  });

  it("ignores a delayed old read after account switching", async () => {
    const gate = deferred<string>();
    storage.getItemAsync.mockImplementationOnce(() => gate.promise);
    const cache = await cacheFor(LIVE);
    const read = cache.getToken(CLIENT_KEY);
    await cache.clearAll();
    await cache.saveToken(CLIENT_KEY, "new-user");
    gate.resolve("old-user");
    expect(await read).toBe("new-user");
  });

  it("continues queued logout/new-login operations when the late old write rejects", async () => {
    vi.useFakeTimers();
    const gate = deferred();
    storage.setItemAsync.mockImplementationOnce(() => gate.promise);
    const cache = await cacheFor(LIVE);
    const old = cache.saveToken(CLIENT_KEY, "old-user");
    await vi.advanceTimersByTimeAsync(0);
    const logout = cache.clearAll();
    const login = cache.saveToken(CLIENT_KEY, "new-user");
    await vi.advanceTimersByTimeAsync(2000);
    await Promise.all([old, logout, login]);
    gate.reject(new Error("synthetic late storage failure"));
    await vi.advanceTimersByTimeAsync(0);
    expect(await (await cacheFor(LIVE)).getToken(CLIENT_KEY)).toBe("new-user");
  });

  it("keeps web credentials in memory without calling native storage", async () => {
    storage.platform.OS = "web";
    const cache = await cacheFor(LIVE);
    await cache.saveToken(CLIENT_KEY, "web-client-fixture");
    expect(await cache.getToken(CLIENT_KEY)).toBe("web-client-fixture");
    await cache.clearAll();
    expect(await cache.getToken(CLIENT_KEY)).toBeNull();
    expect(storage.getItemAsync).not.toHaveBeenCalled();
    expect(storage.setItemAsync).not.toHaveBeenCalled();
    expect(storage.deleteItemAsync).not.toHaveBeenCalled();
  });
});
