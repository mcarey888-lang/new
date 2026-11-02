import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

const root = fileURLToPath(new URL("../../artifacts/summit-ready/", import.meta.url));
export default {
  root,
  resolve: { alias: [
    ...(process.env.REVIEW_BASELINE_ROOT ? [{
      find: "../lib/revenuecat",
      replacement: resolve(process.env.REVIEW_BASELINE_ROOT, "artifacts/summit-ready/lib/revenuecat.tsx"),
    }] : []),
    { find: "@", replacement: root },
  ] },
  define: { __DEV__: "true" },
  test: { environment: "node", maxWorkers: 2 },
};
