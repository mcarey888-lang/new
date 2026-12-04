import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import { request, type Server } from "node:http";
import { readFileSync } from "node:fs";

// Entire database boundary is synthetic. No database module or provider SDK loads.
const fixture = vi.hoisted(() => ({
  session: { id: 7, hillId: 4, adminApproved: false, usedForVerification: false },
  select: vi.fn(), update: vi.fn(), insert: vi.fn(), upstream: vi.fn(),
}));
vi.mock("@workspace/db", () => ({ db: fixture }));
vi.mock("@workspace/db/schema", () => ({
  trackedHillSessions: {}, canonicalHills: {}, hillVerificationStats: {},
  mountainVerificationTests: {},
}));
vi.mock("drizzle-orm", () => ({
  eq: vi.fn(), desc: vi.fn(), and: vi.fn(), gte: vi.fn(), sql: vi.fn(),
}));
import hills from "../routes/hill-verification-admin";
import mountains from "../routes/mountain-verification";
import { requireAdminKey } from "../middlewares/requireAdminKey";
import { verificationAdminAuthorization } from "../middlewares/verificationAdminAuthorization";

let server: Server;
let port: number;
const key = "isolated-synthetic-admin-fixture";
const endpoints: [string, string][] = [
  ["GET", "/api/admin/hill-verification/sessions"],
  ["GET", "/api/admin/hill-verification/stats"],
  ["GET", "/api/admin/hill-verification/hills"],
  ["POST", "/api/admin/hill-verification/approve/7"],
  ["POST", "/api/admin/hill-verification/reject/7"],
  ["GET", "/api/mountain-verification-results"],
  ["POST", "/api/mountain-verification-test"],
  ["POST", "/api/mountain-verification-test/batch"],
  ["POST", "/api/admin/controlled-measurement/trial"],
];

function call(method: string, path: string, headers: Record<string, string> = {}) {
  return new Promise<{ status: number; body: any }>((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path, method, headers }, res => {
      let text = "";
      res.on("data", chunk => { text += chunk; });
      res.on("end", () => resolve({ status: res.statusCode!, body: JSON.parse(text) }));
    });
    req.on("error", reject); req.end();
  });
}

