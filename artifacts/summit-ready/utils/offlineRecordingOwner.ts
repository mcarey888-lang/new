/** A local recording owner is not a session, bearer token or paid entitlement. */
export interface OwnerStore {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  deleteItemAsync(key: string): Promise<void>;
}

export function createOfflineOwnerStore(store: OwnerStore, key: string) {
  let revision = 0;
  let blocked = false;
  let queue = Promise.resolve();
  const listeners = new Set<() => void>();
  const serial = (operation: () => Promise<void>) => {
    const next = queue.then(operation);
    queue = next.catch(() => {});
    return next;
  };
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    async read(): Promise<string | null> {
      const ticket = revision;
      if (blocked) return null;
      try {
        await queue;
        const value = JSON.parse(await store.getItemAsync(key) ?? "null");
        return !blocked && ticket === revision && value?.version === 1 &&
          typeof value.owner === "string" && /^user_[A-Za-z0-9]+$/.test(value.owner)
          ? value.owner : null;
      } catch { return null; }
    },
    remember(owner: string) {
      const ticket = ++revision;
      blocked = false;
      return serial(async () => {
        if (ticket !== revision || blocked) return;
        if (!/^user_[A-Za-z0-9]+$/.test(owner)) throw new Error("Invalid recording owner");
        await store.setItemAsync(key, JSON.stringify({ version: 1, owner }));
      });
    },
    clear() {
      ++revision;
      blocked = true;
      listeners.forEach(listener => listener());
      return serial(() => store.deleteItemAsync(key));
    },
  };
}
