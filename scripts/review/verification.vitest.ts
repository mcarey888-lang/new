import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const root = fileURLToPath(new URL("../../", import.meta.url));
export default {
  root,
  resolve: { alias: [{ find: "@", replacement: resolve(root, "artifacts/summit-ready") }] },
  define: { __DEV__: "true" },
  test: { environment: "node", maxWorkers: 2, setupFiles: [
    resolve(root, "scripts/review/verification-setup.ts"),
  ] },
};
