import { useSignInWithApple } from "@clerk/expo/apple";
import { useAuth } from "@clerk/expo";
import { useSignIn, useSignUp } from "@clerk/expo/legacy";
import * as AppleAuthentication from "expo-apple-authentication";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { T } from "@/constants/theme";
import { logAnalyticsEvent, prepareAuthenticationUsage } from "@/lib/analytics";
import { activateAppleSession, appleFailureMessage, appleIncompleteMessage, appleMissingProfile, type AppleFlowResult, type AppleProfileField } from "@/utils/iosAppleFlow";
import { withTimeout } from "@/utils/withTimeout";

type Props = {
  mode: "sign_in" | "sign_up"; disabled: boolean;
  onBusy: (value: boolean) => void; onError: (value: string | null) => void; onSuccess: (outcome?: "login" | "sign_up") => void;
};
export default function IOSAppleSignIn({ mode, disabled, onBusy, onError, onSuccess }: Props) {
  // The pinned SDK's dedicated hook uses the legacy token-capable resources,
  // generates a nonce, detects transferable verification, and preserves relay email.
  const { startAppleAuthenticationFlow } = useSignInWithApple();
  const { isLoaded } = useAuth();
  // The native hook uses these legacy resources internally, not useAuth's
  // readiness flag. It returns null without opening Apple if either is loading.
  const { isLoaded: signInLoaded } = useSignIn();
  const { isLoaded: signUpLoaded } = useSignUp();
  const ready = isLoaded && signInLoaded && signUpLoaded;
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<AppleFlowResult | null>(null);
  const [values, setValues] = useState<Partial<Record<AppleProfileField, string>>>({});
  const inFlight = useRef(false);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const missing = pending ? appleMissingProfile(pending) : null;
  async function run(completeProfile = false) {
    if (inFlight.current || disabled || !ready) return;
    inFlight.current = true; setBusy(true); onBusy(true); onError(null);
    let stage: "native" | "profile" | "activation" | "navigation" = "native";
    try {
      let result: AppleFlowResult;
      if (completeProfile && pending?.signUp?.update && missing) {
        stage = "profile";
        const profile: Partial<Record<AppleProfileField, string>> = {};
        for (const field of missing) {
          const value = values[field]?.trim();
          if (!value || value.length > 100) throw new Error("Incomplete profile");
          profile[field] = value;
        }
        const updated = await withTimeout(pending.signUp.update(profile), 20000) as AppleFlowResult["signUp"];
        const signUp = updated ?? pending.signUp;
        result = { ...pending, signUp, createdSessionId: signUp.createdSessionId ?? null };
      } else {
        if (mode === "sign_up") void logAnalyticsEvent("registration_attempt", { method: "apple" });
        if (!await AppleAuthentication.isAvailableAsync()) throw new Error("Apple unavailable");
        // Do not race/time out the native sheet: a late native result must not
        // create a second simultaneous Apple attempt when the user retries.
        result = await startAppleAuthenticationFlow();
      }
      if (!alive.current) return;
      const requirements = appleMissingProfile(result);
      if (requirements) { setPending(result); return; }
      if (!result.createdSessionId) {
        onError(appleIncompleteMessage(result));
        return;
      }
      const completeUsage = prepareAuthenticationUsage(result.createdSessionId);
      stage = "activation";
      const outcome = await activateAppleSession(result);
      // Activation can unmount the auth screen. Its consent/session-bound usage
      // handoff must not depend on whether UI callbacks are still safe to run.
      if (outcome) void completeUsage(outcome, "apple");
      if (!alive.current) return;
      if (!outcome) {
        onError("Apple returned an incomplete session. Try again or use email sign-in. Reference AP-SESSION.");
        return;
      }
      setPending(null); setValues({});
      stage = "navigation";
      onSuccess(outcome);
    } catch (error) {
      if (alive.current) {
        const message = appleFailureMessage(error, stage);
        if (message) onError(message);
      }
    } finally {
      inFlight.current = false;
      if (alive.current) { setBusy(false); onBusy(false); }
    }
  }
  return (
    <View>
      {missing ? (
        <View style={s.profile}>
          <Text style={s.text}>Finish your Apple account profile</Text>
          <Text style={s.text}>Apple may only share your name once. Enter the details required for your account.</Text>
          {missing.map(field => (
            <TextInput key={field} testID={`apple-profile-${field}`} accessibilityLabel={field}
              style={s.input} editable={!busy} value={values[field] ?? ""}
              autoCapitalize={field === "username" ? "none" : "words"}
              placeholder={field === "firstName" ? "First name" : field === "lastName" ? "Last name" : "Username"}
              placeholderTextColor={T.textMuted}
              onChangeText={value => setValues(previous => ({ ...previous, [field]: value }))} />
          ))}
          <TouchableOpacity accessibilityRole="button" testID="apple-profile-continue" disabled={busy || disabled}
            onPress={() => void run(true)} style={s.action}><Text style={s.text}>Continue with Apple</Text></TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" testID="apple-profile-cancel" disabled={busy}
            onPress={() => { setPending(null); setValues({}); onError(null); }} style={s.action}>
            <Text style={s.text}>Cancel · use another sign-in option</Text>
          </TouchableOpacity>
        </View>
      ) : busy || disabled || !ready ? <View style={s.loading}><ActivityIndicator color={T.text} /></View> : (
        <AppleAuthentication.AppleAuthenticationButton
          buttonType={mode === "sign_in" ? AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN : AppleAuthentication.AppleAuthenticationButtonType.SIGN_UP}
          buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
          cornerRadius={14} style={s.button} onPress={() => void run()} testID="ios-apple-sign-in" />
      )}
    </View>
  );
}
const s = StyleSheet.create({
  button: { height: 52, width: "100%", marginBottom: 12 },
  loading: { height: 52, justifyContent: "center", alignItems: "center" },
  profile: { gap: 10, marginBottom: 16 },
  text: { color: T.text, fontSize: 15 },
  input: { color: T.text, borderWidth: 1, borderColor: T.border, padding: 14, borderRadius: 10, fontSize: 16 },
  action: { minHeight: 48, padding: 14, borderRadius: 10, backgroundColor: T.surface },
});
