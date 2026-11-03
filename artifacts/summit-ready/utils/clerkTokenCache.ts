import { Platform } from "react-native";
import * as SecureStore from "expo-secure-store";
import { clerkTokenStoragePrefix } from "./clerkTokenStorage";

const OPTS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK,
};

const STORAGE_PREFIX = clerkTokenStoragePrefix(process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY);
const STORAGE_TIMEOUT_MS = 2000;
const trackedKeys = new Set<string>();

// expo-secure-store is unavailable on web — fall back to in-memory storage so
// Clerk initialises cleanly in web previews without crashing.
const memStore = new Map<string, string>();
const revisions = new Map<string, number>();
const clearedKeys = new Set<string>();
const writes = new Map<string, Promise<void>>();

// The public wait may time out, but the native operation is not cancelled.
// Serialize on the actual native promise so a late old write cannot overtake
// sign-out's deletion or an account switch's newer write.
function enqueueWrite(key: string, operation: () => Promise<void>): Promise<void> {
  const pending = (writes.get(key) ?? Promise.resolve()).then(operation);
  const settled = pending.catch(() => {}).finally(() => {
    if (writes.get(key) === settled) writes.delete(key);
  });
  writes.set(key, settled);
  return pending;
}

function changed(key: string): void {
  revisions.set(key, (revisions.get(key) ?? 0) + 1);
}

function storageKey(key: string): string {
  return `${STORAGE_PREFIX}${key}`;
}

function withStorageTimeout<T>(operation: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const timeout = new Promise<T>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error("SecureStore operation timed out")),
      STORAGE_TIMEOUT_MS,
    );
  });
  return Promise.race([operation, timeout]).finally(() => clearTimeout(timer));
}

export const clerkTokenCache = {
  getToken: async (key: string): Promise<string | null> => {
    trackedKeys.add(key);
    if (Platform.OS === "web" || memStore.has(key)) return memStore.get(key) ?? null;
    if (clearedKeys.has(key)) return null;
    const revision = revisions.get(key) ?? 0;
    try {
      const stored = await withStorageTimeout(
        SecureStore.getItemAsync(storageKey(key), OPTS),
      );
      // A read started before sign-out or a newer save must not revive an old
      // credential when its native operation finally resolves.
      if ((revisions.get(key) ?? 0) !== revision) return memStore.get(key) ?? null;
      // A restored credential needs the same transient-storage protection as
      // a freshly saved one. Populate memory only after the revision check:
      // delayed reads must never resurrect a signed-out or switched account.
      if (stored !== null) memStore.set(key, stored);
      return stored;
    } catch {
      // Storage failure/timeout is not evidence of an invalid Clerk credential.
      // Keep durable storage intact; only explicit clear/sign-out deletes it.
      return memStore.get(key) ?? null;
    }
  },

  saveToken: async (key: string, token: string): Promise<void> => {
    trackedKeys.add(key);
    changed(key);
    const revision = revisions.get(key);
    clearedKeys.delete(key);
    // Also read this same-process fallback on native, not only on web.
    memStore.set(key, token);
    if (Platform.OS === "web") return;
    try {
      await withStorageTimeout(
        enqueueWrite(key, async () => {
          // A save still queued when sign-out/newer save happened is obsolete.
          if (revisions.get(key) !== revision) return;
          await SecureStore.setItemAsync(storageKey(key), token, OPTS);
        }),
      );
    } catch {
      // Same-process token remains usable; durable login cannot be guaranteed
      // across process restarts while the OS credential store is unavailable.
    }
  },

  clearToken: async (key: string): Promise<void> => {
    changed(key);
    clearedKeys.add(key);
    memStore.delete(key);
    trackedKeys.delete(key);
    if (Platform.OS === "web") return;
    try {
      await withStorageTimeout(
        enqueueWrite(key, () => SecureStore.deleteItemAsync(storageKey(key), OPTS)),
      );
    } catch {}
  },

  clearAll: async (): Promise<void> => {
    const keys = [...trackedKeys];
    // Fence in-flight reads and drop in-memory credentials before awaiting IO.
    for (const key of keys) { changed(key); clearedKeys.add(key); }
    memStore.clear();
    trackedKeys.clear();
    if (Platform.OS !== "web") {
      await Promise.allSettled(
        keys.map((k) =>
          withStorageTimeout(
            enqueueWrite(k, () => SecureStore.deleteItemAsync(storageKey(k), OPTS)),
          ).catch(() => {}),
        ),
      );
    }
  },
};
