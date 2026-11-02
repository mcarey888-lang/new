/**
 * OPT-IN LOCAL ONLY. Real compiled landing UI and real verification routers.
 * All storage/provider boundaries are synthetic; no production modules load.
 * Run with RUN_REVIEW_ADMIN_BROWSER=1 and shut down via /__review/stop.
 */
import { expect, it, vi } from "vitest";
import express from "express";
import path from "node:path";
import type { Server } from "node:http";
import { fileURLToPath } from "node:url";

const fixture = vi.hoisted(() => ({
  reads: 0, writes: 0, providers: 0, upstream: 0,
  approved: null as boolean | null,
  decisions: new Map<number, boolean | null>([[7, null], [8, null]]),
  select: vi.fn(), update: vi.fn(), insert: vi.fn(),
}));
vi.mock("@workspace/db", () => ({ db: fixture }));
vi.mock("@workspace/db/schema", () => ({
  trackedHillSessions: {}, canonicalHills: {}, mountainVerificationTests: {},
}));
vi.mock("drizzle-orm", () => ({
  eq: vi.fn((_column, value) => ({ value })), desc: vi.fn(), and: vi.fn(), gte: vi.fn(), sql: vi.fn(),
}));
import hills from "../routes/hill-verification-admin";
import mountains from "../routes/mountain-verification";
import { verificationAdminAuthorization } from "../middlewares/verificationAdminAuthorization";
import { requireAdminKey } from "../middlewares/requireAdminKey";

it.skipIf(process.env.RUN_REVIEW_ADMIN_BROWSER !== "1")("serves isolated synthetic browser review", async () => {
  vi.stubEnv("ADMIN_API_KEY", "review-synthetic-admin-alpha");
  vi.stubEnv("VIRTUAL_ENGINE_ADMIN_KEY", "");
  // No external request is ever forwarded.
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    fixture.providers++;
    if (String(url).startsWith("https://nominatim.openstreetmap.org/"))
      return Response.json([{ display_name: "Synthetic Review Peak", lat: "54", lon: "-3",
        type: "peak", class: "natural", extratags: { ele: "1000" } }]);
    if (String(url).startsWith("https://overpass-api.de/"))
      return Response.json({ elements: [] });
    throw new Error("External network is forbidden in this harness");
  }));
  const row = (id = 7) => ({
    id, userId: "synthetic-review-member", plannedHillName: id === 7 ? "Synthetic Review Hill" : "Synthetic Reject Hill",
    plannedRouteName: "Synthetic path", completionType: "tracked_gps", targetReps: 1,
    estimatedGainPerRepM: 500, estimatedTotalGainM: 500, recordedDistanceKm: 5,
    recordedElevationGainM: 500, recordedDurationSeconds: 3600, dataQualityScore: 90,
    matchConfidence: 90, usedForVerification: fixture.decisions.get(id) === true,
    adminApproved: fixture.decisions.get(id) ?? null,
    hillId: 4, routeId: 3, createdAt: "2026-11-02T09:00:00Z", completedAt: "2026-11-02T10:00:00Z",
    total: 2, gps: 2, manual: 0,
    pending: [...fixture.decisions.values()].filter(value => value === null).length,
    approved: [...fixture.decisions.values()].filter(value => value === true).length,
    highConfidence: 1, mediumConfidence: 0, lowConfidence: 0,
  });
  const chain = (): any => {
    const query: any = {};
    let id = 7, patch: { adminApproved: boolean } | undefined;
    for (const method of ["from", "orderBy", "limit", "offset"]) query[method] = () => query;
    query.where = (condition: any) => {
      if (typeof condition?.value === "number") id = condition.value;
      return query;
    };
    query.set = (value: { adminApproved: boolean }) => { patch = value; return query; };
    query.values = () => query;
    query.returning = async () => {
      if (patch) {
        fixture.decisions.set(id, patch.adminApproved);
        fixture.approved = fixture.decisions.get(7) ?? null;
      }
      return [row(id)];
    };
    query.then = (resolve: (rows: unknown[]) => unknown) => Promise.resolve([row(7), row(8)]).then(resolve);
    return query;
  };
  fixture.select.mockImplementation(() => { fixture.reads++; return chain(); });
  fixture.update.mockImplementation(() => { fixture.writes++; return chain(); });
  fixture.insert.mockImplementation(() => { fixture.writes++; return chain(); });

  const app = express();
  let stop!: () => void;
  let server: Server;
  app.use("/__review", express.json());
  app.post("/__review/control", (req, res) => {
    if (req.body.mode === "missing") process.env.ADMIN_API_KEY = "";
    else if (req.body.mode === "rotated") process.env.ADMIN_API_KEY = "review-synthetic-admin-beta";
    else if (req.body.mode === "normal") process.env.ADMIN_API_KEY = "review-synthetic-admin-alpha";
    else return void res.status(400).json({ error: "Unknown synthetic mode" });
    if (req.body.resetDecisions === true) {
      fixture.decisions.set(7, null); fixture.decisions.set(8, null); fixture.approved = null;
    }
    fixture.reads = fixture.writes = fixture.providers = fixture.upstream = 0;
    res.json({ mode: req.body.mode, synthetic: true });
  });
  app.get("/__review/state", (_req, res) => res.json({
    reads: fixture.reads, writes: fixture.writes, providers: fixture.providers, upstream: fixture.upstream,
    approved: fixture.approved, decisions: Object.fromEntries(fixture.decisions), synthetic: true,
  }));
  app.post("/__review/stop", (_req, res) => {
    res.json({ stopped: true });
    setTimeout(() => { server.closeAllConnections(); server.close(stop); }, 100);
  });
  app.use("/api", verificationAdminAuthorization);
  app.use("/api", express.json(), (req, _res, next) => {
    fixture.upstream++;
    Object.assign(req, { auth: req.headers.authorization ? { userId: "synthetic-member" } : {},
      log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } });
    next();
  });
  app.get("/api/admin/access", requireAdminKey, (_req, res) => res.json({ authorized: true }));
  app.use("/api/admin/hill-verification", hills);
  app.use("/api", mountains);
  app.use("/api", (_req, res) => res.status(404).json({ error: "No synthetic API route" }));
  const publicRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../summit-landing/dist/public");
  // This review worktree is intentionally under .local; Express otherwise
  // treats its ancestor as a hidden path even for an explicit index filename.
  app.use(express.static(publicRoot, { dotfiles: "allow" }));
  app.get("/{*path}", (_req, res) => res.sendFile(path.join(publicRoot, "index.html"), { dotfiles: "allow" }));
  server = await new Promise<Server>(resolve => {
    const listening = app.listen(5197, "127.0.0.1", () => resolve(listening));
  });
  console.log("SYNTHETIC_REVIEW_READY http://127.0.0.1:5197/admin/hill-verification");
  await new Promise<void>(resolve => { stop = resolve; });
  expect(fixture.reads).toBeGreaterThanOrEqual(0);
}, 600_000);
