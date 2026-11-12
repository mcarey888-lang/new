// Android-only backup policy for the reviewed build96 baseline, which had no rules.
// Keep all other eligible backup data; omit only non-restorable credentials and
// installation-specific measurement state. Unknown existing policies need review.
const fs = require('node:fs');
const path = require('node:path');
const backupName = 'summitready_backup_rules';
const extractionName = 'summitready_data_extraction_rules';
const exclusions = ['SecureStore', 'appsflyer-data'];
const excludeXml = indent => exclusions.map(name => `${indent}<exclude domain="sharedpref" path="${name}"/>`).join('\n');
const backupXml = `<?xml version="1.0" encoding="utf-8"?>\n<full-backup-content>\n${excludeXml('  ')}\n</full-backup-content>\n`;
const extractionXml = `<?xml version="1.0" encoding="utf-8"?>\n<data-extraction-rules>\n  <cloud-backup>\n${excludeXml('    ')}\n  </cloud-backup>\n  <device-transfer>\n${excludeXml('    ')}\n  </device-transfer>\n</data-extraction-rules>\n`;
function applyBackupPolicy(manifest) {
  if (manifest.manifest?.application?.length !== 1) throw new Error('Expected one Android application');
  const app = manifest.manifest.application[0].$;
  if (!app) throw new Error('Missing application attributes');
  const entries = [['android:fullBackupContent', backupName], ['android:dataExtractionRules', extractionName]];
  for (const [attribute, name] of entries) {
    if (app[attribute] !== undefined && app[attribute] !== `@xml/${name}`)
      throw new Error(`Review existing ${attribute} policy before modifying backup rules`);
  }
  for (const [attribute, name] of entries) app[attribute] = `@xml/${name}`;
  return manifest;
}
function withMeasurementBackupRules(config) {
  const { withAndroidManifest } = require('expo/config-plugins');
  return withAndroidManifest(config, mod => {
    mod.modResults = applyBackupPolicy(mod.modResults);
    const xmlDir = path.join(mod.modRequest.platformProjectRoot, 'app/src/main/res/xml');
    fs.mkdirSync(xmlDir, { recursive: true });
    fs.writeFileSync(path.join(xmlDir, `${backupName}.xml`), backupXml);
    fs.writeFileSync(path.join(xmlDir, `${extractionName}.xml`), extractionXml);
    return mod;
  });
}
module.exports = withMeasurementBackupRules;
module.exports.applyBackupPolicy = applyBackupPolicy;
module.exports.backupXml = backupXml;
module.exports.extractionXml = extractionXml;
