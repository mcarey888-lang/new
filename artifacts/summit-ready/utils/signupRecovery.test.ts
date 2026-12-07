import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { pendingEmailVerification } from "./signupRecovery";

const source = readFileSync(new URL("../app/(auth)/sign-up.tsx", import.meta.url), "utf8");
function handler(name: string, context: object) {
  const ast = ts.createSourceFile("signup.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let text = "";
  function visit(n: ts.Node) {
    if (ts.isFunctionDeclaration(n) && n.name?.text === name) text = n.getText(ast);
    ts.forEachChild(n, visit);
  }
  visit(ast);
  if (!text) throw new Error(`Missing real handler ${name}`);
  const js = ts.transpileModule(text, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;
  return runInNewContext(`${js}\n${name}`, context) as () => Promise<void> | void;
}
const fixture = () => ({
  loading: false, resending: false,
  emailInFlight: { current: false },
  signUp: { reset: vi.fn(), verifications: { sendEmailCode: vi.fn(async () => ({ error: null as any })) } },
  registrationAttempt: { current: vi.fn() as any }, clearRegistrationMeasurement: vi.fn(),
  setPassword: vi.fn(), setVerifyCode: vi.fn(), setNeedsVerification: vi.fn(), setError: vi.fn(),
  setVerificationMessage: vi.fn(), setResending: vi.fn(),
  getClerkErrorMessage: (_e: any, fallback: string) => fallback,
  withTimeout: (p: Promise<unknown>) => p,
});
describe("real email recovery callbacks, isolated Clerk resource", () => {
  it("returns to editable email without deleting accounts, reusing consent or retaining passwords/codes", () => {
    const f = fixture(); handler("changeEmail", f)();
    expect(f.signUp.reset).toHaveBeenCalledOnce();
    expect(f.clearRegistrationMeasurement).toHaveBeenCalledOnce();
    expect(f.registrationAttempt.current).toBeNull();
    expect(f.setPassword).toHaveBeenCalledWith("");
    expect(f.setVerifyCode).toHaveBeenCalledWith("");
    expect(f.setNeedsVerification).toHaveBeenCalledWith(false);
  });
  it.each(["loading", "resending"])("does not reset an active %s request", key => {
    const f = { ...fixture(), [key]: true }; handler("changeEmail", f)();
    expect(f.signUp.reset).not.toHaveBeenCalled();
  });
  it("fails closed when the pinned local-reset capability is not ready", () => {
    const f = fixture(); (f.signUp as any).reset = undefined; handler("changeEmail", f)();
    expect(f.setError).toHaveBeenCalled();
    expect(f.setNeedsVerification).not.toHaveBeenCalled();
  });
  it("resend acknowledges actual SDK resolution and always releases loading", async () => {
    const f = fixture(); await handler("resendCode", f)();
    expect(f.signUp.verifications.sendEmailCode).toHaveBeenCalledOnce();
    expect(f.setVerificationMessage).toHaveBeenCalledWith(expect.stringContaining("new code has been sent"));
    expect(f.setResending).toHaveBeenLastCalledWith(false);
  });
  it.each(["reject", "error"])("resend %s is actionable, not a success", async failure => {
    const f = fixture();
    if (failure === "reject") f.signUp.verifications.sendEmailCode.mockRejectedValueOnce(new Error("synthetic"));
    else f.signUp.verifications.sendEmailCode.mockResolvedValueOnce({ error: { code: "synthetic" } });
    await handler("resendCode", f)();
    expect(f.setError).toHaveBeenCalledWith(expect.stringContaining("resend code"));
    expect(f.setVerificationMessage).not.toHaveBeenCalledWith(expect.stringContaining("has been sent"));
    expect(f.setResending).toHaveBeenLastCalledWith(false);
  });
  it("ignores repeated taps while sending", async () => {
    const f = { ...fixture(), resending: true }; await handler("resendCode", f)();
    expect(f.signUp.verifications.sendEmailCode).not.toHaveBeenCalled();
  });
  it("fences simultaneous resend taps before React can redraw", async () => {
    const f = fixture();
    let resolve!: (value: { error: null }) => void;
    f.signUp.verifications.sendEmailCode.mockImplementationOnce(() => new Promise(r => { resolve = r; }));
    const run = handler("resendCode", f);
    const pending = run();
    await run();
    expect(f.signUp.verifications.sendEmailCode).toHaveBeenCalledOnce();
    resolve({ error: null }); await pending;
    expect(f.emailInFlight.current).toBe(false);
  });
});
describe("interrupted email verification from the pinned Clerk fields", () => {
  it("resumes only an actual pending email verification, never a successful old session", () => {
    const pending = { status: "missing_requirements", emailAddress: "synthetic@example.invalid", unverifiedFields: ["email_address"] };
    expect(pendingEmailVerification(pending)).toBe(pending.emailAddress);
    expect(pendingEmailVerification({ ...pending, status: "complete" })).toBeNull();
    expect(pendingEmailVerification({ ...pending, unverifiedFields: ["phone_number"] })).toBeNull();
    expect(pendingEmailVerification(null)).toBeNull();
    expect(pendingEmailVerification({ ...pending, emailAddress: null })).toBeNull();
  });
});
