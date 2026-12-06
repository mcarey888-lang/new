/**
 * Opt-in SQL baseline verification. No inherited application environment,
 * credentials, shared database, schema push, build, or provider calls.
 * Run: node artifacts/api-server/src/qa/runIsolatedBaseline.mjs
 */
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { dirname, resolve, join } from "node:path";
import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const api = join(root, "artifacts/api-server");
const out = join(root, "generated-artifacts/mountain-legacy");
const full = process.argv.includes("--full");
const receipt = full ? "readiness3-server-isolated-full" : "readiness3-isolated16";
const require = createRequire(join(api, "package.json"));
const dbRequire = createRequire(join(root, "lib/db/package.json"));
const { build } = require("esbuild");
const { Pool } = require("pg");
const { generateDrizzleJson, generateMigration } = dbRequire("drizzle-kit/api");
const env = { PATH: process.env.PATH, HOME: process.env.HOME, NODE_ENV: "test" };
mkdirSync(out, { recursive: true });
const dir = mkdtempSync(join(tmpdir(), "legacy-baseline-isolated-"));
let started = false, pool;
function command(name, args) {
  const result = spawnSync(name, args, { env, encoding: "utf8", timeout: 30_000 });
  if (result.status !== 0) throw new Error(`Isolated ${name} failed; shared database was not used`);
}
try {
  command("initdb", ["-D", join(dir, "data"), "-U", "synthetic", "-A", "trust", "--no-locale"]);
  command("pg_ctl", ["-D", join(dir, "data"), "-l", join(out, "readiness3-isolated-postgres.log"),
    "-o", `-k ${dir} -c listen_addresses='' -c max_connections=40`, "-w", "start"]);
  started = true;
  pool = new Pool({ host: dir, user: "synthetic", database: "postgres", max: 2 });
  const result = await pool.query("SELECT current_database() AS db, inet_server_addr() AS address");
  if (result.rows[0].db !== "postgres" || result.rows[0].address !== null)
    throw new Error("Disposable Unix-socket database assertion failed");
  const schemaBundle = join(out, "readiness3-schema.cjs");
  await build({ entryPoints: [join(root, "lib/db/src/schema/index.ts")], bundle: true,
    platform: "node", format: "cjs", outfile: schemaBundle, logLevel: "silent" });
  const schema = require(schemaBundle);
  const statements = await generateMigration(generateDrizzleJson({}), generateDrizzleJson(schema));
  writeFileSync(join(out, "readiness3-disposable-schema.sql"), statements.join("\n"));
  for (const sql of statements) await pool.query(sql);
  console.log(`Created ${statements.length} schema statements on fresh private Unix socket; TCP disabled.`);
  const selection = full ? [] : [
    "src/__tests__/canonicalActivityIntegration.test.ts",
    "src/__tests__/communityEngagement.integration.test.ts",
    "src/__tests__/privacyDeletionDatabase.test.ts"];
  const flags = full ? {} : {
    RUN_DB_INTEGRATION_TESTS: "1", RUN_COMMUNITY_DB_TESTS: "1", PRIVACY_SYNTHETIC_DB_TEST: "1",
  };
  const child = spawnSync("pnpm", ["exec", "vitest", "run", ...selection,
    "--config", full ? "vitest.isolated-full.config.ts" : "vitest.isolated-baseline.config.ts",
    `--maxWorkers=${full ? 2 : 1}`,
    "--reporter=default", "--reporter=json",
    `--outputFile=../../generated-artifacts/mountain-legacy/${receipt}.json`],
  { cwd: api, env: { ...env, DATABASE_URL: `postgresql://synthetic@localhost/postgres?host=${encodeURIComponent(dir)}`,
      AI_INTEGRATIONS_OPENAI_BASE_URL: "http://127.0.0.1:1/disabled",
      AI_INTEGRATIONS_OPENAI_API_KEY: "synthetic-not-a-credential", ...flags },
    encoding: "utf8", timeout: 180_000, maxBuffer: 4 * 1024 * 1024 });
  writeFileSync(join(out, `${receipt}.log`), (child.stdout ?? "") + (child.stderr ?? ""));
  console.log(child.stdout ?? "");
  process.exitCode = child.status ?? 1;
} finally {
  await pool?.end();
  if (started) command("pg_ctl", ["-D", join(dir, "data"), "-m", "immediate", "-w", "stop"]);
  rmSync(dir, { recursive: true, force: true });
  console.log("Disposed private cluster and socket; no shared application database used.");
}
