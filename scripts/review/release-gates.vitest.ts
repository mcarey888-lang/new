import base from "./verification.vitest";
import { fileURLToPath } from "node:url";

export default {
  ...base,
  test: { ...base.test, setupFiles: [
    ...base.test.setupFiles,
    fileURLToPath(new URL("./release-gates-setup.ts", import.meta.url)),
  ] },
};
