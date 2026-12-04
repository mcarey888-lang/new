import React, { useState } from "react";
import { View, Text, Pressable, StyleSheet, Platform } from "react-native";
import * as Application from "expo-application";
import Constants from "expo-constants";
import { T } from "@/constants/theme";
import { ControlledTrialControls } from "./ControlledTrialControls";
import { nativeAnalyticsAvailable } from "@/lib/nativeAnalyticsAvailable";
import { measurementSourceDisabled, runMeasurementDiagnostics, type MeasurementCheck } from "@/lib/measurementDiagnostics";
import { androidScreenDiagnostics, internalScreenDiagnosticsEnabled } from "../lib/androidScreenDiagnostics";
import { controlledMeasurementDiagnostics, controlledTestBuildEnabled,
  simulateControlledMeasurement } from "../lib/controlledMeasurementRuntime";

/** Tester-facing, local-only. No admin credential, provider SDK or user data. */
export function MeasurementTestStatus() {
  const [checks, setChecks] = useState<MeasurementCheck[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [screens, setScreens] = useState<ReturnType<typeof androidScreenDiagnostics> | null>(null);
  const [controlled, setControlled] = useState<ReturnType<typeof controlledMeasurementDiagnostics>>(null);
  const installed = nativeAnalyticsAvailable();
  const version = installed ? Application.nativeApplicationVersion : Constants.expoConfig?.version;
  const build = installed ? Application.nativeBuildVersion : null;
  async function run() {
    setBusy(true);
    try { setChecks(await runMeasurementDiagnostics()); }
    catch { setChecks([{ name: "Local diagnostic", status: "FAIL" }]); }
    finally {
      if (internalScreenDiagnosticsEnabled()) setScreens(androidScreenDiagnostics());
      if (controlledTestBuildEnabled(Platform.OS, installed)) {
        simulateControlledMeasurement();
        setControlled(controlledMeasurementDiagnostics());
      }
      setBusy(false);
    }
  }
  return <View style={styles.panel} testID="measurement-test-status">
    <ControlledTrialControls />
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
    {internalScreenDiagnosticsEnabled() && screens && <View testID="android-screen-diagnostics">
      <Text style={styles.title}>Firebase screen path · this process only</Text>
      <Text style={styles.body}>Focus intervals: {screens.focusIntervals} · attempted: {screens.attempted} · pending: {screens.pending}</Text>
      <Text style={styles.body}>Blocked: {screens.blocked} · failed: {screens.failed} · SDK invoked: {screens.sdkInvoked} · SDK resolved: {screens.sdkResolved}</Text>
      <Text style={styles.body}>Last block: {screens.lastBlock ?? "none"} · last failure stage: {screens.lastFailureStage ?? "none"}</Text>
      <Text style={styles.body}>Tap Run local checks to refresh. Zero attempts means this screen path was not reached, not a successful send. SDK resolution is NOT Firebase receipt. Counters contain no screen names or personal data and reset when the process closes. These checks send no test events.</Text>
    </View>}
    {controlledTestBuildEnabled(Platform.OS, installed) && <View testID="controlled-measurement-diagnostics">
      <Text style={styles.title}>Legacy eligibility simulation · NO TRANSMISSION</Text>
      <Text style={styles.body}>Enrollment: {controlled ? controlled.enrollmentCount : "not ready"} · simulated checks: {controlled?.simulatedChecks ?? 0} · eligible: {controlled?.simulatedEligible ?? 0} · blocked: {controlled?.simulatedBlocked ?? 0}</Text>
      <Text style={styles.body}>Last block: {controlled?.lastBlock ?? "not checked"} · this route’s actual SDK attempts: 0 · provider receipt: NOT TESTED.</Text>
      <Text style={styles.body}>These legacy counters simulate eligibility only. The separate owner-approved controls above report the functional trial status. Neither counter confirms provider receipt.</Text>
    </View>}
    <Text style={styles.body}>Run local checks performs JavaScript checks only: that button starts no SDK or event. A PASS does not certify native collection, network behavior or provider receipt.</Text>
  </View>;
}
const styles = StyleSheet.create({
  panel: { borderTopWidth: 1, borderTopColor: T.border, marginTop: 16, paddingTop: 12, gap: 8 },
  title: { color: T.text, fontSize: 13, fontWeight: "600" },
  body: { color: T.textMuted, fontSize: 12, lineHeight: 18 },
  button: { alignSelf: "flex-start", padding: 10, borderWidth: 1, borderColor: T.border, borderRadius: 8 },
});
