import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";

// Execute the real email handler bodies; synthetic Clerk, storage and UI setters.
const source = readFileSync(new URL("../app/(auth)/sign-up.tsx", import.meta.url), "utf8");
function handler(name: string, context: object) {
  const file = ts.createSourceFile("auth.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let text = "";
  function visit(node: ts.Node) {
    if (ts.isFunctionDeclaration(node) && node.name?.text === name) text = node.getText(file);
    ts.forEachChild(node, visit);
  }
  visit(file);
  if (!text) throw new Error("Missing actual email callback");
  const js = ts.transpileModule(text, { compilerOptions: {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None,
  } }).outputText;
  return runInNewContext(`${js}\n${name}`, context) as () => Promise<void>;
}
function fixture() {
  const completeRegistration = vi.fn(async (_outcome: string, _session: string) => true);
  const completeUsage = vi.fn(async (_outcome: string, _method: string) => true);
  const signUp = { status: "complete", createdSessionId: "synthetic-new-session" as string | null,
    create: vi.fn(async () => ({ error: null as unknown })),
    verifications: { sendEmailCode: vi.fn(async () => ({ error: null as unknown })),
      verifyEmailCode: vi.fn(async () => ({ error: null as unknown })) },
    finalize: vi.fn(async () => ({ error: null as unknown })) };
  return {
    clerkLoaded: true, email: "synthetic@example.invalid", password: "not-a-real-password", verifyCode: "synthetic-code",
    emailInFlight: { current: false },
    signUp, openedAtRef: { current: 0 }, registrationAttempt: { current: null as any },
    prepareRegistrationMeasurement: vi.fn(() => completeRegistration),
    prepareAuthenticationUsage: vi.fn(() => completeUsage),
    completeRegistration, completeUsage, logAnalyticsEvent: vi.fn(async () => {}),
    withTimeout: (p: Promise<unknown>) => p,
    authUnavailableMessage: () => "Unavailable", getClerkErrorMessage: (_e: unknown, fallback: string) => fallback,
    setLoading: vi.fn(), setSignUpPhase: vi.fn(), setError: vi.fn(), setNeedsVerification: vi.fn(),
    finishAuthentication: vi.fn(),
  };
}
describe("actual email signup/verification handlers, synthetic boundaries", () => {
  it("captures before account creation and binds only after successful verification/activation", async () => {
    const f = fixture();
    await handler("handleSignUp", f)();
    expect(f.logAnalyticsEvent).toHaveBeenCalledExactlyOnceWith("registration_attempt", { method: "email" });
    expect(f.prepareRegistrationMeasurement.mock.invocationCallOrder[0]).toBeLessThan(f.signUp.create.mock.invocationCallOrder[0]);
    expect(f.completeRegistration).not.toHaveBeenCalled();
    expect(f.setNeedsVerification).toHaveBeenCalledWith(true);
    // Clerk may clear mutable resources during successful finalization.
    f.signUp.finalize.mockImplementationOnce(async () => { f.signUp.createdSessionId = null; return { error: null }; });
    await handler("handleVerify", f)(); await Promise.resolve();
    expect(f.completeUsage).toHaveBeenCalledExactlyOnceWith("sign_up", "email");
    expect(f.completeRegistration).toHaveBeenCalledExactlyOnceWith("sign_up", "synthetic-new-session");
    expect(f.completeUsage.mock.invocationCallOrder[0]).toBeLessThan(f.completeRegistration.mock.invocationCallOrder[0]);
    expect(f.finishAuthentication).toHaveBeenCalledOnce();
  });
  it.each(["verify", "finalize"] as const)("never binds failed %s and preserves retry", async failure => {
    const f = fixture(); await handler("handleSignUp", f)();
    if (failure === "verify") f.signUp.verifications.verifyEmailCode.mockResolvedValueOnce({ error: { code: "synthetic" } });
    else f.signUp.finalize.mockResolvedValueOnce({ error: { code: "synthetic" } });
    await handler("handleVerify", f)();
    expect(f.completeRegistration).not.toHaveBeenCalled(); expect(f.completeUsage).not.toHaveBeenCalled();
    expect(f.finishAuthentication).not.toHaveBeenCalled();
    await handler("handleVerify", f)(); await Promise.resolve();
    expect(f.completeRegistration).toHaveBeenCalledOnce();
  });
  it.each(["create", "send-code"] as const)("failed %s does not grant or navigate", async failure => {
    const f = fixture();
    if (failure === "create") f.signUp.create.mockResolvedValueOnce({ error: { code: "synthetic" } });
    else f.signUp.verifications.sendEmailCode.mockResolvedValueOnce({ error: { code: "synthetic" } });
    await handler("handleSignUp", f)();
    expect(f.completeRegistration).not.toHaveBeenCalled();
    expect(f.finishAuthentication).not.toHaveBeenCalled();
    // Once Clerk created an attempt, a delivery failure must expose Resend and
    // Change email rather than asking Create account to create it again.
    if (failure === "send-code") expect(f.setNeedsVerification).toHaveBeenCalledWith(true);
    else expect(f.setNeedsVerification).not.toHaveBeenCalled();
  });
  it("invalid input does not consume a choice or change auth behavior", async () => {
    const f = fixture(); f.email = "invalid";
    await handler("handleSignUp", f)();
    expect(f.prepareRegistrationMeasurement).not.toHaveBeenCalled();
    expect(f.signUp.create).not.toHaveBeenCalled();
  });
});
