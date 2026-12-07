import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import express from "express";
import type { Server } from "node:http";
import { legacyPrivacyGate } from "../middlewares/legacyPrivacy";
let server: Server, base: string;
const authenticate = vi.fn((_req, _res, next) => next());
beforeAll(async () => {
  const app = express();
  app.use("/mountain-legacy", legacyPrivacyGate(authenticate, req => req.get("x-synthetic-owner")));
  app.use((_req, res) => res.json({ publicFactsOnly: true }));
  server = app.listen(0, "127.0.0.1");
  await new Promise<void>(r => server.on("listening", r));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}/mountain-legacy`;
});
afterAll(() => new Promise<void>(r => server.close(() => r())));
describe("public summit facts and fail-closed private boundary", () => {
  it("allows only anonymous GET catalogue without calling auth", async () => {
    authenticate.mockClear();
    const response = await fetch(`${base}/catalogue?q=Helvellyn`);
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(authenticate).not.toHaveBeenCalled();
  });
  it.each(["", "/catalogue/private", "/routes", "/preferences", "/leaderboard", "/media", "/verification"])("still denies anonymous %s", async path => {
    expect((await fetch(`${base}${path}`)).status).toBe(401);
  });
  it.each(["POST", "PUT", "DELETE", "PATCH", "HEAD"])("does not grant %s on catalogue", async method => {
    expect((await fetch(`${base}/catalogue`, { method })).status).toBe(401);
  });
  it("preserves authenticated access through the same existing auth layer", async () => {
    expect((await fetch(base, { headers: { "x-synthetic-owner": "fixture-owner" } })).status).toBe(200);
    expect(authenticate).toHaveBeenCalled();
  });
  it("fails closed when owner lookup throws", async () => {
    const app = express();
    app.use(legacyPrivacyGate((_q, _s, n) => n(), () => { throw new Error("unavailable"); }));
    const s = app.listen(0, "127.0.0.1");
    await new Promise<void>(r => s.on("listening", r));
    try { expect((await fetch(`http://127.0.0.1:${(s.address() as { port: number }).port}/history`)).status).toBe(401); }
    finally { await new Promise<void>(r => s.close(() => r())); }
  });
});
