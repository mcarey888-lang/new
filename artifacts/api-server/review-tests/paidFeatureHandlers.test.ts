import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { request, type Server } from "node:http";
import express from "express";

const effects = vi.hoisted(() => ({
  ai: vi.fn(), reads: vi.fn(), writes: vi.fn(), provider: vi.fn(),
  owner: null as string | null, tier: "free", unavailable: false,
  expiry: 0, revoked: false,
  canonical: vi.fn(),
  log: vi.fn(), readFailure: false, writeFailure: false,
}));
vi.mock("@clerk/express", () => ({
  getAuth: () => ({ userId: effects.owner }),
  requireAuth: () => (_req: unknown, _res: unknown, next: () => void) => next(),
}));
vi.mock("@workspace/integrations-openai-ai-server", () => ({
  openai: { chat: { completions: { create: effects.ai } } },
}));
vi.mock("../src/services/mountain/canonicalMountainLookup", async importOriginal => ({
  ...await importOriginal<typeof import("../src/services/mountain/canonicalMountainLookup")>(),
  lookupVerifiedCanonicalMountain: effects.canonical,
}));
vi.mock("@workspace/db", async () => ({
  ...await import("../../../lib/db/src/schema/index"),
  db: {
    select: () => {
      effects.reads();
      const query: any = { from: () => query, where: () => query, limit: async () => {
        if (effects.readFailure) throw new Error("synthetic-private-storage-detail");
        return [];
      } };
      return query;
    },
    insert: () => {
      effects.writes();
      return { values: () => ({ onConflictDoUpdate: async () => {
        if (effects.writeFailure) throw new Error("synthetic-private-storage-detail");
      } }) };
    },
  },
}));

// Import the REAL routing index, actual membership middleware/service and paid
// handlers. Only unrelated routers and the erasure fence are isolated out.
const indexSource = readFileSync(new URL("../src/routes/index.ts", import.meta.url), "utf8");
const real = new Set(["./coach", "./adjust-plan", "./alpine", "./virtual-expedition", "./hills-unified"]);
for (const match of indexSource.matchAll(/import\s+(.+?)\s+from\s+"(\.\/[^"]+)";/g)) {
  const [, binding, path] = match;
  if (real.has(path)) continue;
  vi.doMock(`../src/routes/${path.slice(2)}`, () => {
    const empty = express.Router();
    const exports: Record<string, unknown> = binding.startsWith("{") ? {} : { default: empty };
    for (const name of (binding.match(/\{([^}]+)\}/)?.[1] ?? "").split(",").map(s => s.trim()).filter(Boolean)) {
      exports[name] = name === "canonicalRouteRecordsEnabled" ? () => false : empty;
    }
    return exports;
  });
}
vi.mock("../src/middlewares/privacyDeletionFence", () => ({
  privacyDeletionFence: (_req: unknown, _res: unknown, next: () => void) => next(),
}));

let server: Server;
let port: number;
beforeEach(async () => {
  vi.resetModules();
  vi.clearAllMocks();
  effects.owner = "synthetic-owner";
  effects.tier = "pro";
  effects.unavailable = false;
  effects.revoked = false;
  effects.readFailure = false; effects.writeFailure = false;
  effects.expiry = Date.now() + 60_000;
  effects.canonical.mockResolvedValue(null);
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("REVENUECAT_PROJECT_ID", "synthetic-project");
  vi.stubEnv("REPLIT_CONNECTORS_HOSTNAME", "connector.invalid");
  vi.stubEnv("REPL_IDENTITY", "synthetic-test-only");
  vi.stubGlobal("fetch", vi.fn(async (input: string) => {
    effects.provider();
    if (effects.unavailable) throw new Error("synthetic provider unavailable");
    const url = String(input);
    if (url.includes("connector.invalid")) return Response.json({
      items: [{ settings: { access_token: "synthetic-test-only" } }],
    });
    if (!url.startsWith("https://api.revenuecat.com/v2/")) {
      throw new Error("Unexpected external access blocked");
    }
    const id = effects.tier === "pro" ? "pro-id" : "expedition-id";
    if (url.includes("/active_entitlements")) return Response.json({ items:
      effects.tier === "free" || effects.revoked ? [] :
        [{ entitlement_id: id, expires_at: effects.expiry }], next_page: null });
    if (url.includes("/subscriptions?")) return Response.json({ items:
      new URL(url).searchParams.get("environment") === "production" ? [{
        environment: "production", gives_access: !effects.revoked,
        entitlements: { items: [{ id }] },
      }] : [], next_page: null });
    return Response.json({ items: [
      { id: "pro-id", lookup_key: "pro" },
      { id: "expedition-id", lookup_key: "expeditions" },
    ], next_page: null });
  }));
  effects.ai.mockResolvedValue({ choices: [{ message: { content: JSON.stringify({
    summary: "Synthetic assessment", tone: "neutral", tips: ["One", "Two", "Three"],
    answer: "Synthetic advice", overallNote: "Synthetic adjustment", adjustedWeeks: [],
    altitudeBand: "high", technicalLevel: "walking", minimumWeeks: 8,
    requirements: Array.from({ length: 4 }, (_, i) => ({
      id: `r${i}`, category: "endurance", label: "Synthetic requirement", detail: "Synthetic detail",
    })), keyRisks: ["Synthetic risk"], acclimatizationNote: "Synthetic note",
  }) } }] });
  const { default: router } = await import("../src/routes/index");
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    (req as any).log = { info: effects.log, warn: effects.log, error: effects.log };
    next();
  });
  app.use("/api", router);
  server = await new Promise(resolve => {
    const listening = app.listen(0, "127.0.0.1", () => resolve(listening));
  });
  port = (server.address() as { port: number }).port;
});
afterEach(async () => {
  if (server) await new Promise<void>(resolve => server.close(() => resolve()));
  vi.unstubAllGlobals(); vi.unstubAllEnvs();
});