beforeAll(async () => {
  const app = express();
  app.use("/api", verificationAdminAuthorization);
  app.use((req, _res, next) => {
    fixture.upstream();
    // An ordinary, already-authenticated user is NOT an administrator.
    Object.assign(req, { auth: req.headers.authorization ? { userId: "synthetic-member" } : {},
      log: { error: vi.fn(), info: vi.fn() } });
    next();
  });
  app.get("/api/admin/access", requireAdminKey, (_req, res) => res.json({ authorized: true }));
  app.use("/api/admin/hill-verification", hills);
  app.use("/api", mountains);
  server = await new Promise<Server>(resolve => {
    const listening = app.listen(0, "127.0.0.1", () => resolve(listening));
  });
  port = (server.address() as { port: number }).port;
});
beforeEach(() => {
  vi.stubEnv("ADMIN_API_KEY", key); vi.stubEnv("VIRTUAL_ENGINE_ADMIN_KEY", "");
  fixture.session.adminApproved = false; fixture.session.usedForVerification = false;
  const chain = (write = false): any => {
    const value: any = {};
    for (const method of ["from", "where", "orderBy", "limit", "offset"]) value[method] = () => value;
    value.set = (patch: object) => { if (write) Object.assign(fixture.session, patch); return value; };
    value.returning = async () => [{ ...fixture.session }];
    value.then = (resolve: (rows: unknown[]) => unknown) => Promise.resolve([{ ...fixture.session }]).then(resolve);
    return value;
  };
  fixture.select.mockReset().mockImplementation(() => chain());
  fixture.update.mockReset().mockImplementation(() => chain(true));
  fixture.insert.mockReset();
  fixture.upstream.mockReset();
  // Any accidental external/paid request is a failure, not a live integration test.
  vi.stubGlobal("fetch", vi.fn(() => { throw new Error("External network forbidden"); }));
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
afterAll(async () => { await new Promise<void>(resolve => server.close(() => resolve())); });

describe("direct HTTP administrator boundary", () => {
  for (const [role, headers] of [
    ["guest", {}],
    ["ordinary signed-in user", { Authorization: "Bearer synthetic-member-session" }],
    ["wrong administrator key", { "x-vx-admin-key": "invalid-synthetic-key" }],
  ] as const) {
    for (const [method, path] of endpoints) {
      it(`denies ${role}: ${method} ${path} without reads, writes or providers`, async () => {
        expect((await call(method, path, headers)).status).toBe(401);
        expect(fixture.select).not.toHaveBeenCalled();
        expect(fixture.update).not.toHaveBeenCalled();
        expect(fixture.insert).not.toHaveBeenCalled();
        expect(fixture.upstream).not.toHaveBeenCalled();
        expect(fetch).not.toHaveBeenCalled();
        expect(fixture.session.adminApproved).toBe(false);
      });
    }
  }
  for (const missing of ["", "   "]) {
    it(`fails closed with ${missing ? "blank" : "missing"} configuration for every operation`, async () => {
      vi.stubEnv("ADMIN_API_KEY", missing);
      for (const [method, path] of endpoints)
        expect((await call(method, path, { "x-vx-admin-key": key })).status).toBe(503);
      expect(fixture.select).not.toHaveBeenCalled();
      expect(fixture.update).not.toHaveBeenCalled();
      expect(fixture.upstream).not.toHaveBeenCalled();
      expect(fetch).not.toHaveBeenCalled();
    });
  }
  it("preserves administrator reads and approve/reject using the existing key", async () => {
    const headers = { "x-vx-admin-key": key };
    for (const [method, path] of endpoints.filter(([method]) => method === "GET"))
      expect((await call(method, path, headers)).status).toBe(200);
    expect(fixture.select).toHaveBeenCalled();
    expect((await call("POST", endpoints[3][1], headers)).status).toBe(200);
    expect(fixture.session.adminApproved).toBe(true);
    expect(fixture.session.usedForVerification).toBe(true);
    expect((await call("POST", endpoints[4][1], headers)).status).toBe(200);
    expect(fixture.session.adminApproved).toBe(false);
    expect(fixture.session.usedForVerification).toBe(false);
    expect(fixture.update).toHaveBeenCalledTimes(2);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("supports established encoded keys and legacy server configuration", async () => {
    vi.stubEnv("ADMIN_API_KEY", undefined);
    vi.stubEnv("VIRTUAL_ENGINE_ADMIN_KEY", key);
    expect((await call("GET", "/api/admin/access", {
      "x-vx-admin-key-b64": Buffer.from(key).toString("base64"),
    })).status).toBe(200);
    expect(fixture.select).not.toHaveBeenCalled();
  });
  it("rejects malformed encoded keys without handler execution", async () => {
    expect((await call("GET", endpoints[0][1], { "x-vx-admin-key-b64": "!!!!" })).status).toBe(401);
    expect(fixture.select).not.toHaveBeenCalled();
  });
  it("guards case variants and nested paths before upstream authentication/DB middleware", async () => {
    for (const path of ["/api/ADMIN/HILL-VERIFICATION/sessions",
      "/api/admin/hill-verification/approve/7", "/api/MOUNTAIN-VERIFICATION-TEST/batch"]) {
      expect((await call("POST", path, { Authorization: "Bearer synthetic-member-session" })).status).toBe(401);
    }
    expect(fixture.upstream).not.toHaveBeenCalled();
    expect(fixture.select).not.toHaveBeenCalled();
    expect(fixture.update).not.toHaveBeenCalled();
  });
  for (const [method, original] of endpoints) {
    it(`guards every path variant before side effects: ${method} ${original}`, async () => {
      const variants = [
        original.toUpperCase(), `${original}/`, original.replace("/api/", "/api//"),
        original.replace("/api/a", "/api/%61").replace("/api/m", "/api/%6d"),
      ];
      for (const path of variants)
        expect((await call(method, path, { Authorization: "Bearer synthetic-member-session" })).status).toBe(401);
      expect(fixture.select).not.toHaveBeenCalled();
      expect(fixture.update).not.toHaveBeenCalled();
      expect(fixture.upstream).not.toHaveBeenCalled();
      expect(fetch).not.toHaveBeenCalled();
    });
  }
  it("rejects an old key for all operations immediately after server credential replacement", async () => {
    vi.stubEnv("ADMIN_API_KEY", "synthetic-replacement-key");
    for (const [method, path] of endpoints)
      expect((await call(method, path, { "x-vx-admin-key": key })).status).toBe(401);
    expect(fixture.select).not.toHaveBeenCalled();
    expect(fixture.update).not.toHaveBeenCalled();
    expect(fixture.upstream).not.toHaveBeenCalled();
  });
  it("production mounting keeps router-local guards and has no frontend-only exemption", () => {
    const index = readFileSync(new URL("../routes/index.ts", import.meta.url), "utf8");
    expect(index).toContain('router.use("/admin/hill-verification", hillVerificationAdminRouter)');
    expect(index).toContain('router.use(mountainVerificationRouter)');
    expect(index).toContain('router.get("/admin/access", requireAdminKey');
    expect(index).not.toContain("frontend key-prompt");
    expect(index.indexOf("router.use(verificationAdminAuthorization)"))
      .toBeLessThan(index.indexOf("router.use(privacyDeletionFence)"));
    const app = readFileSync(new URL("../app.ts", import.meta.url), "utf8");
    expect(app.indexOf('app.use("/api", verificationAdminAuthorization)'))
      .toBeLessThan(app.indexOf("app.use(clerkMiddleware())"));
  });
});
