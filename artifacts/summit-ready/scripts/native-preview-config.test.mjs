import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const manifest = readFileSync(new URL("../.replit-artifact/artifact.toml", import.meta.url), "utf8");

test("development startup advertises the public Expo proxy without changing app identity", () => {
  const directory = mkdtempSync(join(tmpdir(), "summit-native-preview-"));
  try {
    const bin = join(directory, "bin");
    mkdirSync(bin);
    // Capture the startup command without starting Metro, contacting providers,
    // or inheriting credentials from the real workflow.
    writeFileSync(join(bin, "node"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
    writeFileSync(join(bin, "pnpm"), `#!/bin/sh
printf '%s\\n' "$EXPO_PACKAGER_PROXY_URL" "$REACT_NATIVE_PACKAGER_HOSTNAME" "$EXPO_PUBLIC_DOMAIN" "$EXPO_PUBLIC_REPL_ID" "$EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY" "$@"
`, { mode: 0o755 });
    const result = spawnSync("/bin/sh", ["-c", pkg.scripts.dev], {
      env: {
        PATH: `${bin}:/bin:/usr/bin`,
        REPLIT_EXPO_DEV_DOMAIN: "synthetic.expo.replit.dev",
        REPLIT_DEV_DOMAIN: "synthetic.replit.dev",
        REPL_ID: "synthetic-project",
        CLERK_PUBLISHABLE_KEY: "synthetic-public-key",
        PORT: "12345",
      },
      encoding: "utf8",
    });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(result.stdout.trim().split("\n"), [
      "https://synthetic.expo.replit.dev",
      "synthetic.replit.dev", "synthetic.replit.dev",
      "synthetic-project", "synthetic-public-key",
      "exec", "expo", "start", "--localhost", "--port", "12345",
    ]);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("working web wrapper remains part of development startup", () => {
  assert.ok(pkg.scripts.dev.startsWith("node scripts/sync-preview-wrapper.js && "));
  assert.match(manifest, /previewPath = "\/mobile-preview\.html"/);
});

test("native destination remains registered independently of web preview", () => {
  assert.match(manifest, /kind = "mobile"/);
  assert.match(manifest, /router = "expo-domain"/);
  assert.doesNotMatch(manifest, /router = "path"/);
});

test("preview repair does not alter production build or serving commands", () => {
  assert.equal(pkg.scripts.build, "node scripts/build.js");
  assert.equal(pkg.scripts.serve, "node server/serve.js");
});

test("installed Expo URL creator emits HTTPS launch URLs without internal ports", async () => {
  const { UrlCreator } = require("@expo/cli/build/src/start/server/UrlCreator");
  const creator = new UrlCreator({
    port: 12345,
    location: { hostType: "localhost", scheme: "http" },
  }, { getTunnelUrl: () => null });
  const previous = process.env.EXPO_PACKAGER_PROXY_URL;
  try {
    process.env.EXPO_PACKAGER_PROXY_URL = "https://synthetic.expo.replit.dev";
    const actual = creator.constructUrl({ scheme: "http" });
    assert.equal(new URL(actual).hostname, "synthetic.expo.replit.dev");
    assert.equal(new URL(actual).protocol, "https:");
    assert.equal(new URL(actual).port, "");
  } finally {
    if (previous === undefined) delete process.env.EXPO_PACKAGER_PROXY_URL;
    else process.env.EXPO_PACKAGER_PROXY_URL = previous;
  }
});
