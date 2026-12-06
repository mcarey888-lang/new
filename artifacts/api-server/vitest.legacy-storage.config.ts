import { defineConfig } from "vitest/config";

// Deliberate, opt-in integration command; never part of ordinary unit discovery.
// No skipped cases: absent development authorization/config fails this command.
export default defineConfig({
  test: {
    environment: "node",
    include: ["src/qa/mountainLegacyStorage.check.ts"],
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
