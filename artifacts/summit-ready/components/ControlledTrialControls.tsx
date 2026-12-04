import React, { useEffect, useState } from "react";
import { View, Text, Pressable, Switch, StyleSheet } from "react-native";
import { T } from "@/constants/theme";
import { controlledTrialEnabled, getControlledTrial } from "../lib/controlledTrialRuntime";
import { clearRegistrationMeasurement } from "../lib/registrationMeasurement";

/** Visible only with BOTH internal Android selectors. Pairing does not approve
 * the device; the trusted operator must approve its displayed commitment.
 * No provider credential, email or enrollment secret is accepted or displayed.
 */
export function ControlledTrialControls() {
  const [trial] = useState(() => controlledTrialEnabled() ? getControlledTrial() : null);
  const [, refresh] = useState(0);
  const [openai, setOpenai] = useState(trial?.snapshot().choices.openai ?? false);
  const [reddit, setReddit] = useState(trial?.snapshot().choices.reddit ?? false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => trial?.subscribe(() => refresh(n => n + 1)), [trial]);
  if (!trial) return null;
  const state = trial.snapshot();
  async function run(work: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true); setError("");
    try { await work(); } catch { setError("Test action failed. No receipt is confirmed. Free sign-up is still available."); }
    finally { setBusy(false); }
  }
  const edit = (partner: "openai" | "reddit", value: boolean) => {
    clearRegistrationMeasurement();
    if (state.enrolled) void trial.revoke("choice_edited_reenroll_required");
    if (partner === "openai") setOpenai(value); else setReddit(value);
  };
  return <View style={s.panel} testID="controlled-trial-controls">
    <Text style={s.title}>Owner-approved Android test</Text>
    <Text style={s.body}>Optional. Public ad sharing stays OFF. These separate test-only choices expire within one hour and do not grant ongoing advertising permission. Owner approval is required for this device/build. Never enter keys or real payment details here.</Text>
    <Text style={s.body} accessibilityLiveRegion="polite">Status: {state.status}</Text>
    {!state.commitment && <Pressable style={s.button} disabled={busy} accessibilityRole="button"
      testID="trial-pair" onPress={() => run(() => trial.prepare())}>
      <Text style={s.title}>Prepare this test device</Text>
    </Pressable>}
    {state.commitment && <>
      <Text style={s.body}>Give only this device commitment to your trusted operator. It is not an approval or attribution ID:</Text>
      <Text selectable style={s.commitment} testID="trial-commitment">{state.commitment}</Text>
      <Text style={s.body}>Choose partners before requesting approval. Editing an enrolled choice stops that enrollment.</Text>
      <View style={s.row}><Text style={s.body}>ChatGPT test measurement</Text>
        <Switch accessibilityLabel="ChatGPT test measurement" value={openai} disabled={busy}
          onValueChange={v => edit("openai", v)} /></View>
      <View style={s.row}><Text style={s.body}>Reddit test measurement</Text>
        <Switch accessibilityLabel="Reddit test measurement" value={reddit} disabled={busy}
          onValueChange={v => edit("reddit", v)} /></View>
      <Pressable style={s.button} disabled={busy} accessibilityRole="button" testID="trial-approval"
        onPress={() => run(() => trial.check())}><Text style={s.title}>Check owner approval</Text></Pressable>
      {state.enrolled && state.sdkResolved === 0 && <Pressable style={s.button} disabled={busy} accessibilityRole="button"
        testID="trial-start" onPress={() => run(async () => {
          // Never turn temporary test consent into a permanent/public grant.
          // The server binds this trial to the actual successful session and
          // checks account creation time. Firebase remains independent.
          clearRegistrationMeasurement();
          await trial.choose({ openai, reddit });
          await trial.start();
        })}><Text style={s.title}>Save test choices and start approved test</Text></Pressable>}
      <Pressable style={s.button} disabled={busy} accessibilityRole="button" testID="trial-withdraw"
        onPress={() => run(async () => { clearRegistrationMeasurement(); await trial.revoke(); })}>
        <Text style={s.title}>Withdraw and stop test</Text></Pressable>
    </>}
    <Text style={s.body}>SDK start attempted: {state.sdkAttempts} · resolved: {state.sdkResolved}</Text>
    <Text style={s.body}>Handoff: {state.handoff}. Provider receipt: NOT VERIFIED. Test purchases never count as genuine subscribers or revenue.</Text>
    {!!error && <Text style={s.body} accessibilityLiveRegion="polite">{error}</Text>}
  </View>;
}
const s = StyleSheet.create({
  panel: { borderTopWidth: 1, borderTopColor: T.border, paddingTop: 12, marginTop: 12, gap: 10 },
  title: { color: T.text, fontSize: 14, fontWeight: "600" },
  body: { color: T.textMuted, fontSize: 13, lineHeight: 19, flexShrink: 1 },
  commitment: { color: T.text, fontSize: 12, lineHeight: 18 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  button: { minHeight: 48, justifyContent: "center", padding: 12,
    borderWidth: 1, borderColor: T.border, borderRadius: 8 },
});
