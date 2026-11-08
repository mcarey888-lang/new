import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { join } from "node:path";

// Optional path to an already installed third-party renderer, not app source.
// No dependency installation or native renderer is implied.
const renderer = process.env.REVIEW_REACT_RENDERER_PATH;
export default {
  root: fileURLToPath(new URL("../../", import.meta.url)),
  resolve: { alias: renderer ? [
    { find: "react-test-renderer", replacement: renderer },
    { find: /^react$/, replacement: createRequire(join(renderer, "package.json")).resolve("react") },
  ] : [] },
  test: {
    include: ["artifacts/summit-ready/utils/completionCinematicPlayback.test.ts"],
    exclude: ["**/node_modules/**", "**/.local/**"],
    environment: "node", maxWorkers: 1,
  },
};
