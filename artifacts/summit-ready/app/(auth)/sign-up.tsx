import { useAuth, useSignIn, useSignUp, useSSO } from "@clerk/expo";
import * as AppleAuthentication from "expo-apple-authentication";
import IOSAppleSignIn from "@/components/IOSAppleSignIn";
import * as ExpoLinking from "expo-linking";
import { LinearGradient } from "expo-linear-gradient";
import { router } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { Eye, EyeOff } from "lucide-react-native";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { authUnavailableMessage } from "@/utils/authAvailability";
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { T } from "@/constants/theme";
import { withTimeout } from "@/utils/withTimeout";
import { usePaywallAuthReturn } from "@/utils/paywallAuthReturn";
import { useSummitSignupBack } from "@/utils/useSummitSignupBack";
import { PendingSummitNotice } from "@/components/legacy/PendingSummitNotice";
import { logAnalyticsEvent, prepareAuthenticationUsage, useScreenView } from "@/lib/analytics";
import { completedSSOOutcome } from "@/utils/socialAuthOutcome";
import { prepareRegistrationMeasurement } from "@/lib/registrationMeasurement";
import { RegistrationMeasurementChoices } from "@/components/RegistrationMeasurementChoices";
import { clearRegistrationMeasurement } from "@/lib/registrationMeasurement";
import { pendingEmailVerification } from "@/utils/signupRecovery";

WebBrowser.maybeCompleteAuthSession();

type ClerkErrorLike = {
  longMessage?: string;
  message?: string;
  errors?: Array<{ longMessage?: string; message?: string }>;
};

function getClerkErrorMessage(error: ClerkErrorLike | null | undefined, fallback: string): string {
  return error?.errors?.[0]?.longMessage
    ?? error?.errors?.[0]?.message
    ?? error?.longMessage
    ?? error?.message
    ?? fallback;
}

