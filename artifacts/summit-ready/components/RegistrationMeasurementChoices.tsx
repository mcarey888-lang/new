import React, { useEffect, useRef, useState } from "react";
import { Platform, Pressable, StyleSheet, Switch, Text, View } from "react-native";
import { T } from "@/constants/theme";
import { ControlledTrialControls } from "./ControlledTrialControls";
import { existingControlledTrial } from "../lib/controlledTrialRuntime";
import { privacyLoaded, privacySnapshot, saveUsagePrivacyChoice, subscribePrivacy } from "@/lib/privacy";
import {
  chooseRegistrationMeasurement, clearRegistrationMeasurement,
  registrationMeasurementSnapshot, subscribeRegistrationMeasurement,
} from "@/lib/registrationMeasurement";

/** Optional, inline and never an authentication gate. No account/provider calls. */
export function RegistrationMeasurementChoices({ busy = false }: { busy?: boolean }) {
  const [, refresh] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const [usage, setUsage] = useState(false);
  const [openai, setOpenai] = useState(false);
  const [reddit, setReddit] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  useEffect(() => subscribePrivacy(() => refresh(n => n + 1)), []);
  useEffect(() => subscribeRegistrationMeasurement(() => refresh(n => n + 1)), []);
  const saved = privacySnapshot();
  const draft = registrationMeasurementSnapshot();
  useEffect(() => { setUsage(saved?.analytics === true); }, [saved]);
  // Partner preparation is Android-only. Existing iOS privacy/auth is unchanged.
  if (Platform.OS !== "android") return null;
  const disabled = busy || saving || !privacyLoaded();
  const edit = (set: (value: boolean) => void, value: boolean) => {
    // Changing an armed choice withdraws it immediately, even before Save.
    clearRegistrationMeasurement();
    void existingControlledTrial()?.revoke("registration_choice_edited");
    set(value); setFeedback(""); setError("");
  };
  async function save(decline = false) {
    if (disabled || inFlight.current) return;
    inFlight.current = true;
    if (decline) void existingControlledTrial()?.revoke("declined");
    clearRegistrationMeasurement();
    setSaving(true); setError(""); setFeedback("");
    try {
      const analytics = decline ? false : usage;
      if (saved?.analytics !== analytics) await saveUsagePrivacyChoice(analytics);
      chooseRegistrationMeasurement(!decline && openai, !decline && reddit);
      if (decline) { setUsage(false); setOpenai(false); setReddit(false); }
      setFeedback("Choices saved for this visit. Advertising collection and sharing remain OFF.");
    } catch {
      clearRegistrationMeasurement();
      setError("Could not save these choices. No new partner permission was granted. You can still create a free account or sign in.");
    } finally { inFlight.current = false; setSaving(false); }
  }
  return <View style={s.panel} testID="registration-measurement">
    <ControlledTrialControls />
    <Text style={s.title}>Your account. Your choice.</Text>
    <Text style={s.body}>Explore is free. No card, trial or tracking required. Optional measurement never changes your access.</Text>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded }}
      testID="registration-measurement-expand" style={s.action} onPress={() => setExpanded(value => !value)}>
      <Text style={s.label}>{expanded ? "Hide measurement choices" : "Optional measurement choices"}</Text>
    </Pressable>
    {expanded && <>
      <Text style={s.body}>All advertising choices start off. Choose before creating an account if you want that partner to measure your new registration. Skipping this keeps new partner permissions off.</Text>
      <View style={s.row}><Text style={s.label}>Usage analytics · Firebase</Text>
        <Switch accessibilityLabel="Allow Firebase usage analytics before registration" disabled={disabled} value={usage}
          onValueChange={value => edit(setUsage, value)} /></View>
      <Text style={s.body}>App-instance identifiers and screen/action categories help us improve the app. No names, email, routes, location, fitness or coaching content. No earlier activity is replayed.</Text>
      <View style={s.row}><Text style={s.label}>ChatGPT ad measurement · AppsFlyer</Text>
        <Switch accessibilityLabel="Allow ChatGPT measurement before registration" disabled={disabled} value={openai}
          onValueChange={value => edit(setOpenai, value)} /></View>
      <View style={s.row}><Text style={s.label}>Reddit ad measurement · AppsFlyer</Text>
        <Switch accessibilityLabel="Allow Reddit measurement before registration" disabled={disabled} value={reddit}
          onValueChange={value => edit(setReddit, value)} /></View>
      <Text style={s.body}>Each partner choice separately allows its attributed install, new registration and first genuine paid subscription to be measured using app/device identifiers, IP and event times. Advertising IDs stay disabled. Neither partner grants the other or Firebase permission.</Text>
      <Text style={s.body}>Advertising collection and sharing are currently OFF. Saving does not activate them. Your partner choice applies only to the next account-creation attempt in this visit and expires after 30 minutes or closing the app. After cancellation, choose again. Existing logins do not become new registrations.</Text>
      <Text style={s.body}>Change or withdraw in You → Account. If enabled later, genuine payments may be measured while the app is closed. Offline withdrawal stops this app immediately; server reporting stops when it receives the withdrawal. Already sent events cannot be recalled.</Text>
      <View style={s.actions}>
        <Pressable accessibilityRole="button" testID="registration-measurement-decline" disabled={disabled}
          style={s.action} onPress={() => void save(true)}><Text style={s.label}>Decline all</Text></Pressable>
        <Pressable accessibilityRole="button" testID="registration-measurement-save" disabled={disabled}
          style={s.action} onPress={() => void save()}><Text style={s.label}>{saving ? "Saving…" : "Save choices"}</Text></Pressable>
      </View>
    </>}
    {!!feedback && <Text style={s.body} accessibilityLiveRegion="polite">{feedback}</Text>}
    {!!draft && <Text style={s.body} testID="registration-measurement-armed">Next account attempt: ChatGPT {draft.openai ? "allowed" : "off"} · Reddit {draft.reddit ? "allowed" : "off"}.</Text>}
    {!!error && <Text style={s.error} accessibilityRole="alert">{error}</Text>}
    <Text style={s.body}>Continue with Google, email or existing sign-in below—any choice is optional.</Text>
  </View>;
}
const s = StyleSheet.create({
  panel: { backgroundColor: T.surface, borderColor: T.border, borderWidth: 1, borderRadius: 14, padding: 16, gap: 10, marginBottom: 20 },
  title: { color: T.text, fontSize: 17, fontWeight: "600" },
  body: { color: T.textMuted, fontSize: 14, lineHeight: 21 },
  label: { color: T.text, fontSize: 14, lineHeight: 20, flexShrink: 1 },
  row: { flexDirection: "row", gap: 12, justifyContent: "space-between", alignItems: "center", minHeight: 48 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  action: { minHeight: 48, paddingHorizontal: 12, paddingVertical: 12, borderWidth: 1, borderColor: T.border, borderRadius: 10, justifyContent: "center" },
  error: { color: T.text, fontSize: 14, lineHeight: 21 },
});
