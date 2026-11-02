import base from "./verification.vitest";
import { fileURLToPath } from "node:url";

export default {
  ...base,
  resolve: { alias: [
    { find: /^@workspace\/integrations-openai-ai-server$/, replacement: fileURLToPath(new URL(
      "../../lib/integrations-openai-ai-server/src/index.ts", import.meta.url)) },
    { find: /^@workspace\/db$/, replacement: fileURLToPath(new URL("../../lib/db/src/index.ts", import.meta.url)) },
    ...base.resolve.alias,
  ] },
  test: { ...base.test, setupFiles: [
    ...base.test.setupFiles,
    fileURLToPath(new URL("./release-gates-setup.ts", import.meta.url)),
  ] },
};
