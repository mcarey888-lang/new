import { describe, expect, it } from "vitest";
import { readFileSync, mkdtempSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import vm from "node:vm";
import { createRequire } from "node:module";
import { authMode } from "../src/middlewares/requireAuth";

const root = path.resolve(import.meta.dirname, "../../..");
const source = readFileSync(path.join(root, "artifacts/summit-ready/scripts/build.js"), "utf8");
const loader = source.slice(source.indexOf("function getProductionClerkPublishableKey()"),
  source.indexOf("async function validateProductionClerkEndpoint"));

describe("actual release configuration selection without secrets or providers", () => {
  it("production API refuses missing canonical key, even if the development alias exists", () => {
    const environment = { NODE_ENV: "production", CLERK_DEV_SECRET_KEY: "synthetic-dev-only" };
    expect(authMode(environment)).toBe("refuse");
  });
  it("production start invokes no development-key alias bootstrap", () => {
    const manifest = readFileSync(path.join(root,
      "artifacts/api-server/.replit-artifact/artifact.toml"), "utf8");
    const run = manifest.slice(manifest.indexOf("[services.production.run]"));
    expect(run).toContain('args = ["node", "--enable-source-maps", "artifacts/api-server/dist/index.mjs"]');
    expect(run).toContain('NODE_ENV = "production"');
    expect(run).not.toContain("CLERK_DEV_SECRET_KEY");
  });
  it.each([undefined, "", "pk_test_synthetic", "not-a-key"])(
    "hosted production refuses missing/test/invalid production-profile key (%s)", key => {
      const dir = mkdtempSync(path.join(tmpdir(), "sr-build-identity-"));
      try {
        writeFileSync(path.join(dir, "eas.json"), JSON.stringify({
          build: { production: { env: { EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY: key } } },
        }));
        const run = vm.runInNewContext(`${loader};getProductionClerkPublishableKey`, {
          projectRoot: dir, path, fs: { readFileSync },
          exitWithError: () => { throw new Error("Synthetic configuration rejected"); },
        });
        expect(() => run()).toThrow("Synthetic configuration rejected");
      } finally { rmSync(dir, { recursive: true, force: true }); }
    });
  it("hosted bundle selects production profile, not an inherited development key", () => {
    const dir = mkdtempSync(path.join(tmpdir(), "sr-build-identity-"));
    try {
      const selected = "pk_live_synthetic-public-fixture";
      writeFileSync(path.join(dir, "eas.json"), JSON.stringify({
        build: { production: { env: { EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY: selected } } },
      }));
      const run = vm.runInNewContext(`${loader};getProductionClerkPublishableKey`, {
        projectRoot: dir, path, fs: { readFileSync },
        process: { env: { EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_test_inherited" } },
        exitWithError: () => { throw new Error("Rejected"); },
      });
      expect(run()).toBe(selected);
      expect(source).toContain("EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY: productionClerkPublishableKey");
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  it("hosted mobile receipt hashes designated sources, not the complete backend", () => {
    const require = createRequire(import.meta.url);
    const { captureBuildProvenance } = require(path.join(root,
      "artifacts/summit-ready/server/build-provenance.cjs"));
    const dir = mkdtempSync(path.join(tmpdir(), "sr-source-identity-"));
    try {
      mkdirSync(path.join(dir, "mobile"));
      writeFileSync(path.join(dir, "mobile/verified.ts"), "export const version = 1;");
      writeFileSync(path.join(dir, "backend.ts"), "export const backend = 1;");
      const first = captureBuildProvenance(dir, "synthetic", ["mobile/verified.ts"]);
      writeFileSync(path.join(dir, "backend.ts"), "export const backend = 2;");
      const second = captureBuildProvenance(dir, "synthetic", ["mobile/verified.ts"]);
      expect(first.verificationSourceHash).toBe(second.verificationSourceHash);
      expect(first.gitCommit).toBeNull();
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
});
