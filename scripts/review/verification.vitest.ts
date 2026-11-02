import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { createRequire } from "node:module";

const root = fileURLToPath(new URL("../../", import.meta.url));
const mobileRequire = createRequire(resolve(root, "artifacts/summit-ready/package.json"));
export default {
  root,
  resolve: { alias: [
    { find: "@react-native-async-storage/async-storage",
      replacement: mobileRequire.resolve("@react-native-async-storage/async-storage") },
    { find: "@", replacement: resolve(root, "artifacts/summit-ready") },
  ] },
  define: { __DEV__: "true" },
  test: { environment: "node", maxWorkers: 2, setupFiles: [
    resolve(root, "scripts/review/verification-setup.ts"),
  ] },
};
