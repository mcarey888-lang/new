import { fileURLToPath } from "node:url";

// Optional path to an already installed third-party renderer, not app source.
// No dependency installation or native renderer is implied.
const renderer = process.env.REVIEW_REACT_RENDERER_PATH;
export default {
  root: fileURLToPath(new URL("../../", import.meta.url)),
  resolve: { alias: renderer ? [{ find: "react-test-renderer", replacement: renderer }] : [] },
  test: { environment: "node", maxWorkers: 1 },
};
