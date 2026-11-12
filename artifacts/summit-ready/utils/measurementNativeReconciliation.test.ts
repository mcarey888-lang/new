import { createRequire } from "node:module";
import { describe, it, expect } from "vitest";
const require = createRequire(import.meta.url);
const backup = require("../plugins/withMeasurementBackupRules.js");
const af = require("../plugins/withAppsFlyerAndroid.js");
describe("app-owned Android config transforms, no native generation", () => {
  it("preserves eligible backup data while excluding SecureStore and AppsFlyer state", () => {
    const manifest = { manifest: { application: [{ $: { "android:allowBackup": "true" } }] } };
    backup.applyBackupPolicy(manifest);
    af.applyManifest(manifest);
    expect(manifest.manifest.application[0].$).toMatchObject({
      "android:allowBackup": "true",
      "android:fullBackupContent": "@xml/summitready_backup_rules",
      "android:dataExtractionRules": "@xml/summitready_data_extraction_rules",
    });
    expect(backup.backupXml).toContain('<exclude domain="sharedpref" path="SecureStore"/>');
    expect(backup.extractionXml.match(/path="appsflyer-data"/g)).toHaveLength(2);
    expect(backup.extractionXml).not.toContain('<include');
  });
  it("refuses unknown existing backup policy and removes all four unwanted permission merges", () => {
    expect(() => backup.applyBackupPolicy({ manifest: { application: [{ $: { "android:fullBackupContent": "@xml/other" } }] } })).toThrow();
    const manifest: any = { manifest: { application: [{ $: { "android:allowBackup": "false" } }] } };
    af.applyManifest(manifest);
    expect(manifest.manifest["uses-permission"].map((p: any) => p.$["android:name"])).toEqual([
      "com.samsung.android.mapsagent.permission.READ_APP_INFO",
      "com.google.android.gms.permission.AD_ID",
      "android.permission.ACCESS_ADSERVICES_AD_ID",
      "android.permission.ACCESS_ADSERVICES_ATTRIBUTION",
    ]);
    expect(manifest.manifest["uses-permission"].every((p: any) => p.$["tools:node"] === "remove")).toBe(true);
    expect(af.applyGradleProperties([])).toEqual([{ type: "property", key: "appsflyer.enable_purchase_connector", value: "false" }]);
  });
  it("iOS autolinking excludes AppsFlyer", () => {
    expect(require("../react-native.config.js").dependencies["react-native-appsflyer"].platforms.ios).toBeNull();
  });
});
