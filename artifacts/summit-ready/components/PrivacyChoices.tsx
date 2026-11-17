import React, { useEffect, useState } from "react";
import { useAuth } from "@clerk/expo";
import { View, Text, Switch, Pressable, StyleSheet, Platform } from "react-native";
import { T } from "@/constants/theme";
import { privacySnapshot, privacyLoaded, subscribePrivacy, savePrivacyChoice, initialiseNativePrivacy } from "@/lib/privacy";
import { MeasurementTestStatus } from "./MeasurementTestStatus";

/** Non-blocking: essential features remain available without making a choice. */
export function PrivacyChoices({ settings = false }: { settings?: boolean }) {
  const { userId } = useAuth();
  const [, refresh] = useState(0);
  const [analytics, setAnalytics] = useState(false);
  const [reddit, setReddit] = useState(false);
  const [openai, setOpenai] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => subscribePrivacy(() => refresh(n => n + 1)), []);
  useEffect(() => { initialiseNativePrivacy().catch(() => setError("Optional measurement is unavailable and remains off.")); }, []);
  const saved = privacySnapshot();
  useEffect(() => {
    setAnalytics(saved?.analytics ?? false);
    // Both partner purposes are account-scoped. Never inherit legacy grants.
    setReddit(saved?.redditAppsFlyer?.owner === userId && saved?.redditAppsFlyer?.allowed === true);
    // A legacy direct-CAPI grant is NOT consent to the new AppsFlyer SDK.
    setOpenai(saved?.appsFlyer?.owner === userId && saved?.appsFlyer?.allowed === true);
  }, [saved, userId]);
  if (!settings && (!privacyLoaded() || saved !== null)) return null;
  async function save(a: boolean, r: boolean, o = false) {
    setBusy(true); setError("");
    // AppsFlyer is the sole intended future route. Explicitly withdraw legacy
    // direct permission while keeping its source transmission lock unchanged.
    try { await savePrivacyChoice(a, false, false, userId ?? undefined, o, r); }
    catch { setError("Could not save this choice. Optional measurement is off; please try again."); }
    finally { setBusy(false); }
  }
  return <View style={styles.panel} accessibilityLabel="Privacy choices">
    <Text style={styles.title}>Your privacy choices</Text>
    <Text style={styles.body}>Sign-in, purchases, maps and hike recording work without optional measurement. No optional events are sent before your choice. You can change or withdraw it here in You → Account.</Text>
    <View style={styles.row}><Text style={styles.label}>Usage analytics (Firebase)</Text><Switch accessibilityLabel="Allow usage analytics" value={analytics} onValueChange={setAnalytics} /></View>
    {Platform.OS === "android" && <>
      <View style={styles.row}><Text style={styles.label}>Reddit ad measurement via AppsFlyer</Text><Switch disabled={!userId || busy} accessibilityLabel="Allow Reddit measurement via AppsFlyer" value={reddit} onValueChange={setReddit} /></View>
      <View style={styles.row}><Text style={styles.label}>ChatGPT ad measurement via AppsFlyer</Text><Switch disabled={!userId || busy} accessibilityLabel="Allow ChatGPT measurement via AppsFlyer" value={openai} onValueChange={setOpenai} /></View>
      <Text style={styles.body}>Choose Reddit and ChatGPT separately. Each choice allows measurement of that partner's attributed install, new registration and first paid subscription via AppsFlyer using app/device identifiers, IP and event times. No names, emails, GPS, fitness or coaching content. Advertising IDs stay disabled. Neither choice enables the other or Firebase. Old direct-reporting choices do not grant these permissions. Collection and sharing remain OFF pending verification; saving a choice does not activate them.</Text>
      <Text style={styles.body}>If enabled later, genuine payments may be measured while the app is closed. Withdrawing offline stops this app immediately; server reporting stops when your withdrawal reaches us. It cannot recall events already sent. Activity from before consent is not replayed.</Text>
    </>}
    <Text style={styles.body}>Usage analytics uses app-instance identifiers and aggregate navigation/action events. Google advertising signals remain disabled. Withdrawal stops future optional events; it cannot recall information already sent. No subscription or optional choice is required to record a hike.</Text>
    <View style={styles.row}>
      <Pressable disabled={busy} onPress={() => save(false, false)} style={styles.button}><Text style={styles.label}>Decline / withdraw all</Text></Pressable>
      <Pressable disabled={busy} onPress={() => save(analytics, Platform.OS === "android" && reddit, Platform.OS === "android" && openai)} style={styles.button}><Text style={styles.label}>Save choices</Text></Pressable>
    </View>
    {!!error && <Text style={styles.body} accessibilityRole="alert">{error}</Text>}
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
