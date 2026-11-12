import React, { useState } from "react";
import { View, Text, Pressable, StyleSheet } from "react-native";
import * as Application from "expo-application";
import Constants from "expo-constants";
import { T } from "@/constants/theme";
import { nativeAnalyticsAvailable } from "@/lib/nativeAnalyticsAvailable";
import { measurementSourceDisabled, runMeasurementDiagnostics, type MeasurementCheck } from "@/lib/measurementDiagnostics";

/** Tester-facing, local-only. No admin credential, provider SDK or user data. */
export function MeasurementTestStatus() {
  const [checks, setChecks] = useState<MeasurementCheck[] | null>(null);
  const [busy, setBusy] = useState(false);
  const installed = nativeAnalyticsAvailable();
  const version = installed ? Application.nativeApplicationVersion : Constants.expoConfig?.version;
  const build = installed ? Application.nativeBuildVersion : null;
  async function run() {
    setBusy(true);
    try { setChecks(await runMeasurementDiagnostics()); }
    catch { setChecks([{ name: "Local diagnostic", status: "FAIL" }]); }
    finally { setBusy(false); }
  }
  return <View style={styles.panel} testID="measurement-test-status">
    <Text style={styles.title}>Measurement test status</Text>
    <Text style={styles.body}>{installed ? "Installed app" : "Preview configuration"}: {version ?? "Unavailable"} · build {build ?? "Unavailable"}</Text>
    <Text style={styles.title} testID="measurement-source-state">
      Ad events: {measurementSourceDisabled() ? "OFF — source locked" : "FAIL — source lock changed"}
    </Text>
    <Pressable accessibilityRole="button" accessibilityLabel="Run local measurement checks"
      testID="run-measurement-checks" disabled={busy} onPress={run} style={styles.button}>
      <Text style={styles.title}>{busy ? "Checking…" : "Run local checks"}</Text>
    </Pressable>
    {checks?.map(check => <Text key={check.name} style={styles.body}>{check.status} · {check.name}</Text>)}
    <Text style={styles.body}>Local JavaScript checks only. No SDK is started, no event is sent and no personal data is read. Native collection, network behavior and later-session delivery are not certified by a PASS here.</Text>
  </View>;
}
const styles = StyleSheet.create({
  panel: { borderTopWidth: 1, borderTopColor: T.border, marginTop: 16, paddingTop: 12, gap: 8 },
  title: { color: T.text, fontSize: 13, fontWeight: "600" },
  body: { color: T.textMuted, fontSize: 12, lineHeight: 18 },
  button: { alignSelf: "flex-start", padding: 10, borderWidth: 1, borderColor: T.border, borderRadius: 8 },
});
