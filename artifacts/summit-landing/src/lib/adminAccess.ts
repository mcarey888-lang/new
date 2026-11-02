const SESSION_KEY = "summit_admin_auth";

function keyHeaders(key: string): Record<string, string> {
  const bytes = new TextEncoder().encode(key);
  const encoded = btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join(""));
  return { "x-vx-admin-key-b64": encoded };
}

export function storedAdminKey(): string | null {
  try { return sessionStorage.getItem(SESSION_KEY); } catch { return null; }
}

export async function verifyAdminKey(key: string): Promise<void> {
  const response = await fetch("/api/admin/access", {
    headers: keyHeaders(key), cache: "no-store",
  });
  if (!response.ok) {
    throw new Error(response.status === 503
      ? "Administrator access is not configured on the server."
      : response.status === 401
        ? "Invalid administrator key."
        : "Administrator access could not be verified. Try again.");
  }
  const result = await response.json().catch(() => null);
  if (result?.authorized !== true) throw new Error("Administrator access could not be verified.");
}

export function rememberAdminKey(key: string): void {
  sessionStorage.setItem(SESSION_KEY, key);
}

export function forgetAdminKey(): void {
  try { sessionStorage.removeItem(SESSION_KEY); } catch { /* deny until verified */ }
}

/** Restricted to this site's administrative requests; never a global fetch patch. */
export async function adminFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const key = storedAdminKey();
  const headers = new Headers(init.headers);
  if (key) {
    for (const [name, value] of Object.entries(keyHeaders(key))) headers.set(name, value);
  }
  const response = await fetch(url, { ...init, headers, cache: "no-store" });
  if (response.status === 401) forgetAdminKey();
  return response;
}
