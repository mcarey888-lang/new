import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { request, type Server } from "node:http";

const effects = vi.hoisted(() => ({ auth: vi.fn(), reads: vi.fn(), writes: vi.fn() }));
vi.mock("@clerk/express", () => ({
  clerkMiddleware: () => (_req: unknown, _res: unknown, next: () => void) => { effects.auth(); next(); },
}));
// Use the REAL production app.ts middleware stack, with isolated downstream
// handler sentinels instead of any real DB, erasure lock, provider or user data.
vi.mock("../routes", async () => {
  const { Router } = await import("express");
  const router = Router();
  router.get("/admin/hill-verification/sessions", (_req, res) => {
    effects.reads(); res.json({ sessions: [] });
  });
  router.post("/admin/hill-verification/approve/7", (_req, res) => {
    effects.writes(); res.json({ ok: true });
  });
  return { default: router };
});
import app from "../app";

let server: Server, port: number;
beforeAll(async () => {
  server = await new Promise<Server>(resolve => {
    const listening = app.listen(0, "127.0.0.1", () => resolve(listening));
  });
  port = (server.address() as { port: number }).port;
});
beforeEach(() => {
  effects.auth.mockClear(); effects.reads.mockClear(); effects.writes.mockClear();
  vi.stubEnv("ADMIN_API_KEY", "synthetic-upstream-key");
  vi.stubEnv("VIRTUAL_ENGINE_ADMIN_KEY", "");
});
afterEach(() => vi.unstubAllEnvs());
afterAll(async () => { await new Promise<void>(resolve => server.close(() => resolve())); });

function call(method: string, path: string, headers: Record<string, string>) {
  return new Promise<number>((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path, method, headers }, res => {
      res.resume(); res.on("end", () => resolve(res.statusCode!));
    });
    req.on("error", reject); req.end();
  });
}

for (const [role, headers, expected] of [
  ["guest", {}, 401],
  ["ordinary member", { Authorization: "Bearer synthetic-member" }, 401],
  ["wrong key", { "x-vx-admin-key": "synthetic-wrong-key" }, 401],
  ["missing configuration", { "x-vx-admin-key": "synthetic-upstream-key" }, 503],
] as const) {
  it(`real app stack rejects ${role} before authentication or downstream reads/writes`, async () => {
    if (role === "missing configuration") vi.stubEnv("ADMIN_API_KEY", "");
    expect(await call("GET", "/api/admin/hill-verification/sessions", headers)).toBe(expected);
    expect(await call("POST", "/api/admin/hill-verification/approve/7", headers)).toBe(expected);
    expect(effects.auth).not.toHaveBeenCalled();
    expect(effects.reads).not.toHaveBeenCalled();
    expect(effects.writes).not.toHaveBeenCalled();
  });
}
it("real app stack preserves existing trusted administrator access", async () => {
  const headers = { "x-vx-admin-key": "synthetic-upstream-key" };
  expect(await call("GET", "/api/admin/hill-verification/sessions", headers)).toBe(200);
  expect(await call("POST", "/api/admin/hill-verification/approve/7", headers)).toBe(200);
  expect(effects.reads).toHaveBeenCalledOnce();
  expect(effects.writes).toHaveBeenCalledOnce();
});
