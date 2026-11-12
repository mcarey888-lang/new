// Generates an UNAPPLIED patch only. Never installs packages or edits app config.
const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const cp = require("node:child_process");
const crypto = require("node:crypto");
const nativeVersion = "7.0.4";
const hash = bytes => crypto.createHash("sha256").update(bytes).digest("hex");
const json = obj => JSON.stringify(obj, null, 2) + "\n";
const clone = value => JSON.parse(JSON.stringify(value));
const rnConfig = `// Android-only preparation: keep AppsFlyer out of iOS autolinking.
module.exports = {
  dependencies: {
    "react-native-appsflyer": { platforms: { ios: null } },
  },
};
`;
function configurationPlan(pkg, app, existingRNConfig) {
  if (existingRNConfig !== undefined) throw new Error("Review existing RN config instead of replacing it");
  if (app.expo?.android?.package !== "uk.summitready.app" ||
      app.expo?.ios?.bundleIdentifier !== "uk.summitready.app" || app.expo?.newArchEnabled !== true)
    throw new Error("Unexpected app identity or architecture");
  if (pkg.dependencies?.["react-native-appsflyer"] || pkg.devDependencies?.["react-native-appsflyer"])
    throw new Error("Review existing native dependency instead of replacing it");
  if (app.expo.plugins?.some(p => (Array.isArray(p) ? p[0] : p).includes("AppsFlyer") ||
      (Array.isArray(p) ? p[0] : p) === "react-native-appsflyer"))
    throw new Error("Review existing AppsFlyer plugin configuration");
  const afterPackage = clone(pkg), afterApp = clone(app);
  const section = pkg.dependencies?.["@appsflyer-sdk/js-core-plugin"] ? "dependencies" : "devDependencies";
  afterPackage[section] ??= {};
  afterPackage[section]["react-native-appsflyer"] = nativeVersion;
  // First entry applies the manifest check after other Android mods. The vendor
  // plugin is intentionally not invoked because it also changes iOS AppDelegate.
  afterApp.expo.plugins = ["./plugins/withAppsFlyerAndroid.js", ...(afterApp.expo.plugins ?? [])];
  return { afterPackage, afterApp, reactNativeConfig: rnConfig };
}
function unifiedPatch(file, before, after) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sr-af-config-"));
  try {
    const a = path.join(dir, "before"), b = path.join(dir, "after");
    fs.writeFileSync(a, before ?? ""); fs.writeFileSync(b, after);
    const result = cp.spawnSync("diff", ["-U1", "--label", before === null ? "/dev/null" : "a/" + file,
      "--label", "b/" + file, a, b], { encoding: "utf8" });
    if (result.error || ![0, 1].includes(result.status)) throw new Error("Cannot create review diff");
    return result.stdout;
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
function prepare(root, out) {
  const files = ["package.json", "app.json", "react-native.config.js"];
  const before = files.map(f => fs.existsSync(path.join(root, f)) ? fs.readFileSync(path.join(root, f), "utf8") : null);
  const plan = configurationPlan(JSON.parse(before[0]), JSON.parse(before[1]), before[2] ?? undefined);
  const after = [json(plan.afterPackage), json(plan.afterApp), plan.reactNativeConfig];
  const inventory = files.map((f, i) => ({ path: "artifacts/summit-ready/" + f,
    before: before[i] === null ? null : { bytes: Buffer.byteLength(before[i]), sha256: hash(before[i]) },
    after: { bytes: Buffer.byteLength(after[i]), sha256: hash(after[i]) } }));
  const patch = files.map((f, i) => unifiedPatch("artifacts/summit-ready/" + f, before[i], after[i])).join("");
  fs.mkdirSync(out, { recursive: true });
  fs.writeFileSync(path.join(out, "native-installation-UNAPPLIED.patch"), patch);
  fs.writeFileSync(path.join(out, "configuration-plan.json"), json({
    applied: false, nativeVersion, files: inventory, patchSHA256: hash(patch),
    sdkSourceCommit: "9138d3e2afbf16b51647e2f070f935a83f8a7aff",
    existingPackageLockChanged: false,
    lockfile: "Not generated/applied. Regenerate and review pnpm-lock.yaml in an allowed native dependency workflow before any build.",
    ios: "Unchanged Expo iOS settings; prepared RN config excludes this dependency from iOS autolinking. Native generated output unverified.",
    backup: "No existing XML or backup settings changed. Plugin refuses unspecified app-owned backup policy.",
    buildRisk: "Pinned upstream Android module requests AGP 9.2.1; Expo54/Gradle compatibility not compiled or established. Do not upgrade tooling blindly.",
    activation: "All source locks and partner sharing remain off; this patch does not enable tracking.",
  }));
  return inventory;
}
module.exports = { configurationPlan, unifiedPatch, prepare };
if (require.main === module) {
  const root = path.resolve(__dirname, "..");
  const out = process.argv[2];
  if (!out) throw new Error("Supply a review-output directory; app files are never modified");
  prepare(root, path.resolve(out));
}
