/**
 * Bound the loading UI, not credential lifetime. Slow/offline startup must not
 * erase a valid persisted session. Clerk remains the session-verification owner.
 */
export function scheduleClerkStartupFallback(onSlow: () => void, onTimeout: () => void): () => void {
  const slow = setTimeout(onSlow, 8_000);
  const timeout = setTimeout(onTimeout, 30_000);
  return () => { clearTimeout(slow); clearTimeout(timeout); };
}
