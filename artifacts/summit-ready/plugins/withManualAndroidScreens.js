const { withAndroidManifest } = require("expo/config-plugins");

// React Native routes own named screen_view calls. The Firebase library defaults
// Activity-level automatic screen reporting to true, adding a second producer.
// Android only; no changes to iOS analytics or consent/collection defaults.
function applyManualAndroidScreens(manifest) {
  const app = manifest.application?.[0];
  if (!app) throw new Error("Android application manifest missing");
  const name = "google_analytics_automatic_screen_reporting_enabled";
  app["meta-data"] = (app["meta-data"] ?? []).filter(item => item.$?.["android:name"] !== name);
  app["meta-data"].push({ $: { "android:name": name, "android:value": "false", "tools:replace": "android:value" } });
  manifest.$ ??= {};
  manifest.$["xmlns:tools"] = "http://schemas.android.com/tools";
  return manifest;
}
module.exports = config => withAndroidManifest(config, mod => {
  applyManualAndroidScreens(mod.modResults.manifest);
  return mod;
});
module.exports.applyManualAndroidScreens = applyManualAndroidScreens;
