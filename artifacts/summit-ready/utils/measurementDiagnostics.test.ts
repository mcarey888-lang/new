import { afterEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { runMeasurementDiagnostics, measurementSourceDisabled } from "../lib/measurementDiagnostics";
const require = createRequire(import.meta.url);
const { inspectMeasurementTest, isFalseSource } = require("../scripts/measurement-test-preflight.cjs");
const root = path.resolve(import.meta.dirname, "..");
const temp: string[] = [];
function dir() { const p = fs.mkdtempSync(path.join(os.tmpdir(), "measurement-off-")); temp.push(p); return p; }
function nativeFixture(version = "7.0.4") {
  const p = dir(); fs.mkdirSync(path.join(p, "utils"));
  for (const file of ["appsFlyerPolicy.ts", "openaiAttribution.ts", "redditPolicy.ts"])
    fs.copyFileSync(path.join(root, "utils", file), path.join(p, "utils", file));
  fs.writeFileSync(path.join(p, "package.json"), JSON.stringify({ dependencies: { "react-native-appsflyer": "7.0.4" } }));
  const manifest = path.join(p, "native-package.json");
  fs.writeFileSync(manifest, JSON.stringify({ name: "react-native-appsflyer", version }));
  return { root: p, platform: "android", resolveNative: () => manifest };
}
afterEach(() => { for (const p of temp.splice(0)) fs.rmSync(p, { recursive: true, force: true }); vi.unstubAllGlobals(); });
describe("tester diagnostics use actual JS guards without collecting or transmitting", () => {
  it("reports eight local passes and two explicitly unverified native/delivery checks", async () => {
    const network = vi.fn(() => { throw new Error("No network permitted"); }); vi.stubGlobal("fetch", network);
    expect(measurementSourceDisabled()).toBe(true);
    const checks = await runMeasurementDiagnostics();
    expect(checks.filter(c => c.status === "PASS")).toHaveLength(8);
    expect(checks.filter(c => c.status === "FAIL")).toHaveLength(0);
    expect(checks.filter(c => c.status === "NOT VERIFIED")).toHaveLength(2);
    expect(network).not.toHaveBeenCalled();
    expect(JSON.stringify(checks)).not.toMatch(/user_|generation|devKey|synthetic-not/);
  });
  it("can be repeated after a simulated relaunch without a persistent identifier or journal", async () => {
    expect(await runMeasurementDiagnostics()).toEqual(await runMeasurementDiagnostics());
  });
});
describe("actual store-test worker preflight, no native installation", () => {
  it("refuses the current missing SDK instead of certifying a placeholder build", () => {
    expect(() => inspectMeasurementTest({ root, platform: "android" })).toThrow("not linked");
  });
  it("accepts only a synthetic reviewed package manifest, while still refusing to certify native compilation", () => {
    expect(inspectMeasurementTest(nativeFixture()))
      .toEqual({ sourceTransmission: "OFF", nativeDependencyVersion: "7.0.4", nativeBuildVerified: false });
  });
  it.each(["7.0.3", "7.0.5", "6.17.7"])("rejects a different native contract %s", version => {
    expect(() => inspectMeasurementTest(nativeFixture(version))).toThrow("reviewed adapter");
  });
  it("does not confuse a package resolvable elsewhere with a declared mobile dependency", () => {
    const f = nativeFixture();
    fs.writeFileSync(path.join(f.root, "package.json"), JSON.stringify({ dependencies: {} }));
    const resolveNative = vi.fn(f.resolveNative);
    expect(() => inspectMeasurementTest({ ...f, resolveNative })).toThrow("not linked");
    expect(resolveNative).not.toHaveBeenCalled();
  });
  it("rejects iOS without evaluating any native dependency", () => {
    const resolver = vi.fn(); expect(() => inspectMeasurementTest({ root, platform: "ios", resolveNative: resolver })).toThrow("Android-only");
    expect(resolver).not.toHaveBeenCalled();
  });
  it.each([
    "export const FLAG = true;", "export let FLAG = false;",
    "// export const FLAG = false;\nexport const FLAG = Boolean(process.env.FLAG);",
    "export const FLAG = false;\nexport const FLAG = true;",
  ])("does not accept enabled, mutable, environment-controlled or duplicate declarations", source => {
    const p = path.join(dir(), "policy.ts"); fs.writeFileSync(p, source); expect(isFalseSource(p, "FLAG")).toBe(false);
  });
  it("does not invoke a native resolver when a lock is missing", () => {
    const resolver = vi.fn();
    expect(() => inspectMeasurementTest({ root: dir(), platform: "android", resolveNative: resolver })).toThrow("source lock");
    expect(resolver).not.toHaveBeenCalled();
  });
  it("ordinary production hook is a no-op even with enable-like public variables", () => {
    const r = spawnSync(process.execPath, ["scripts/measurement-test-preflight.cjs"], {
      cwd: root, encoding: "utf8", env: { ...process.env, EAS_BUILD_PROFILE: "production", EAS_BUILD_PLATFORM: "ios",
        EXPO_PUBLIC_APPSFLYER_ENABLED: "true", OPENAI_MEASUREMENT_ENABLED: "true", REDDIT_MEASUREMENT_ENABLED: "true" },
    });
    expect(r.status).toBe(0); expect(r.stdout).toBe(""); expect(r.stderr).toBe("");
  });
  it("is STORE/AAB, inherits the ordinary production environment, and never chooses private APK distribution", () => {
    const config = JSON.parse(fs.readFileSync(path.join(root, "eas.json"), "utf8"));
    expect(config.cli.appVersionSource).toBe("remote");
    expect(config.build["measurement-internal"]).toEqual({ extends: "production", distribution: "store",
      environment: "production", autoIncrement: true,
      env: { EXPO_PUBLIC_BUILD_VARIANT: "measurement-internal", EXPO_PUBLIC_SCREEN_DIAGNOSTICS: "true" },
      android: { buildType: "app-bundle" } });
  });
});
