// Inert until the separate reviewed app.json patch registers this plugin.
// Deliberately do NOT invoke the vendor plugin: it also mutates iOS AppDelegate.
const blocked = [
  "com.samsung.android.mapsagent.permission.READ_APP_INFO",
  "com.google.android.gms.permission.AD_ID",
  "android.permission.ACCESS_ADSERVICES_AD_ID",
  "android.permission.ACCESS_ADSERVICES_ATTRIBUTION",
];
function applyManifest(manifest) {
  const root = manifest.manifest;
  if (!root || root.application?.length !== 1) throw new Error("One Android application is required");
  root.$ ??= {};
  if (root.$["xmlns:tools"] && root.$["xmlns:tools"] !== "http://schemas.android.com/tools")
    throw new Error("Conflicting Android tools namespace");
  const app = root.application[0].$;
  if (!app) throw new Error("Explicit application backup configuration is required");
  // Do not invent/replace backup XML or sacrifice SecureStore exclusions.
  if (app["android:allowBackup"] !== "false" &&
      (!app["android:fullBackupContent"] || !app["android:dataExtractionRules"]))
    throw new Error("Preserve explicit app-owned backup rules before linking AppsFlyer");
  root.$["xmlns:tools"] = "http://schemas.android.com/tools";
  root["uses-permission"] = (root["uses-permission"] ?? [])
    .filter(p => !blocked.includes(p.$?.["android:name"]));
  for (const name of blocked) root["uses-permission"].push({
    $: { "android:name": name, "tools:node": "remove" },
  });
  const replace = new Set((app["tools:replace"] ?? "").split(",").map(s => s.trim()).filter(Boolean));
  for (const name of ["android:allowBackup", "android:fullBackupContent", "android:dataExtractionRules"])
    if (app[name] !== undefined) replace.add(name);
  if (replace.size) app["tools:replace"] = [...replace].join(",");
  return manifest;
}
function applyGradleProperties(properties) {
  const key = "appsflyer.enable_purchase_connector";
  const result = properties.filter(p => p.type !== "property" || p.key !== key);
  result.push({ type: "property", key, value: "false" });
  return result;
}
function withAppsFlyerAndroid(config) {
  const { withAndroidManifest, withGradleProperties } = require("expo/config-plugins");
  config = withAndroidManifest(config, mod => {
    mod.modResults = applyManifest(mod.modResults); return mod;
  });
  return withGradleProperties(config, mod => {
    mod.modResults = applyGradleProperties(mod.modResults); return mod;
  });
}
module.exports = withAppsFlyerAndroid;
module.exports.applyManifest = applyManifest;
module.exports.applyGradleProperties = applyGradleProperties;
