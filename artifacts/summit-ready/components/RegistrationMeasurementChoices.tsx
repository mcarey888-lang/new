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

/** Compact, optional privacy/measurement disclosure — never an authentication gate.
 *  All optional analytics & advertising choices start OFF and require explicit opt-in. */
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

  return (
    <View style={s.wrap} testID="registration-measurement">
      <ControlledTrialControls />
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        testID="registration-measurement-expand"
        style={s.trigger}
        onPress={() => setExpanded(value => !value)}
      >
        <Text style={s.triggerText}>
          {expanded ? "Hide privacy choices" : "Privacy choices (optional · off by default)"}
        </Text>
      </Pressable>

      {expanded && (
        <View style={s.panel}>
          <Text style={s.body}>
            Explore is free. No card, trial or tracking required. All analytics and ad choices start off and never affect access.
          </Text>
          <View style={s.row}>
            <Text style={s.label}>Usage analytics · Firebase</Text>
            <Switch
              accessibilityLabel="Allow Firebase usage analytics before registration"
              disabled={disabled}
              value={usage}
              onValueChange={value => edit(setUsage, value)}
            />
          </View>
          <Text style={s.caption}>
            App-instance IDs and screen/action categories help improve the app. No names, email, routes, location or fitness content.
          </Text>
          <View style={s.row}>
            <Text style={s.label}>ChatGPT ad measurement · AppsFlyer</Text>
            <Switch
              accessibilityLabel="Allow ChatGPT measurement before registration"
              disabled={disabled}
              value={openai}
              onValueChange={value => edit(setOpenai, value)}
            />
          </View>
          <View style={s.row}>
            <Text style={s.label}>Reddit ad measurement · AppsFlyer</Text>
            <Switch
              accessibilityLabel="Allow Reddit measurement before registration"
              disabled={disabled}
              value={reddit}
              onValueChange={value => edit(setReddit, value)}
            />
          </View>
          <Text style={s.caption}>
            Partner choices apply only to the next new account attempt in this visit (expires in 30 min or on close). Advertising IDs stay disabled. Change anytime in You → Account.
          </Text>
          <View style={s.actions}>
            <Pressable
              accessibilityRole="button"
              testID="registration-measurement-decline"
              disabled={disabled}
              style={s.action}
              onPress={() => void save(true)}
            >
              <Text style={s.label}>Decline all</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              testID="registration-measurement-save"
              disabled={disabled}
              style={s.action}
              onPress={() => void save()}
            >
              <Text style={s.label}>{saving ? "Saving…" : "Save choices"}</Text>
            </Pressable>
          </View>
        </View>
      )}
      {!!feedback && <Text style={s.caption} accessibilityLiveRegion="polite">{feedback}</Text>}
      {!!draft && (
        <Text style={s.caption} testID="registration-measurement-armed">
          Next account attempt: ChatGPT {draft.openai ? "allowed" : "off"} · Reddit {draft.reddit ? "allowed" : "off"}.
        </Text>
      )}
      {!!error && <Text style={s.error} accessibilityRole="alert">{error}</Text>}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { gap: 8, marginTop: 4 },
  trigger: {
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 8,
  },
  triggerText: {
    color: "rgba(255,255,255,0.68)",
    fontSize: 12.5,
    fontFamily: "Inter_500Medium",
    textDecorationLine: "underline",
  },
  panel: {
    backgroundColor: "rgba(15,29,48,0.88)",
    borderColor: "rgba(255,255,255,0.10)",
    borderWidth: 1,
    borderRadius: 14,
    padding: 14,
    gap: 10,
  },
  body: { color: "rgba(255,255,255,0.74)", fontSize: 12.5, lineHeight: 18 },
  caption: { color: "rgba(255,255,255,0.56)", fontSize: 11.5, lineHeight: 16, textAlign: "center" },
  label: { color: T.text, fontSize: 13.5, lineHeight: 19, flexShrink: 1 },
  row: { flexDirection: "row", gap: 12, justifyContent: "space-between", alignItems: "center", minHeight: 44 },
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 2 },
  action: {
    flex: 1,
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.16)",
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  error: { color: T.text, fontSize: 12.5, lineHeight: 18, textAlign: "center" },
});
