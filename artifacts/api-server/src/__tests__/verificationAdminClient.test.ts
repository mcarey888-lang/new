import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
const {
  adminFetch, forgetAdminKey, rememberAdminKey, storedAdminKey, verifyAdminKey,
} = await import(new URL("../../../summit-landing/src/lib/adminAccess.ts", import.meta.url).href);

const values = new Map<string, string>();
beforeEach(() => {
  values.clear();
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  });
});
afterEach(() => vi.unstubAllGlobals());
describe("admin client server verification", () => {
  it("checks the server, never ships a password or treats storage as authorization", async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response('{"authorized":true}', { status: 200 }));
    vi.stubGlobal("fetch", fetcher);
    await verifyAdminKey("synthetic-🔒");
    expect(storedAdminKey()).toBeNull();
    const [url, init] = fetcher.mock.calls[0];
    expect(url).toBe("/api/admin/access");
    expect(new TextDecoder().decode(Uint8Array.from(atob(init.headers["x-vx-admin-key-b64"]),
      char => char.charCodeAt(0)))).toBe("synthetic-🔒");
    const guard = readFileSync(new URL("../../../summit-landing/src/components/AdminGuard.tsx", import.meta.url), "utf8");
    expect(guard).not.toContain("VITE_ADMIN_KEY");
    expect(guard).not.toContain("CORRECT_KEY");
    expect(guard.indexOf("await verifyAdminKey(input)")).toBeLessThan(guard.indexOf("rememberAdminKey(input)"));
  });
  it.each([401, 503])("denies server status %s and does not remember credentials", async status => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}", { status })));
    await expect(verifyAdminKey("synthetic-key")).rejects.toThrow();
    expect(storedAdminKey()).toBeNull();
  });
  it("does not unlock on an HTML fallback or unverified JSON 200", async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response("<html>not the API</html>"))
      .mockResolvedValueOnce(new Response("{}"));
    vi.stubGlobal("fetch", fetcher);
    await expect(verifyAdminKey("synthetic-key")).rejects.toThrow();
    await expect(verifyAdminKey("synthetic-key")).rejects.toThrow();
    expect(storedAdminKey()).toBeNull();
  });
  it("sends the existing encoded header on admin actions and clears a rejected key", async () => {
    rememberAdminKey("synthetic-key");
    const fetcher = vi.fn().mockResolvedValue(new Response("{}", { status: 401 }));
    vi.stubGlobal("fetch", fetcher);
    await adminFetch("/api/admin/hill-verification/approve/7", { method: "POST" });
    expect(fetcher.mock.calls[0][1].headers.get("x-vx-admin-key-b64")).toBe(btoa("synthetic-key"));
    expect(storedAdminKey()).toBeNull();
    forgetAdminKey();
  });
  it.each(["https://outside.invalid/api/admin/hill-verification/sessions", "//outside.invalid/api/admin/hill-verification/sessions",
    "/api/../elsewhere", "/api/healthz"])("never forwards a key to %s", async url => {
    rememberAdminKey("synthetic-key");
    const fetcher = vi.fn();
    vi.stubGlobal("fetch", fetcher);
    await expect(adminFetch(url)).rejects.toThrow();
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("clears a stored key if server configuration is removed", async () => {
    rememberAdminKey("synthetic-key");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}", { status: 503 })));
    await adminFetch("/api/admin/hill-verification/sessions");
    expect(storedAdminKey()).toBeNull();
  });
});