export default function SignUpScreen() {
  /* When this screen opened. The only evidence available for telling a
     slow sign-in service from an unreachable one, which is why the
     message below is chosen from it rather than asserted. */
  const openedAtRef = useRef(Date.now());
  useScreenView("sign_up");
  const { authParams, finishAuthentication, signupSubtitle } = usePaywallAuthReturn();
  const summitBack = useSummitSignupBack();
  const insets = useSafeAreaInsets();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { signIn } = useSignIn() as any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { signUp } = useSignUp() as any;
  const { isLoaded: clerkLoaded } = useAuth();
  const { startSSOFlow } = useSSO();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [verifyCode, setVerifyCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [signUpPhase, setSignUpPhase] = useState<"security" | "email" | null>(null);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [appleLoading, setAppleLoading] = useState(false);
  const [needsVerification, setNeedsVerification] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const registrationAttempt = useRef<ReturnType<typeof prepareRegistrationMeasurement> | null>(null);
  const [resending, setResending] = useState(false);
  const [verificationMessage, setVerificationMessage] = useState<string | null>(null);
  const emailInFlight = useRef(false);
  const recoveredAttempt = useRef(false);
  useEffect(() => {
    if (!clerkLoaded || typeof signUp?.create !== "function" || recoveredAttempt.current) return;
    recoveredAttempt.current = true;
    const pendingEmail = pendingEmailVerification(signUp);
    if (pendingEmail) {
      setEmail(pendingEmail); setNeedsVerification(true);
      setVerificationMessage("Continue your email verification. You can request a new code below.");
      // A restarted attempt has no pre-registration partner permission ticket.
      registrationAttempt.current = null;
    }
  }, [clerkLoaded, signUp]);

  function changeEmail() {
    if (loading || resending) return;
    if (typeof signUp?.reset !== "function") {
      setError("Your email could not be changed yet. Go back and reopen Create account.");
      return;
    }
    // SDK reset is local-only, not account deletion/sign-out. Email remains
    // editable; passwords/codes and one-shot advertising choices are cleared.
    signUp.reset();
    clearRegistrationMeasurement();
    registrationAttempt.current = null;
    setPassword(""); setVerifyCode(""); setNeedsVerification(false);
    setError(null); setVerificationMessage(null);
  }

  async function resendCode() {
    if (loading || resending || emailInFlight.current) return;
    emailInFlight.current = true;
    setResending(true); setError(null); setVerificationMessage(null);
    try {
      const { error: resendErr } = await withTimeout(signUp.verifications.sendEmailCode(), 20000) as any;
      if (resendErr) {
        setError(getClerkErrorMessage(resendErr, "Could not resend code — please try again."));
        return;
      }
      setVerificationMessage("A new code has been sent. Check your inbox and spam folder.");
    } catch {
      setError("Could not resend code. Check your connection and try again.");
    } finally { emailInFlight.current = false; setResending(false); }
  }

  useEffect(() => {
    if (Platform.OS !== "android") return;
    void WebBrowser.warmUpAsync();
    return () => { void WebBrowser.coolDownAsync(); };
  }, []);

  async function handleSignUp() {
    if (emailInFlight.current) return;
    if (!clerkLoaded || typeof signUp?.create !== "function") {
      setError(authUnavailableMessage(Date.now() - openedAtRef.current));
      return;
    }
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email.trim())) {
      setError("Please enter a valid email address.");
      return;
    }
    if (password.length < 8) {
      setError("Password must be at least 8 characters.");
      return;
    }
    emailInFlight.current = true;
    setLoading(true);
    setSignUpPhase("security");
    setError(null);
    registrationAttempt.current = prepareRegistrationMeasurement();
    void logAnalyticsEvent("registration_attempt", { method: "email" });
    try {
      const { error: createErr } = await withTimeout(
        signUp.create({ emailAddress: email.trim(), password }),
        20000,
      ) as any;
      if (createErr) {
        setError(getClerkErrorMessage(createErr, "Sign-up failed — please try again."));
        return;
      }

      setSignUpPhase("email");
      const { error: sendCodeErr } = await withTimeout(
        signUp.verifications.sendEmailCode(),
        20000,
      ) as any;
      if (sendCodeErr) {
        setNeedsVerification(true);
        setError(getClerkErrorMessage(sendCodeErr, "Could not send the verification code."));
        return;
      }

      setNeedsVerification(true);
    } catch (err: unknown) {
      const e = err as Record<string, unknown>;
      const clerkMsg =
        (e?.errors as Array<{ longMessage?: string; message?: string }>)?.[0]
          ?.longMessage ??
        (e?.errors as Array<{ longMessage?: string; message?: string }>)?.[0]
          ?.message;
      const fallback = (e?.message as string) ?? "Sign-up failed — check your connection and try again.";
      setError(clerkMsg ?? fallback ?? "Sign-up failed — please try again.");
    } finally {
      setSignUpPhase(null);
      setLoading(false);
      emailInFlight.current = false;
    }
  }

  async function handleVerify() {
    if (emailInFlight.current) return;
    if (!clerkLoaded || typeof signUp?.verifications?.verifyEmailCode !== "function") {
      setError(authUnavailableMessage(Date.now() - openedAtRef.current));
      return;
    }
    emailInFlight.current = true;
    setLoading(true);
    setError(null);
    try {
      const { error: verifyErr } = await withTimeout(
        signUp.verifications.verifyEmailCode({ code: verifyCode }),
        20000,
      ) as any;
      if (verifyErr) {
        setError(getClerkErrorMessage(verifyErr, "Verification failed — please try again."));
        return;
      }

      if (signUp.status === "complete") {
        const completeUsage = prepareAuthenticationUsage(signUp.createdSessionId);
        const completeRegistration = registrationAttempt.current;
        const registrationSession = signUp.createdSessionId;
        const { error: finalizeErr } = await withTimeout(signUp.finalize(), 20000) as any;
        if (!finalizeErr) {
          // Preserve the existing usage handoff before persisting partner choices
          // (a privacy save intentionally fences older usage tickets).
          void completeUsage("sign_up", "email").then(() =>
            completeRegistration?.("sign_up", registrationSession));
          finishAuthentication("sign_up");
        } else {
          setError(getClerkErrorMessage(finalizeErr, "Could not finish creating your account."));
        }
      } else {
        setError("Verification failed — please try again.");
      }
    } catch (err: unknown) {
      const e = err as Record<string, unknown>;
      const msg =
        (e?.errors as Array<{ longMessage?: string; message?: string }>)?.[0]
          ?.longMessage ??
        (e?.errors as Array<{ message?: string }>)?.[0]?.message ??
        (e?.message as string) ??
        "Verification failed.";
      setError(msg);
    } finally {
      emailInFlight.current = false;
      setLoading(false);
    }
  }

  const handleGoogle = useCallback(async () => {
    setGoogleLoading(true);
    setError(null);
    const completeRegistration = prepareRegistrationMeasurement();
    void logAnalyticsEvent("registration_attempt", { method: "google" });
    try {
      // No timeout here: the user is interacting with an on-screen browser
      // (Google's account picker / password / 2FA), which can legitimately
      // take longer than any fixed timeout. It can't hang silently — the
      // user can see and dismiss the browser themselves.
      const { createdSessionId, setActive: ssoSetActive, signIn: ssoSignIn, signUp: ssoSignUp } = await startSSOFlow({
        strategy: "oauth_google",
        redirectUrl: ExpoLinking.createURL("/"),
      });
      const sessionId = createdSessionId ?? (ssoSignIn?.createdSessionId as string | null | undefined);
      if (sessionId && ssoSetActive) {
        const outcome = completedSSOOutcome(sessionId, ssoSignIn, ssoSignUp);
        const completeUsage = prepareAuthenticationUsage(sessionId);
        await withTimeout(ssoSetActive({ session: sessionId }), 20000);
        if (outcome) void completeUsage(outcome, "google").then(() =>
          completeRegistration(outcome, sessionId));
        finishAuthentication(outcome);
      } else {
        setError("Google sign-in didn't complete — please try again.");
      }
    } catch (err: unknown) {
      const e = err as Record<string, unknown>;
      const clerkMsg = (e?.errors as Array<{ longMessage?: string; message?: string }>)?.[0]?.longMessage
        ?? (e?.errors as Array<{ message?: string }>)?.[0]?.message;
      setError(clerkMsg ?? (e?.message as string) ?? "Google sign-up failed.");
    } finally {
      setGoogleLoading(false);
    }
  }, [startSSOFlow]);

  const handleApple = useCallback(async () => {
    void logAnalyticsEvent("registration_attempt", { method: "apple" });
    setAppleLoading(true);
    setError(null);
    const completeRegistration = prepareRegistrationMeasurement();
    try {
      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
      });
      const { identityToken } = credential;
      if (!identityToken) {
        setError("Apple sign-in failed — no identity token received.");
        return;
      }
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const { error: signInCreateErr } = await withTimeout(
        signIn.create({ strategy: "oauth_token_apple", token: identityToken }),
        20000,
      ) as any;
      if (signInCreateErr) {
        setError(getClerkErrorMessage(signInCreateErr, "Apple sign-up failed."));
        return;
      }

      if (signIn.status === "complete") {
        // Existing Clerk account — sign in directly
        const registrationSession = signIn.createdSessionId;
        const completeUsage = prepareAuthenticationUsage(signIn.createdSessionId);
        const { error: finalizeErr } = await withTimeout(signIn.finalize(), 20000) as any;
        if (!finalizeErr) {
          void completeUsage("login", "apple").then(() =>
            completeRegistration("login", registrationSession));
          finishAuthentication("login");
        } else {
          setError(getClerkErrorMessage(finalizeErr, "Apple sign-up didn't complete — please try again."));
        }
      } else if (signIn.status === "needs_transfer") {
        // No Clerk account yet — create a new one via transfer
        const { error: transferErr } = await withTimeout(
          signUp.create({ transfer: true }),
          20000,
        ) as any;
        if (transferErr) {
          setError(getClerkErrorMessage(transferErr, "Apple sign-up didn't complete — please try again."));
          return;
        }

        if (signUp.status === "complete") {
          const registrationSession = signUp.createdSessionId;
          const completeUsage = prepareAuthenticationUsage(signUp.createdSessionId);
          const { error: finalizeErr } = await withTimeout(signUp.finalize(), 20000) as any;
          if (!finalizeErr) {
            void completeUsage("sign_up", "apple").then(() =>
              completeRegistration("sign_up", registrationSession));
            finishAuthentication("sign_up");
          } else {
            setError(getClerkErrorMessage(finalizeErr, "Apple sign-up didn't complete — please try again."));
          }
        } else {
          setError("Apple sign-up didn't complete — please try again.");
        }
      } else {
        setError("Apple sign-up didn't complete — please try again.");
      }
    } catch (err: unknown) {
      // User cancelled the native Apple prompt — don't show an error
      if ((err as Record<string, unknown>)?.code === "ERR_REQUEST_CANCELED") return;
      const e = err as Record<string, unknown>;
      const clerkMsg = (e?.errors as Array<{ longMessage?: string; message?: string }>)?.[0]?.longMessage
        ?? (e?.errors as Array<{ message?: string }>)?.[0]?.message;
      setError(clerkMsg ?? (e?.message as string) ?? "Apple sign-up failed.");
    } finally {
      setAppleLoading(false);
    }
  }, [signIn, signUp]);

  if (needsVerification) {
    return (
      <LinearGradient colors={T.bgGrad} style={{ flex: 1 }}>
        <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
          <ScrollView
            contentContainerStyle={[s.scroll, { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 32 }]}
            keyboardShouldPersistTaps="handled"
          >
            <View style={s.logoWrap}>
              <Image source={require("@/assets/images/logo.gif")} style={s.logo} resizeMode="contain" />
            </View>
            <Text style={s.title}>Verify your email</Text>
            <Text style={s.subtitle}>We sent a code to {email}</Text>
            <Text style={s.label}>Verification code</Text>
            <TextInput
              style={s.input}
              value={verifyCode}
              onChangeText={setVerifyCode}
              placeholder="Enter 6-digit code"
              placeholderTextColor={T.textDim}
              keyboardType="number-pad"
              autoFocus
            />
            {verificationMessage && <Text accessibilityLiveRegion="polite" style={s.subtitle}>{verificationMessage}</Text>}
            {error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}
            <TouchableOpacity
              style={[s.primaryBtn, !verifyCode && { opacity: 0.5 }]}
              onPress={handleVerify}
              disabled={loading || resending || !verifyCode}
              activeOpacity={0.85}
            >
              <LinearGradient colors={["#3ECF75", "#2AB860"]} style={s.btnGrad}>
                {loading ? <ActivityIndicator color="#fff" /> : <Text style={s.btnText}>Verify & get started</Text>}
              </LinearGradient>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={() => void resendCode()}
              disabled={loading || resending}
              style={s.link}
            >
              <Text style={s.linkText}>{resending ? "Sending a new code…" : "Resend code"}</Text>
            </TouchableOpacity>
            <TouchableOpacity testID="signup-change-email" accessibilityRole="button"
              accessibilityLabel="Change incorrect email address" disabled={loading || resending}
              onPress={changeEmail} style={[s.link, { minHeight: 48, justifyContent: "center" }]}>
              <Text style={s.linkText}>Change email / back to signup</Text>
            </TouchableOpacity>
          </ScrollView>
        </KeyboardAvoidingView>
      </LinearGradient>
    );
  }

  return (
    <LinearGradient colors={["#09131E", "#0C1A2A", "#09131E"]} style={{ flex: 1 }}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={[
            s.scroll,
            {
              paddingTop: Platform.OS === "web" ? 67 : insets.top + 14,
              paddingBottom: Platform.OS === "web" ? 34 : insets.bottom + 28,
            },
          ]}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          showsVerticalScrollIndicator={false}
        >
          <View style={s.topRow}>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel={summitBack.label}
              disabled={loading || googleLoading || appleLoading || summitBack.busy}
              style={s.backBtn}
              onPress={() => void summitBack.back()}
              testID="sign-up-back"
            >
              <Text style={s.linkText}>Back</Text>
            </TouchableOpacity>
          </View>

          <View style={s.logoWrap}>
            <Image source={require("@/assets/images/logo.gif")} style={s.logo} resizeMode="contain" accessibilityLabel="SummitReady" />
          </View>

          <Text style={s.title} accessibilityRole="header">Create your account</Text>
          <Text style={s.subtitle}>{signupSubtitle}</Text>
          <PendingSummitNotice />

          {Platform.OS === "ios" && (
            <IOSAppleSignIn mode="sign_up" disabled={loading || googleLoading}
              onBusy={setAppleLoading} onError={setError} onSuccess={finishAuthentication} />
          )}

          <TouchableOpacity
            style={s.googleBtn}
            onPress={handleGoogle}
            disabled={loading || googleLoading || appleLoading}
            activeOpacity={0.85}
            testID="sign-up-google"
          >
            {googleLoading
              ? <ActivityIndicator color={T.text} />
              : <><Text style={s.googleIcon}>G</Text><Text style={s.googleText}>Continue with Google</Text></>
            }
          </TouchableOpacity>

          <View style={s.dividerRow}>
            <View style={s.dividerLine} />
            <Text style={s.dividerText}>or with email</Text>
            <View style={s.dividerLine} />
          </View>

          <View style={s.fieldGroup}>
            <Text style={s.label}>Email</Text>
            <TextInput
              style={s.input}
              value={email}
              onChangeText={setEmail}
              placeholder="you@example.com"
              placeholderTextColor="rgba(255,255,255,0.38)"
              autoCapitalize="none"
              keyboardType="email-address"
              autoComplete="email"
              textContentType="emailAddress"
              autoCorrect={false}
              testID="sign-up-email"
            />
          </View>

          <View style={s.fieldGroup}>
            <Text style={s.label}>Password</Text>
            <View style={s.inputRow}>
              <TextInput
                style={[s.input, s.inputWithToggle]}
                value={password}
                onChangeText={setPassword}
                placeholder="At least 8 characters"
                placeholderTextColor="rgba(255,255,255,0.38)"
                secureTextEntry={!showPassword}
                autoComplete="new-password"
                textContentType="newPassword"
                autoCorrect={false}
                testID="sign-up-password"
              />
              <TouchableOpacity
                style={s.eyeBtn}
                onPress={() => setShowPassword(v => !v)}
                activeOpacity={0.7}
                accessibilityLabel={showPassword ? "Hide password" : "Show password"}
                accessibilityRole="button"
              >
                {showPassword
                  ? <EyeOff size={18} color={T.textMuted} />
                  : <Eye size={18} color={T.textMuted} />}
              </TouchableOpacity>
            </View>
          </View>

          {error && <Text accessibilityRole="alert" style={s.error}>{error}</Text>}

          <TouchableOpacity
            style={[s.primaryBtn, (!email || !password) && { opacity: 0.55 }]}
            onPress={handleSignUp}
            disabled={loading || googleLoading || appleLoading || !email || !password}
            activeOpacity={0.85}
            testID="sign-up-submit"
          >
            <LinearGradient colors={["#24EFA4", "#15C486"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={s.btnGrad}>
              {loading
                ? <ActivityIndicator color="#05090B" />
                : <Text style={s.btnText}>Create free account</Text>
              }
            </LinearGradient>
          </TouchableOpacity>

          <Text style={s.noCardNote}>No payment details required.</Text>

          {/* Keep Clerk's host mounted before submit and next to the action/status.
              Clerk owns the challenge; we only explain the pending work. */}
          <View style={Platform.OS === "web" && loading ? { minHeight: 90, marginTop: 8 } : undefined}>
            {Platform.OS === "web" && loading && signUpPhase && (
              <Text accessibilityLiveRegion="polite" style={[s.subtitle, { marginBottom: 10 }]} testID="sign-up-progress">
                {signUpPhase === "security"
                  ? "Verifying you're human… Complete the security check below if it appears."
                  : "Sending your verification code…"}
              </Text>
            )}
            <View nativeID="clerk-captcha" />
          </View>

          <Text style={s.terms}>
            By creating an account you agree to our{" "}
            <Text style={s.termsLink} onPress={() => Linking.openURL("https://summitready.uk/terms")}>
              Terms of Service
            </Text>
            {" "}and{" "}
            <Text style={s.termsLink} onPress={() => Linking.openURL("https://summitready.uk/privacy")}>
              Privacy Policy
            </Text>.
          </Text>

          <RegistrationMeasurementChoices busy={loading || googleLoading || appleLoading} />

          <View style={s.footer}>
            <Text style={s.footerText}>Already have an account? </Text>
            <TouchableOpacity
              onPress={() => router.push({ pathname: "/(auth)/sign-in", params: authParams })}
              activeOpacity={0.7}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              testID="sign-up-sign-in"
            >
              <Text style={s.footerLink}>Sign in</Text>
            </TouchableOpacity>
          </View>

        </ScrollView>
      </KeyboardAvoidingView>
    </LinearGradient>
  );
}

const s = StyleSheet.create({
  scroll: { paddingHorizontal: 24, gap: 12 },
  topRow: { flexDirection: "row", alignItems: "center", justifyContent: "flex-start" },
  backBtn: { minHeight: 44, minWidth: 44, justifyContent: "center" },
  logoWrap: { alignItems: "center", marginBottom: 2 },
  logo: { width: 156, height: 62 },
  title: { fontSize: 26, fontFamily: "Inter_700Bold", color: "#FFFFFF", textAlign: "center", letterSpacing: -0.4 },
  subtitle: { fontSize: 14, fontFamily: "Inter_400Regular", color: "rgba(255,255,255,0.70)", textAlign: "center", marginBottom: 6, lineHeight: 20 },
  appleBtn: { height: 52 },
  appleBtnLoading: { height: 52, backgroundColor: "#000", borderRadius: 12, alignItems: "center", justifyContent: "center" },
  googleBtn: {
    flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10,
    backgroundColor: "rgba(20,34,54,0.92)", borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", minHeight: 50, paddingVertical: 13,
  },
  googleIcon: { fontSize: 16, fontFamily: "Inter_700Bold", color: "#FFFFFF" },
  googleText: { fontSize: 15, fontFamily: "Inter_600SemiBold", color: "#FFFFFF" },
  dividerRow: { flexDirection: "row", alignItems: "center", gap: 10, marginVertical: 2 },
  dividerLine: { flex: 1, height: 1, backgroundColor: "rgba(255,255,255,0.10)" },
  dividerText: { fontSize: 12, fontFamily: "Inter_400Regular", color: "rgba(255,255,255,0.48)" },
  fieldGroup: { gap: 6 },
  label: { fontSize: 12, fontFamily: "Inter_600SemiBold", color: "rgba(255,255,255,0.72)", letterSpacing: 0.3 },
  input: {
    backgroundColor: "rgba(15,29,48,0.92)", borderRadius: 12, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)",
    paddingHorizontal: 14, paddingVertical: 13, fontSize: 15, fontFamily: "Inter_400Regular", color: "#FFFFFF",
  },
  error: { fontSize: 13, fontFamily: "Inter_400Regular", color: T.red, textAlign: "center" },
  inputRow: { position: "relative" },
  inputWithToggle: { paddingRight: 46 },
  eyeBtn: { position: "absolute", right: 12, top: 0, bottom: 0, justifyContent: "center", paddingHorizontal: 4, minWidth: 36 },
  primaryBtn: { borderRadius: 14, overflow: "hidden", marginTop: 4 },
  btnGrad: { height: 54, alignItems: "center", justifyContent: "center" },
  btnText: { fontSize: 16, fontFamily: "Inter_700Bold", color: "#05090B" },
  noCardNote: { fontSize: 12.5, fontFamily: "Inter_400Regular", color: "rgba(255,255,255,0.62)", textAlign: "center" },
  link: { alignItems: "center", paddingVertical: 8 },
  linkText: { fontSize: 14, fontFamily: "Inter_600SemiBold", color: "#24EFA4" },
  terms: { fontSize: 11.5, fontFamily: "Inter_400Regular", color: "rgba(255,255,255,0.52)", textAlign: "center", lineHeight: 16 },
  termsLink: { fontSize: 11.5, fontFamily: "Inter_600SemiBold", color: "#24EFA4", textDecorationLine: "underline" },
  footer: { flexDirection: "row", justifyContent: "center", alignItems: "center", minHeight: 44, marginTop: 2 },
  footerText: { fontSize: 14, fontFamily: "Inter_400Regular", color: "rgba(255,255,255,0.72)" },
  footerLink: { fontSize: 14, fontFamily: "Inter_700Bold", color: "#24EFA4" },
});
