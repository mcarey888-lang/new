import { beforeEach, vi } from "vitest";

// Individual transport tests replace this only with in-process fixture handlers.
// Any unexpected provider/HTTP access fails rather than reaching the network.
beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => {
    throw new Error("External network forbidden in isolated verification");
  }));
});