function call(path: string, body: unknown = {}) {
  return new Promise<{ status: number; body: any }>((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path: `/api${path}`, method: "POST",
      headers: { "Content-Type": "application/json" } }, res => {
      let bytes = "";
      res.on("data", chunk => { bytes += chunk; });
      res.on("end", () => resolve({ status: res.statusCode!, body: JSON.parse(bytes) }));
    });
    req.on("error", reject); req.end(JSON.stringify(body));
  });
}
function diagnosticBytes() {
  return JSON.stringify(effects.log.mock.calls, (_key, value) =>
    value instanceof Error ? { message: value.message, stack: value.stack } : value);
}
const goal = { mountainName: "Synthetic summit", elevationGain: 1200, distance: 8,
  difficulty: "hard", fitnessLevel: "moderate", summitDate: "2027-06-01", trainingDaysPerWeek: 3 };
const paths = ["/coach-assessment", "/coach-ask", "/adjust-plan", "/alpine-assessment", "/virtual-expedition"];
describe("production paid route wiring, real gate/service/handlers with synthetic edges", () => {
  for (const [role, status] of [
    ["guest", 401], ["free", 403], ["expired", 403], ["refunded", 403], ["unavailable", 503],
  ] as const) {
    it.each(paths)(`${role}: %s denied before paid work, reads or writes`, async path => {
      if (role === "guest") effects.owner = null;
      if (role === "free") effects.tier = "free";
      if (role === "expired") effects.expiry = Date.now() - 1;
      if (role === "refunded") effects.revoked = true;
      if (role === "unavailable") effects.unavailable = true;
      expect((await call(path, { summitGoal: goal, mountainName: "Synthetic summit",
        targetMountain: "Synthetic summit", userLocation: "Synthetic area",
        question: "Synthetic question", remainingWeeks: [] })).status).toBe(status);
      expect(effects.ai).not.toHaveBeenCalled();
      expect(effects.reads).not.toHaveBeenCalled();
      expect(effects.writes).not.toHaveBeenCalled();
      if (role === "guest") expect(effects.provider).not.toHaveBeenCalled();
    });
  }
  it.each(["/coach-assessment", "/coach-ask", "/adjust-plan", "/alpine-assessment"])(
    "Pro reaches and completes real handler %s", async path => {
      const result = await call(path, { summitGoal: goal, mountainName: "Synthetic summit",
        question: "Synthetic question", remainingWeeks: [] });
      expect(result.status).toBe(200);
      expect(effects.ai).toHaveBeenCalledOnce();
    });
  it.each(paths.slice(0, 4))("Expeditions cannot use Pro-only %s", async path => {
    effects.tier = "expeditions";
    expect((await call(path, { summitGoal: goal })).status).toBe(403);
    expect(effects.ai).not.toHaveBeenCalled(); expect(effects.reads).not.toHaveBeenCalled();
  });
  it.each(["pro", "expeditions"])("%s passes expedition gate to actual input validation", async tier => {
    effects.tier = tier;
    expect((await call("/virtual-expedition")).status).toBe(400);
    expect(effects.ai).not.toHaveBeenCalled(); expect(effects.reads).not.toHaveBeenCalled();
  });
  it("unexpected expedition provider failure cannot expose raw private diagnostics", async () => {
    const privateFixture = "synthetic-token=private-fixture; coordinate=51.123456,-1.123456";
    effects.canonical.mockRejectedValue(new Error(privateFixture));
    const result = await call("/virtual-expedition", {
      targetMountain: "Synthetic summit", userLocation: "Synthetic area",
    });
    expect(result.status).toBe(500);
    expect(JSON.stringify(result.body)).not.toContain(privateFixture);
    expect(diagnosticBytes()).not.toContain(privateFixture);
    expect(effects.ai).not.toHaveBeenCalled();
    expect(effects.writes).not.toHaveBeenCalled();
  });
  it.each(["/coach-assessment", "/coach-ask", "/adjust-plan", "/alpine-assessment"])(
    "%s provider exception is observable without exposing private diagnostics", async path => {
      const marker = "synthetic-private-provider-detail";
      effects.ai.mockRejectedValue(new Error(marker));
      const result = await call(path, { summitGoal: goal, mountainName: "Synthetic summit",
        question: "Synthetic question", remainingWeeks: [] });
      expect(result.status).toBe(500);
      expect(JSON.stringify(result.body)).not.toContain(marker);
      expect(effects.log).toHaveBeenCalled();
      expect(diagnosticBytes()).not.toContain(marker);
      expect(effects.writes).not.toHaveBeenCalled();
    });
  it.each(["read", "write"])("alpine cache %s failure preserves a valid assessment and safe warning", async mode => {
    effects.readFailure = mode === "read"; effects.writeFailure = mode === "write";
    const result = await call("/alpine-assessment", { mountainName: "Synthetic summit" });
    expect(result.status).toBe(200);
    expect(effects.ai).toHaveBeenCalledOnce();
    expect(effects.log).toHaveBeenCalled();
    expect(diagnosticBytes()).not.toContain("synthetic-private-storage-detail");
    expect(result.body).not.toHaveProperty("cached");
  });
});
