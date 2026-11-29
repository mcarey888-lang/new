/**
 * Test-only source loader: execute current production component declarations,
 * not copied approximations. Imports/top-level SDK setup are deliberately not
 * evaluated. Callers must declare every substituted provider/native boundary.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import ts from "typescript";

export function startupComponents(bindings: Record<string, unknown>) {
  const root = join(import.meta.dirname, "..");
  const selections = [
    ["components/PrivacyChoices.tsx", ["PrivacyChoices"]],
    ["app/_layout.tsx", ["AuthBridge", "ClerkLoadedOrTimeout", "NativeServicesGate", "RootApp"]],
  ] as const;
  const declarations: string[] = [];
  for (const [path, names] of selections) {
    const text = readFileSync(join(root, path), "utf8");
    const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    for (const name of names) {
      const declaration = file.statements.find(node =>
        ts.isFunctionDeclaration(node) && node.name?.text === name);
      if (!declaration) throw new Error(`Missing startup declaration: ${name}`);
      declarations.push(declaration.getText(file).replace(/^export /, ""));
    }
  }
  const compiled = ts.transpileModule(
    `${declarations.join("\n")}\n;({ RootApp, AuthBridge, NativeServicesGate, PrivacyChoices });`,
    { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None,
      jsx: ts.JsxEmit.React } },
  ).outputText;
  return runInNewContext(compiled, bindings) as {
    RootApp: React.ComponentType;
    AuthBridge: React.ComponentType<React.PropsWithChildren>;
    NativeServicesGate: React.ComponentType<React.PropsWithChildren>;
    PrivacyChoices: React.ComponentType<{ settings?: boolean }>;
  };
}
