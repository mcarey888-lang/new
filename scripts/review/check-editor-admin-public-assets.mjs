import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

// Only fixed synthetic markers, never configured credential values.
const forbidden = ["review-public-build-canary", "review-server-build-canary", "summitadmin2025"];
const root = resolve(import.meta.dirname, "../../artifacts/summit-landing/dist/public");
let files = 0;
function scan(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) scan(path);
    else {
      const content = readFileSync(path);
      for (const marker of forbidden) assert.ok(!content.includes(marker), "Public asset contains forbidden administrator marker");
      files++;
    }
  }
}
scan(root);
assert.ok(files > 0, "No compiled public assets scanned");
console.log(`PASS: ${files} public files scanned; no synthetic admin markers or old fallback; no configured credentials read.`);
