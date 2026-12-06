import { describe, expect, it } from "vitest";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const plugin = require("../plugins/withAppsFlyerAndroid.js");
const { configurationPlan } = require("../scripts/prepare-appsflyer-native.cjs");
const clone = (x: any) => JSON.parse(JSON.stringify(x));
const manifest = () => ({ manifest: { $: {}, application: [{ $: {
  "android:allowBackup": "true", "android:fullBackupContent": "@xml/app_secure_backup",
  "android:dataExtractionRules": "@xml/app_secure_extraction", "tools:replace": "android:theme",
} }], "uses-permission": [{ $: { "android:name": "android.permission.ACCESS_FINE_LOCATION" } },
  { $: { "android:name": "com.google.android.gms.permission.AD_ID" } }] } });
describe("inert Android-only installation/configuration preparation", () => {
  it("preserves original iOS, identities, secure-store options, permissions and every existing plugin", () => {
    const app = JSON.parse(readFileSync(new URL("../app.json", import.meta.url), "utf8"));
    const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
    const originalApp = clone(app), originalPkg = clone(pkg);
    // The reviewed overlay is already registered in today's source. The
    // unapplied preparation tool must reject applying it twice.
    expect(() => configurationPlan(pkg, app)).toThrow("Review existing AppsFlyer plugin configuration");
    const fresh = clone(app);
    fresh.expo.plugins = fresh.expo.plugins.filter((entry: unknown) => entry !== "./plugins/withAppsFlyerAndroid.js");
    const plan = configurationPlan(pkg, fresh);
    expect(app).toEqual(originalApp); expect(pkg).toEqual(originalPkg);
    expect(plan.afterApp.expo.ios).toEqual(app.expo.ios);
    expect(plan.afterApp.expo.android).toEqual(app.expo.android);
    expect(plan.afterApp.expo.plugins.slice(1)).toEqual(fresh.expo.plugins);
    expect(plan.afterApp.expo.plugins[0]).toBe("./plugins/withAppsFlyerAndroid.js");
    const context: any = { module: { exports: {} } };
    // Execute only the tiny generated CJS settings, not a native module.
    new Function("module", plan.reactNativeConfig)(context.module);
    expect(context.module.exports).toEqual({
      dependencies: { "react-native-appsflyer": { platforms: { ios: null } } },
    });
    expect(JSON.stringify(plan.afterApp)).not.toContain("preferAppsFlyerBackupRules");
  });
  it("does not register the vendor iOS plugin, alter backup XML, or enable PurchaseConnector", () => {
    const source = manifest(), original = clone(source);
    const output = plugin.applyManifest(source);
    const attrs = output.manifest.application[0].$;
    for (const key of ["android:allowBackup", "android:fullBackupContent", "android:dataExtractionRules"])
      expect(attrs[key]).toBe(original.manifest.application[0].$[key]);
    expect(attrs["tools:replace"]).toContain("android:theme");
    const permissions = output.manifest["uses-permission"];
    expect(permissions.find((p: any) => p.$["android:name"] === "android.permission.ACCESS_FINE_LOCATION")).toBeDefined();
    expect(permissions.filter((p: any) => p.$["tools:node"] === "remove")
      .map((p: any) => p.$["android:name"]).sort()).toEqual([
      "android.permission.ACCESS_ADSERVICES_AD_ID",
      "android.permission.ACCESS_ADSERVICES_ATTRIBUTION",
      "com.google.android.gms.permission.AD_ID",
      "com.samsung.android.mapsagent.permission.READ_APP_INFO",
    ]);
    const gradle = plugin.applyGradleProperties([{ type: "property", key: "appsflyer.enable_purchase_connector", value: "true" },
      { type: "property", key: "other", value: "kept" }]);
    expect(gradle).toEqual([{ type: "property", key: "other", value: "kept" },
      { type: "property", key: "appsflyer.enable_purchase_connector", value: "false" }]);
  });
  it("is idempotent and preserves explicit disabled backup without inventing XML", () => {
    const source = { manifest: { application: [{ $: { "android:allowBackup": "false" } }] } };
    const once = plugin.applyManifest(source);
    expect(plugin.applyManifest(clone(once))).toEqual(once);
    expect(once.manifest.application[0].$).not.toHaveProperty("android:fullBackupContent");
  });
  it.each(["missing-backup", "wrong-namespace", "multiple-applications"])("refuses %s instead of weakening backup or permissions", mode => {
    const m: any = manifest();
    if (mode === "missing-backup") delete m.manifest.application[0].$["android:dataExtractionRules"];
    if (mode === "wrong-namespace") m.manifest.$["xmlns:tools"] = "wrong";
    if (mode === "multiple-applications") m.manifest.application.push({ $: {} });
    expect(() => plugin.applyManifest(m)).toThrow();
  });
  it("registers only Android Expo mods, preserving the iOS configuration object", () => {
    const ios = { bundleIdentifier: "uk.summitready.app", arbitrary: { preserved: true } };
    const config = plugin({ name: "synthetic", slug: "synthetic", ios });
    expect(config.ios).toBe(ios);
    expect(config.mods.ios).toBeUndefined();
    expect(Object.keys(config.mods.android).sort()).toEqual(["gradleProperties", "manifest"]);
  });
  it("refuses existing native/autolinking setup instead of overwriting owner changes", () => {
    const app = { expo: { android: { package: "uk.summitready.app" },
      ios: { bundleIdentifier: "uk.summitready.app" }, newArchEnabled: true } };
    expect(() => configurationPlan({}, app, "existing config")).toThrow();
    expect(() => configurationPlan({ dependencies: { "react-native-appsflyer": "old" } }, app)).toThrow();
    expect(() => configurationPlan({}, { expo: { ...app.expo, newArchEnabled: false } })).toThrow();
  });
});
