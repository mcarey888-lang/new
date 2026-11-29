import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";

// Execute selected SHIPPED release JS methods, not hand-written screen SDK mocks.
// Native bridge invocation is captured; Android Java/GA receipt is NOT executed.
const root = join(import.meta.dirname, "../node_modules/@react-native-firebase");
function parse(file: string) {
  return ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
}
function shippedBoundary() {
  const source = parse(join(root, "analytics/dist/module/namespaced.js"));
  const methods: string[] = [];
  let reserved = "";
  function visit(node: ts.Node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(source) === "ReservedEventNames")
      reserved = node.initializer!.getText(source);
    if (ts.isMethodDeclaration(node) && ["logScreenView", "logEvent"].includes(node.name.getText(source)))
      methods.push(node.getText(source));
    ts.forEachChild(node, visit);
  }
  visit(source);
  expect(methods).toHaveLength(2);
  const validators = parse(join(root, "app/lib/common/validate.ts"));
  const names = ["isString", "isObject", "isUndefined", "isOneOf", "isBoolean", "isAlphaNumericUnderscore", "isNull", "isArray"];
  const functions = validators.statements.filter(node =>
    ts.isFunctionDeclaration(node) && names.includes(node.name?.text ?? "")
  ).map(node => node.getText(validators).replace(/^export /, ""));
  expect(functions).toHaveLength(names.length);
  const alpha = validators.statements.filter(ts.isVariableStatement).find(node =>
    node.declarationList.declarations.some(d => d.name.getText(validators) === "AlphaNumericUnderscore"));
  expect(alpha).toBeDefined();
  const struct = parse(join(root, "analytics/dist/module/struct.js"));
  const declaration = struct.statements.filter(ts.isVariableStatement).find(node =>
    node.declarationList.declarations.some(d => d.name.getText(struct) === "validateStruct"));
  expect(declaration).toBeDefined();
  const native = { logEvent: vi.fn(async (_name: string, _params: unknown) => {}) };
  const js = ts.transpileModule(`${alpha!.getText(validators).replace(/^export /, "")}
    ${functions.join("\n")}
    const ReservedEventNames = ${reserved};
    ${declaration!.getText(struct).replace(/^export /, "")}
    ({ native, ${methods.join(",\n")} });`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
  }).outputText;
  const sdk = runInNewContext(js, { __DEV__: false, native,
    structs: { ScreenView: {} } });
  return { sdk, native };
}
describe("installed Firebase25.1.0 shipped release screen boundary", () => {
  it("accepts the exact current app payload and invokes native screen_view once", async () => {
    const { sdk, native } = shippedBoundary();
    await sdk.logScreenView({ screen_name: "subscription", screen_class: "subscription" });
    expect(native.logEvent).toHaveBeenCalledExactlyOnceWith("screen_view",
      { screen_name: "subscription", screen_class: "subscription" });
  });
  it("rejects invalid JS arguments rather than certifying every mocked SDK call", () => {
    const { sdk, native } = shippedBoundary();
    expect(() => sdk.logScreenView(null)).toThrow();
    expect(native.logEvent).not.toHaveBeenCalled();
  });
  it("propagates native rejection; JS resolution cannot establish upload or receipt", async () => {
    const { sdk, native } = shippedBoundary();
    native.logEvent.mockRejectedValueOnce(new Error("synthetic native failure"));
    await expect(sdk.logScreenView({ screen_name: "subscription", screen_class: "subscription" }))
      .rejects.toThrow("synthetic native failure");
    expect(native.logEvent).toHaveBeenCalledTimes(1);
  });
});
