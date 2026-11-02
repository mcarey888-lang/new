import { vi } from "vitest";

// Existing deterministic expedition tests import the routing module to obtain
// its schemas. Isolate construction-only provider/DB edges; unexpected I/O fails.
vi.mock("@workspace/integrations-openai-ai-server", () => ({
  openai: { chat: { completions: { create: vi.fn(async () => {
    throw new Error("Unexpected synthetic AI boundary call");
  }) } } },
}));
vi.mock("@workspace/db", async () => ({
  ...await import("../../lib/db/src/schema/index"),
  db: new Proxy({}, { get: () => () => {
    throw new Error("Unexpected synthetic database boundary call");
  } }),
}));
