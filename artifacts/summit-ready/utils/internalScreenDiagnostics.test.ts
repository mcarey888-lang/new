import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
const f = vi.hoisted(() => ({ platform: "android", native: true }));
vi.mock("react-native", () => ({ Platform: { get OS() { return f.platform; } } }));
vi.mock("../lib/nativeAnalyticsAvailable", () => ({ nativeAnalyticsAvailable: () => f.native }));
beforeEach(() => { vi.resetModules(); f.platform = "android"; f.native = true; });
afterEach(() => vi.unstubAllEnvs());
describe("internal build diagnostics gate and operation accounting", () => {
  it("reproduces the preserved old counter leak when permission lookup rejects before native setup", async () => {
    const original = (path: string) => execFileSync("git", [
      "show", `4991eece0108708012b16446c2898b8d7a48da32:artifacts/summit-ready/lib/${path}`,
    ], { encoding: "utf8" });
    const oldExports = {};
    runInNewContext(ts.transpileModule(original("androidScreenDiagnostics.ts"), {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
    }).outputText, { exports: oldExports });
    const diagnostics = oldExports as typeof import("../lib/androidScreenDiagnostics") & {
      screenAttempt: () => void; screenBlocked: () => void;
    };
    const source = ts.createSourceFile("old.ts", original("analytics.ts"), ts.ScriptTarget.Latest, true);
    const fn = source.statements.find(node =>
      ts.isFunctionDeclaration(node) && node.name?.text === "logScreenView");
    expect(fn).toBeDefined();
    const invoke = runInNewContext(ts.transpileModule(
      fn!.getText(source).replace(/^export /, "") + "\nlogScreenView;", {
        compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
      }).outputText, {
        ...oldExports, isAndroid: () => true, nativeAnalyticsAvailable: () => true,
        usagePermissionAtEvent: () => Promise.reject(new Error("synthetic early failure")),
      });
    await expect(invoke("subscription")).rejects.toThrow("synthetic early failure");
    expect(diagnostics.androidScreenDiagnostics()).toMatchObject({ attempted: 1, pending: 1, failed: 0 });
  });
  it.each([
    ["measurement-internal", "true", "android", true],
    ["measurement-internal", "false", "android", false],
    ["production", "true", "android", false],
    ["preview", "true", "android", false],
    ["development", "true", "android", false],
    ["", "", "android", false],
    ["measurement-internal", "TRUE", "android", false],
    ["measurement-internal", "true", "ios", false],
    ["measurement-internal", "true", "web", false],
  ])("variant=%s flag=%s platform=%s enables=%s", async (variant, flag, platform, expected) => {
    vi.stubEnv("EXPO_PUBLIC_BUILD_VARIANT", variant as string);
    vi.stubEnv("EXPO_PUBLIC_SCREEN_DIAGNOSTICS", flag as string);
    f.platform = platform as string;
    const d = await import("../lib/androidScreenDiagnostics");
    expect(d.internalScreenDiagnosticsEnabled()).toBe(expected);
    d.screenFocusInterval();
    const operation = d.beginScreenDiagnostic();
    operation.invoked(); operation.invoked(); operation.resolved();
    operation.failed("dispatch"); operation.blocked("permission_changed");
    expect(d.androidScreenDiagnostics()).toMatchObject(expected
      ? { focusIntervals: 1, attempted: 1, pending: 0, sdkInvoked: 1, sdkResolved: 1, failed: 0, blocked: 0 }
      : { focusIntervals: 0, attempted: 0, pending: 0, sdkInvoked: 0, sdkResolved: 0, failed: 0, blocked: 0 });
  });
  it("accounts for concurrent success, block, early failure and genuine pending exactly once each", async () => {
    vi.stubEnv("EXPO_PUBLIC_BUILD_VARIANT", "measurement-internal");
    vi.stubEnv("EXPO_PUBLIC_SCREEN_DIAGNOSTICS", "true");
    const d = await import("../lib/androidScreenDiagnostics");
    const success = d.beginScreenDiagnostic(), block = d.beginScreenDiagnostic();
    const early = d.beginScreenDiagnostic(), pending = d.beginScreenDiagnostic();
    success.invoked(); success.resolved(); block.blocked("permission_changed");
    early.failed("eligibility"); early.failed("setup"); early.resolved();
    expect(d.androidScreenDiagnostics()).toMatchObject({ attempted: 4, pending: 1,
      sdkResolved: 1, blocked: 1, failed: 1, lastFailureStage: "eligibility" });
    pending.failed("dispatch");
    const final = d.androidScreenDiagnostics();
    expect(final.pending).toBe(0);
    expect(final.attempted).toBe(final.blocked + final.failed + final.sdkResolved + final.pending);
  });
  it("pins explicit source configuration selectors without changing store distribution", () => {
    const config = JSON.parse(readFileSync(new URL("../eas.json", import.meta.url), "utf8"));
    const profiles = config.build;
    expect(profiles["measurement-internal"].env).toEqual({
      EXPO_PUBLIC_BUILD_VARIANT: "measurement-internal", EXPO_PUBLIC_SCREEN_DIAGNOSTICS: "true",
    });
    for (const name of ["production", "preview", "development"]) {
      expect(profiles[name].env.EXPO_PUBLIC_BUILD_VARIANT).toBe(name);
      expect(profiles[name].env.EXPO_PUBLIC_SCREEN_DIAGNOSTICS).toBe("false");
    }
    expect(profiles["measurement-internal"].android.buildType).toBe("app-bundle");
    expect(profiles["measurement-internal"].distribution).toBe("store");
  });
});
