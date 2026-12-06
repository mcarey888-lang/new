import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/__tests__/{canonicalActivityIntegration,communityEngagement.integration,privacyDeletionDatabase}.test.ts"],
    setupFiles: ["src/qa/isolatedBaselineSetup.ts"],
  },
});
