import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { describe, expect, it, vi } from "vitest";
import { completedSSOOutcome } from "./socialAuthOutcome";

// Execute the actual callback bodies. No Clerk/native browser/device/provider
// is invoked. Optional source root permits byte-exact before/after reproduction.
function handler(screen: string, provider: string, context: object) {
  const root = process.env.SOCIAL_AUTH_SOURCE_ROOT ?? join(import.meta.dirname, "..");
  const source = readFileSync(join(root, `app/(auth)/${screen}.tsx`), "utf8");
  const file = ts.createSourceFile("auth.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let body = "";
  const name = provider === "google" ? "handleGoogle" : "handleApple";
  function visit(node: ts.Node) {
    if (ts.isVariableDeclaration(node) && node.name.getText(file) === name &&
      node.initializer && ts.isCallExpression(node.initializer)) {
      body = node.initializer.arguments[0].getText(file);
    }
    ts.forEachChild(node, visit);
  }
  visit(file);
  if (!body) throw new Error("Missing actual social-auth callback");
  const js = ts.transpileModule(`const actualHandler = ${body};`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
  }).outputText;
  return runInNewContext(`${js}\nactualHandler`, context) as () => Promise<void>;
}

function fixture(provider: string, outcome: "login" | "sign_up", fail = false) {
  const current = "synthetic-session-current";
  const signIn: any = { status: outcome === "login" ? "complete" : "needs_transfer",
    createdSessionId: outcome === "login" ? current : "synthetic-old",
    create: vi.fn(async () => ({ error: null })),
    finalize: vi.fn(async () => ({ error: fail ? { code: "synthetic-failure" } : null })) };
  const signUp: any = { status: outcome === "sign_up" ? "complete" : "complete",
    createdSessionId: outcome === "sign_up" ? current : "synthetic-old",
    create: vi.fn(async () => ({ error: null })),
    finalize: vi.fn(async () => ({ error: fail ? { code: "synthetic-failure" } : null })) };
  // Model resources being cleared by activation. Outcome must be captured first.
  const setActive = vi.fn(async (_params: unknown) => {
    if (fail) throw new Error("Synthetic activation failure");
    signIn.status = null; signUp.status = null;
  });
  const sso = { createdSessionId: current, setActive, signIn, signUp };
  const logLogin = vi.fn(), logSignUp = vi.fn();
  const completeRegistration = vi.fn(async (_outcome: string, _session: string) => false);
  return {
    sso, setActive, signIn, signUp, completedSSOOutcome,
    startSSOFlow: vi.fn(async (_options: unknown) => sso),
    ExpoLinking: { createURL: (_path: string) => "synthetic://callback" },
    AppleAuthentication: { AppleAuthenticationScope: { FULL_NAME: "name", EMAIL: "email" },
      signInAsync: vi.fn(async () => ({ identityToken: "synthetic-not-a-real-token" })) },
    withTimeout: (promise: Promise<unknown>, _ms: number) => promise,
    getClerkErrorMessage: (_error: unknown, fallback: string) => fallback,
    setGoogleLoading: vi.fn(), setAppleLoading: vi.fn(), setError: vi.fn(),
    logLogin, logSignUp, finishAuthentication: vi.fn(),
    completeRegistration,
    prepareRegistrationMeasurement: vi.fn(() => completeRegistration),
    logAnalyticsEvent: vi.fn(async () => {}),
    prepareAuthenticationUsage: (_session: string) =>
      async (event: string, method: string) => event === "sign_up" ? logSignUp(method) : logLogin(method),
  };
}

for (const screen of ["sign-in", "sign-up"]) {
  describe(`actual ${screen} handlers, synthetic boundaries`, () => {
    for (const provider of ["google", "apple"]) {
      it.each(["login", "sign_up"] as const)(`successfully classifies ${provider} %s by the result`, async outcome => {
        const f = fixture(provider, outcome);
        await handler(screen, provider, f)();
        const emitted = outcome === "login" ? f.logLogin : f.logSignUp;
        const other = outcome === "login" ? f.logSignUp : f.logLogin;
        expect(emitted).toHaveBeenCalledExactlyOnceWith(provider);
        expect(other).not.toHaveBeenCalled();
        expect(f.finishAuthentication).toHaveBeenCalledOnce();
        await Promise.resolve();
        expect(f.completeRegistration).toHaveBeenCalledExactlyOnceWith(outcome, "synthetic-session-current");
        expect(f.prepareRegistrationMeasurement.mock.invocationCallOrder[0]).toBeLessThan(
          provider === "google" ? f.startSSOFlow.mock.invocationCallOrder[0]
            : f.AppleAuthentication.signInAsync.mock.invocationCallOrder[0]);
        if (provider === "google") expect(f.setActive).toHaveBeenCalledExactlyOnceWith({ session: "synthetic-session-current" });
        else expect(outcome === "login" ? f.signIn.finalize : f.signUp.finalize).toHaveBeenCalledOnce();
      });
      it.each(["login", "sign_up"] as const)(`emits nothing when ${provider} %s finalization fails`, async outcome => {
        const f = fixture(provider, outcome, true);
        await handler(screen, provider, f)();
        expect(f.logLogin).not.toHaveBeenCalled();
        expect(f.logSignUp).not.toHaveBeenCalled();
        expect(f.finishAuthentication).not.toHaveBeenCalled();
        expect(f.completeRegistration).not.toHaveBeenCalled();
        expect(f.setError).toHaveBeenCalledWith(expect.any(String));
      });
    }
    it.each(["unmatched", "ambiguous"])(`omits unknown Google classification (%s) but preserves successful activation`, async kind => {
      const f = fixture("google", "login");
      if (kind === "unmatched") f.signIn.createdSessionId = "synthetic-old";
      else f.signUp.createdSessionId = "synthetic-session-current";
      await handler(screen, "google", f)();
      expect(f.logLogin).not.toHaveBeenCalled();
      expect(f.logSignUp).not.toHaveBeenCalled();
      expect(f.finishAuthentication).toHaveBeenCalledOnce();
    });
    it("does not report a cancelled/incomplete Google flow", async () => {
      const f = fixture("google", "login");
      f.sso.createdSessionId = null as any; f.signIn.createdSessionId = null;
      await handler(screen, "google", f)();
      expect(f.setActive).not.toHaveBeenCalled();
      expect(f.logLogin).not.toHaveBeenCalled();
      expect(f.logSignUp).not.toHaveBeenCalled();
    });
    it("does not report an Apple transfer failure", async () => {
      const f = fixture("apple", "sign_up");
      f.signUp.create.mockResolvedValueOnce({ error: { code: "synthetic-transfer-failure" } });
      await handler(screen, "apple", f)();
      expect(f.signUp.finalize).not.toHaveBeenCalled();
      expect(f.logLogin).not.toHaveBeenCalled();
      expect(f.logSignUp).not.toHaveBeenCalled();
      expect(f.finishAuthentication).not.toHaveBeenCalled();
    });
  });
}
