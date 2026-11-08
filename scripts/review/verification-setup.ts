import { beforeEach, vi } from "vitest";

const localFetch = globalThis.fetch;
// Individual transport tests replace this only with in-process fixture handlers.
// Static-server fixtures may GET loopback only; never follow an external redirect.
beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
    const method = init?.method ?? (input instanceof Request ? input.method : "GET");
    if (url.protocol === "http:" && url.hostname === "127.0.0.1" &&
        method === "GET" && !url.username && !url.password) {
      return localFetch(input, { ...init, redirect: "error" });
    }
    throw new Error("External network forbidden in isolated verification");
  }));
});
