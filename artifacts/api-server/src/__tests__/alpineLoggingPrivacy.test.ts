import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import { request, type Server } from "node:http";

const fixture = vi.hoisted(() => ({
  ai: vi.fn(), read: vi.fn(), write: vi.fn(), log: vi.fn(),
}));
vi.mock("@workspace/integrations-openai-ai-server", () => ({
  openai: { chat: { completions: { create: fixture.ai } } },
}));
vi.mock("@workspace/db", async () => ({
  ...await import("../../../../lib/db/src/schema/index"),
  db: {
    select: () => {
      const query = { from: () => query, where: () => query, limit: fixture.read };
      return query;
    },
    insert: () => ({ values: () => ({ onConflictDoUpdate: fixture.write }) }),
  },
}));
import router from "../routes/alpine";

const assessment = {
  altitudeBand: "high", technicalLevel: "walking", minimumWeeks: 10,
  requirements: Array.from({ length: 4 }, (_, i) => ({
    id: `synthetic-${i}`, category: "endurance", label: "Synthetic requirement", detail: "Synthetic detail",
  })),
  keyRisks: ["Synthetic risk"], acclimatizationNote: "Synthetic note",
};
const marker = "synthetic-private-ai-or-provider-detail";
const response = (content: string) => ({ choices: [{ message: { content } }] });
let server: Server, port: number;
beforeAll(async () => {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    (req as any).log = { info: fixture.log, warn: fixture.log, error: fixture.log };
    next();
  });
  app.use(router);
  server = await new Promise<Server>(resolve => {
    const listening = app.listen(0, "127.0.0.1", () => resolve(listening));
  });
  port = (server.address() as { port: number }).port;
});
beforeEach(() => {
  vi.clearAllMocks();
  fixture.read.mockReset().mockResolvedValue([]);
  fixture.write.mockReset().mockResolvedValue(undefined);
  fixture.ai.mockReset().mockResolvedValue(response(JSON.stringify(assessment)));
  vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("External network forbidden"); }));
});
afterEach(() => vi.unstubAllGlobals());
afterAll(async () => { await new Promise<void>(resolve => server.close(() => resolve())); });

function call(body: unknown = { mountainName: "Synthetic summit", highestAltitude: 4800 }) {
  return new Promise<{ status: number; body: any }>((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, method: "POST", path: "/alpine-assessment",
      headers: { "Content-Type": "application/json" } }, res => {
      let bytes = "";
      res.on("data", chunk => { bytes += chunk; });
      res.on("end", () => resolve({ status: res.statusCode!, body: JSON.parse(bytes) }));
    });
    req.on("error", reject);
    req.end(JSON.stringify(body));
  });
}
function assertPrivateDiagnosticsAbsent() {
  const bytes = JSON.stringify(fixture.log.mock.calls, (_key, value) =>
    value instanceof Error ? { message: value.message, stack: value.stack } : value);
  expect(bytes).not.toContain(marker);
  expect(fetch).not.toHaveBeenCalled();
}
describe("actual Alpine handler with synthetic AI/database boundaries", () => {
  it("keeps successful assessment, AI request and cache write unchanged", async () => {
    expect(await call()).toEqual({ status: 200, body: assessment });
    expect(fixture.write).toHaveBeenCalledOnce();
    expect(fixture.ai).toHaveBeenCalledWith({
      model: "gpt-4o", max_completion_tokens: 1100,
      messages: [
        { role: "system", content: expect.any(String) },
        { role: "user", content: 'Mountain: "Synthetic summit" — Summit altitude: 4800m, Difficulty classification: Alpine' },
      ],
    });
  });
  it("preserves cached assessment without calling AI", async () => {
    fixture.read.mockResolvedValue([{ data: JSON.stringify(assessment), cachedAt: new Date() }]);
    expect(await call()).toEqual({ status: 200, body: assessment });
    expect(fixture.ai).not.toHaveBeenCalled();
    expect(fixture.write).not.toHaveBeenCalled();
  });
  it("preserves validation and avoids AI/database work for invalid input", async () => {
    expect((await call({ mountainName: "x" })).status).toBe(400);
    expect(fixture.read).not.toHaveBeenCalled();
    expect(fixture.ai).not.toHaveBeenCalled();
    expect(fixture.write).not.toHaveBeenCalled();
  });
  it("keeps the existing minimum-training safety floor", async () => {
    fixture.ai.mockResolvedValue(response(JSON.stringify({ ...assessment, minimumWeeks: 1 })));
    expect((await call()).body.minimumWeeks).toBe(8);
  });
  it("falls back to AI after cache failure without logging the thrown payload", async () => {
    fixture.read.mockRejectedValue(new Error(marker));
    expect(await call()).toEqual({ status: 200, body: assessment });
    expect(fixture.log).toHaveBeenCalledWith(
      { code: "ALPINE_CACHE_READ_FAILED" }, "Alpine cache read failed, falling back to AI");
    assertPrivateDiagnosticsAbsent();
  });
  it("retains success after cache write failure without logging thrown details", async () => {
    fixture.write.mockRejectedValue(new Error(marker));
    expect(await call()).toEqual({ status: 200, body: assessment });
    expect(fixture.log).toHaveBeenCalledWith(
      { code: "ALPINE_CACHE_WRITE_FAILED" }, "Alpine cache write failed");
    assertPrivateDiagnosticsAbsent();
  });
  it("does not log or return provider exception details", async () => {
    fixture.ai.mockRejectedValue(new Error(marker));
    expect(await call()).toEqual({ status: 500,
      body: { error: "Assessment unavailable", code: "ALPINE_ASSESSMENT_FAILED" } });
    expect(fixture.write).not.toHaveBeenCalled();
    assertPrivateDiagnosticsAbsent();
  });
  it("rejects malformed AI text without logging content and preserves its user-facing error", async () => {
    fixture.ai.mockResolvedValue(response(marker));
    expect(await call()).toEqual({ status: 500, body: { error: "Could not parse assessment" } });
    expect(fixture.log).toHaveBeenCalledWith(
      { code: "ALPINE_AI_JSON_NOT_FOUND" }, "Could not extract JSON from alpine response");
    expect(fixture.write).not.toHaveBeenCalled();
    assertPrivateDiagnosticsAbsent();
  });
  it("rejects empty content without logging response details and preserves its user-facing error", async () => {
    fixture.ai.mockResolvedValue({ id: marker, choices: [{ message: { content: "" } }] });
    expect(await call()).toEqual({ status: 500, body: { error: "No response from AI" } });
    expect(fixture.log).toHaveBeenCalledWith(
      { code: "ALPINE_AI_CONTENT_EMPTY" }, "Empty content from OpenAI");
    expect(fixture.write).not.toHaveBeenCalled();
    assertPrivateDiagnosticsAbsent();
  });
  it("does not log rejected schema values or malformed JSON extraction details", async () => {
    fixture.ai.mockResolvedValue(response(JSON.stringify({ altitudeBand: marker })));
    expect((await call()).status).toBe(500);
    expect(fixture.write).not.toHaveBeenCalled();
    assertPrivateDiagnosticsAbsent();
    fixture.ai.mockResolvedValue(response(`prefix {${marker}} suffix`));
    expect((await call()).status).toBe(500);
    assertPrivateDiagnosticsAbsent();
  });
});
