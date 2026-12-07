import React, { useEffect, useRef, useState } from "react";
import { useAuth } from "@clerk/expo";
import { View, Text, Switch, Pressable, StyleSheet, Platform, Modal, ScrollView } from "react-native";
import { T } from "@/constants/theme";
import { privacySnapshot, privacyLoaded, subscribePrivacy, savePrivacyChoice, initialiseNativePrivacy } from "@/lib/privacy";
import { MeasurementTestStatus } from "./MeasurementTestStatus";

/** Non-blocking: essential features remain available without making a choice. */
export function PrivacyChoices({ settings = false, compact = false }: { settings?: boolean; compact?: boolean }) {
  const { userId } = useAuth();
  const [, refresh] = useState(0);
  const [analytics, setAnalytics] = useState(false);
  const [reddit, setReddit] = useState(false);
  const [openai, setOpenai] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [busy, setBusy] = useState(false);
  const [details, setDetails] = useState(false);
  const inFlight = useRef(false);
  const currentOwner = useRef(userId);
  currentOwner.current = userId;
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => { setFeedback(""); setError(""); }, [userId]);
  useEffect(() => subscribePrivacy(() => refresh(n => n + 1)), []);
  useEffect(() => { initialiseNativePrivacy().catch(() => {
    if (alive.current) setError("Could not apply your analytics settings. Please save your choices again. Delivery status is unconfirmed.");
  }); }, []);
  const saved = privacySnapshot();
  useEffect(() => {
    setAnalytics(saved?.analytics ?? false);
    // Both partner purposes are account-scoped. Never inherit legacy grants.
    setReddit(saved?.redditAppsFlyer?.owner === userId && saved?.redditAppsFlyer?.allowed === true);
    // A legacy direct-CAPI grant is NOT consent to the new AppsFlyer SDK.
    setOpenai(saved?.appsFlyer?.owner === userId && saved?.appsFlyer?.allowed === true);
  }, [saved, userId]);
  if (!settings && (!privacyLoaded() || saved !== null)) return null;
  function edit(set: (value: boolean) => void, value: boolean) {
    set(value); setFeedback(""); setError("");
  }
  async function save(a: boolean, r: boolean, o = false) {
    if (inFlight.current || !privacyLoaded()) return;
    inFlight.current = true;
    const owner = userId;
    setBusy(true); setError(""); setFeedback("");
    // AppsFlyer is the sole intended future route. Explicitly withdraw legacy
    // direct permission while keeping its source transmission lock unchanged.
    try {
      await savePrivacyChoice(a, false, false, owner ?? undefined, o, r);
      if (alive.current && currentOwner.current === owner) {
        setFeedback(a ? "Choices saved. Usage analytics allowed for future activity. Advertising sharing remains OFF."
          : "Choices saved. Usage analytics is OFF. Advertising sharing remains OFF.");
      }
    }
    catch {
      if (alive.current && currentOwner.current === owner)
        setError("Could not save or apply this choice. Optional app event logging is blocked; please retry. Analytics delivery status is unconfirmed.");
    }
    finally { inFlight.current = false; if (alive.current) setBusy(false); }
  }
  // The first-launch prompt must not consume most of a small screen. No
  // optional purpose is granted by continuing/dismissing. Full existing
  // independent choices and disclosures stay accessible in this scrollable
  // sheet and in Account settings; their save/auth behavior is unchanged.
  if (compact && !settings) return <View style={[styles.panel, { margin: 8, padding: 12, flexShrink: 0 }]} accessibilityLabel="Optional privacy choices">
    <Text style={styles.title}>You're in control</Text>
    <Text style={styles.body}>Optional analytics is off until you choose. Sign-in and free recording work either way.</Text>
    <View style={styles.row}>
      <Pressable accessibilityRole="button" testID="privacy-not-now" disabled={busy || !privacyLoaded()}
        style={[styles.button, { minHeight: 44, justifyContent: "center" }]} onPress={() => void save(false, false)}>
        <Text style={styles.label}>Not now</Text>
      </Pressable>
      <Pressable accessibilityRole="button" testID="privacy-open-details" style={[styles.button, { minHeight: 44, justifyContent: "center" }]}
        onPress={() => setDetails(true)}><Text style={styles.label}>Privacy choices</Text></Pressable>
    </View>
    {!!error && <Text accessibilityRole="alert" style={styles.body}>{error}</Text>}
    <Modal visible={details} transparent animationType="slide" onRequestClose={() => setDetails(false)}>
      <View style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.65)" }}>
        <View style={{ maxHeight: "85%", backgroundColor: T.bg, borderTopLeftRadius: 16, borderTopRightRadius: 16, paddingBottom: 34 }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Close privacy choices without changing permission"
            onPress={() => setDetails(false)} style={{ minHeight: 48, justifyContent: "center", paddingHorizontal: 20 }}>
            <Text style={styles.label}>Close</Text>
          </Pressable>
          <ScrollView keyboardShouldPersistTaps="handled"><PrivacyChoices /></ScrollView>
        </View>
      </View>
    </Modal>
  </View>;
  return <View style={styles.panel} accessibilityLabel="Privacy choices">
    <Text style={styles.title}>Your privacy choices</Text>
    <Text style={styles.body}>Sign-in, purchases, maps and hike recording work without optional measurement. No optional events are sent before your choice. You can change or withdraw it here in You → Account.</Text>
    <View style={styles.row}><Text style={styles.label}>Usage analytics (Firebase)</Text><Switch disabled={busy || !privacyLoaded()} accessibilityLabel="Allow usage analytics" value={analytics} onValueChange={value => edit(setAnalytics, value)} /></View>
    {Platform.OS === "android" && <>
      <View style={styles.row}><Text style={styles.label}>Reddit ad measurement via AppsFlyer</Text><Switch disabled={!userId || busy || !privacyLoaded()} accessibilityLabel="Allow Reddit measurement via AppsFlyer" value={reddit} onValueChange={value => edit(setReddit, value)} /></View>
      <View style={styles.row}><Text style={styles.label}>ChatGPT ad measurement via AppsFlyer</Text><Switch disabled={!userId || busy || !privacyLoaded()} accessibilityLabel="Allow ChatGPT measurement via AppsFlyer" value={openai} onValueChange={value => edit(setOpenai, value)} /></View>
      <Text style={styles.body}>Choose Reddit and ChatGPT separately. Each choice allows measurement of that partner's attributed install, new registration and first paid subscription via AppsFlyer using app/device identifiers, IP and event times. No names, emails, GPS, fitness or coaching content. Advertising IDs stay disabled. Neither choice enables the other or Firebase. Old direct-reporting choices do not grant these permissions. Collection and sharing remain OFF pending verification; saving a choice does not activate them.</Text>
      <Text style={styles.body}>If enabled later, genuine payments may be measured while the app is closed. Withdrawing offline stops this app immediately; server reporting stops when your withdrawal reaches us. It cannot recall events already sent. Activity from before consent is not replayed.</Text>
    </>}
    <Text style={styles.body}>Usage analytics uses app-instance identifiers and aggregate navigation/action events. Google advertising signals remain disabled. Withdrawal stops future optional events; it cannot recall information already sent. No subscription or optional choice is required to record a hike.</Text>
    <View style={styles.row}>
      <Pressable accessibilityRole="button" testID="privacy-withdraw" disabled={busy || !privacyLoaded()} onPress={() => save(false, false)} style={styles.button}><Text style={styles.label}>Decline / withdraw all</Text></Pressable>
      <Pressable accessibilityRole="button" testID="privacy-save" disabled={busy || !privacyLoaded()} onPress={() => save(analytics, Platform.OS === "android" && reddit, Platform.OS === "android" && openai)} style={styles.button}><Text style={styles.label}>{busy ? "Saving…" : "Save choices"}</Text></Pressable>
    </View>
    {!!feedback && <Text style={styles.body} testID="privacy-save-feedback" accessibilityLiveRegion="polite">{feedback}</Text>}
    {!!error && <Text style={styles.body} testID="privacy-save-error" accessibilityRole="alert">{error}</Text>}
    <Text style={styles.body}>A saved choice does not confirm that Firebase received an event. Preview apps do not send native usage analytics. Only activity after consent is eligible.</Text>
    {settings && Platform.OS === "android" && <MeasurementTestStatus />}
  </View>;
}
const styles = StyleSheet.create({
  panel: { padding: 16, backgroundColor: T.surface, borderColor: T.border, borderWidth: 1, borderRadius: 12, margin: 12 },
  title: { color: T.text, fontSize: 17, fontWeight: "600", marginBottom: 8 },
  body: { color: T.textMuted, fontSize: 12, lineHeight: 18 },
  label: { color: T.text, fontSize: 13, flexShrink: 1 },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, marginVertical: 10 },
  button: { padding: 10, borderWidth: 1, borderColor: T.border, borderRadius: 8, flexShrink: 1 },
});
