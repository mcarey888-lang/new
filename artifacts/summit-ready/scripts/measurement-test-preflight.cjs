/* Source-only worker check. Does not load a native SDK, contact a provider,
 * read a credential or claim that native compilation succeeded. */
const fs = require("node:fs");
const path = require("node:path");
function isFalseSource(file, name) {
  const ts = require("typescript");
  const source = ts.createSourceFile(file, fs.readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
  const declarations = [];
  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const d of statement.declarationList.declarations) {
      if (ts.isIdentifier(d.name) && d.name.text === name) declarations.push(d);
    }
  }
  return declarations.length === 1 && declarations[0].initializer?.kind === ts.SyntaxKind.FalseKeyword &&
    declarations[0].parent.flags === ts.NodeFlags.Const;
}
function inspectMeasurementTest({ root, platform, resolveNative = () => require.resolve("react-native-appsflyer/package.json", { paths: [root] }) }) {
  if (platform !== "android") throw new Error("This measurement profile is Android-only.");
  const flags = [["utils/appsFlyerPolicy.ts", "APPSFLYER_RELEASE_VERIFIED"],
    ["utils/openaiAttribution.ts", "OPENAI_MEASUREMENT_RELEASE_VERIFIED"],
    ["utils/redditPolicy.ts", "REDDIT_MEASUREMENT_RELEASE_VERIFIED"]];
  for (const [file, name] of flags) {
    let locked = false;
    try { locked = isFalseSource(path.join(root, file), name); } catch { /* fail closed, no file details */ }
    if (!locked) throw new Error("Measurement source lock is missing or not hard-false.");
  }
  let manifest;
  try {
    const app = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
    if (app.dependencies?.["react-native-appsflyer"] !== "7.0.4") throw new Error("Undeclared dependency");
    manifest = JSON.parse(fs.readFileSync(resolveNative(), "utf8"));
  }
  catch { throw new Error("Native AppsFlyer dependency is not linked. Refusing a placeholder measurement build."); }
  if (manifest.name !== "react-native-appsflyer" || manifest.version !== "7.0.4")
    throw new Error("Native dependency differs from the reviewed adapter contract.");
  // Declaration/resolution is NOT autolinking, Gradle, merged-manifest, queue
  // or privacy proof. No native-build certification is emitted here.
  return { sourceTransmission: "OFF", nativeDependencyVersion: manifest.version, nativeBuildVerified: false };
}
module.exports = { inspectMeasurementTest, isFalseSource };
if (require.main === module && process.env.EAS_BUILD_PROFILE === "measurement-internal") {
  try {
    const result = inspectMeasurementTest({ root: path.resolve(__dirname, ".."), platform: process.env.EAS_BUILD_PLATFORM });
    console.log("Measurement test preflight:", JSON.stringify(result));
  } catch (error) {
    // Only the fixed errors above: never print nested module/provider details.
    const safe = new Set(["This measurement profile is Android-only.",
      "Measurement source lock is missing or not hard-false.",
      "Native AppsFlyer dependency is not linked. Refusing a placeholder measurement build.",
      "Native dependency differs from the reviewed adapter contract."]);
    console.error(error instanceof Error && safe.has(error.message) ? error.message : "Measurement preflight failed.");
    process.exitCode = 1;
  }
}
