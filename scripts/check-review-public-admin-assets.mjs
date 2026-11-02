import assert from "node:assert/strict";
import { readdirSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { resolve, relative } from "node:path";

// Synthetic test values only. Never read configured administrator credentials.
const forbidden = ["review-public-build-canary", "review-server-build-canary", "summitadmin2025"];
const root = resolve(import.meta.dirname, "../artifacts/summit-landing/dist/public");
const records = [];
function scan(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = resolve(dir, entry.name);
    if (entry.isDirectory()) scan(path);
    else {
      const bytes = readFileSync(path);
      for (const value of forbidden)
        assert.ok(!bytes.includes(value), "Administrator canary or old fallback found in public build");
      records.push({ path: relative(root, path), bytes: bytes.length,
        sha256: createHash("sha256").update(bytes).digest("hex") });
    }
  }
}
scan(root);
const target = resolve(import.meta.dirname, "../docs/reviews/public-build-evidence.json");
mkdirSync(resolve(target, ".."), { recursive: true });
writeFileSync(target, JSON.stringify({
  result: "PASS", scope: "All compiled public files", realCredentialsRead: false,
  canaryBuildCommand: "VITE_ADMIN_KEY=review-public-build-canary ADMIN_API_KEY=review-server-build-canary pnpm --filter @workspace/summit-landing run build",
  checks: ["No synthetic administrator canary in assets", "No old compiled frontend fallback"],
  files: records,
}, null, 2) + "\n");
console.log(`PASS: ${records.length} public files scanned; hashes retained in ${relative(process.cwd(), target)}`);
