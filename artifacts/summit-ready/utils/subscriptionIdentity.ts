export type SubscriptionTicket = Readonly<{ owner: string; generation: number }>;

/** Local authorization fence, separate from the store SDK's asynchronous identity. */
export function createSubscriptionIdentity() {
  let observed: string | null = null;
  let generation = 0;
  let blocked = false;
  const listeners = new Set<() => void>();
  const current = (owner: string | null | undefined) =>
    !!owner && owner === observed && !blocked;
  return {
    observe(owner: string | null) {
      if (owner === observed) return;
      observed = owner;
      blocked = false;
      generation++;
    },
    invalidate() {
      generation++;
      blocked = true;
      listeners.forEach(notify => notify());
    },
    subscribe(notify: () => void) {
      listeners.add(notify);
      return () => { listeners.delete(notify); };
    },
    current,
    capture(owner: string | null | undefined): SubscriptionTicket {
      if (!current(owner)) throw new Error("Subscription identity changed or signed out. Retry after signing in.");
      return { owner: owner!, generation };
    },
    assert(ticket: SubscriptionTicket) {
      if (!current(ticket.owner) || ticket.generation !== generation)
        throw new Error("Subscription account changed; retry verification.");
    },
  };
}
