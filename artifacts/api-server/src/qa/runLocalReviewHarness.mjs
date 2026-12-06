/** HTTP-only assessment of the existing opt-in browser harness, not UI acceptance. */
import { spawn } from "node:child_process";
import { once } from "node:events";
import { writeFileSync } from "node:fs";
import { dirname, resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const out = join(root, "generated-artifacts/mountain-legacy");
const child = spawn("pnpm", ["exec", "vitest", "run",
  "src/__tests__/reviewAdminBrowserHarness.test.ts", "--maxWorkers=1",
  "--reporter=default", "--reporter=json",
  "--outputFile=../../generated-artifacts/mountain-legacy/readiness3-browser-harness.json"],
{ cwd: join(root, "artifacts/api-server"),
  env: { PATH: process.env.PATH, HOME: process.env.HOME, NODE_ENV: "test", RUN_REVIEW_ADMIN_BROWSER: "1" },
  stdio: ["ignore", "pipe", "pipe"] });
let log = "", ready;
const readiness = new Promise(resolve => { ready = resolve; });
const collect = chunk => {
  log += chunk.toString();
  if (log.includes("SYNTHETIC_REVIEW_READY")) ready();
};
child.stdout.on("data", collect); child.stderr.on("data", collect);
const completion = once(child, "exit");
const base = "http://127.0.0.1:5197";
const checks = [];
async function request(path, options) { return fetch(base + path, options); }
async function control(mode) {
  assert.equal((await request("/__review/control", { method: "POST",
    headers: { "content-type": "application/json" }, body: JSON.stringify({ mode }) })).status, 200);
}
try {
  await Promise.race([readiness, completion.then(() => { throw new Error("Harness exited before readiness"); }),
    new Promise((_, reject) => { const timer = setTimeout(() => reject(new Error("Harness readiness timeout")), 30_000); timer.unref(); })]);
  assert.equal((await request("/api/admin/access")).status, 401);
  checks.push("anonymous admin request rejected");
  const state = await (await request("/__review/state")).json();
  assert.deepEqual([state.reads, state.writes, state.providers, state.upstream], [0, 0, 0, 0]);
  checks.push("rejection made no synthetic database/provider/upstream calls");
  const headers = { "x-vx-admin-key": "review-synthetic-admin-alpha" };
  assert.equal((await request("/api/admin/access", { headers })).status, 200);
  checks.push("fixture-only credential accepted");
  assert.equal((await request("/admin/hill-verification")).status, 200);
  checks.push("existing static page served; visual interaction NOT tested");
  await control("missing");
  assert.equal((await request("/api/admin/access", { headers })).status, 503);
  checks.push("missing credential failed closed");
  await control("rotated");
  assert.equal((await request("/api/admin/access", { headers })).status, 401);
  checks.push("previous fixture credential rejected after rotation");
  assert.equal((await request("/api/admin/access", {
    headers: { "x-vx-admin-key": "review-synthetic-admin-beta" } })).status, 200);
  checks.push("rotated fixture credential accepted");
} finally {
  try { await request("/__review/stop", { method: "POST" }); } catch {}
  const timeout = setTimeout(() => child.kill("SIGTERM"), 10_000);
  timeout.unref();
  const [code] = await completion;
  clearTimeout(timeout);
  writeFileSync(join(out, "readiness3-browser-harness.log"), log);
  writeFileSync(join(out, "readiness3-browser-http-checks.json"),
    JSON.stringify({ checks, harnessExitCode: code, browserInteraction: false,
      authentication: "synthetic fixture only", liveAccountWrites: false }, null, 2));
  if (code !== 0) process.exitCode = 1;
}
console.log(`${checks.length} HTTP assertions passed; no browser/native/signed-in acceptance claimed.`);
