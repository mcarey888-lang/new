import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { execFileSync } from "node:child_process";
import ts from "typescript";
import React, { act } from "react";
import { create } from "react-test-renderer";
import { describe, it, expect, vi } from "vitest";
import { activateAppleSession, appleFailureMessage, appleIncompleteMessage, appleMissingProfile, type AppleFlowResult } from "./iosAppleFlow";

const require = createRequire(import.meta.url);
const app = join(import.meta.dirname, "..");
// Actual pinned SDK implementation, substituting only native APIs/resources.
function nativeSDK(firstTime = false, missing = false, loaded = true) {
  const signIn = { status: null as string | null, createdSessionId: null as string | null,
    firstFactorVerification: { status: firstTime ? "transferable" : "verified" },
    create: vi.fn(async (_params: unknown) => { signIn.status = firstTime ? "needs_identifier" : "complete";
      signIn.createdSessionId = firstTime ? null : "synthetic-session"; }) };
  const signUp = { status: null as string | null, createdSessionId: null as string | null,
    missingFields: [] as string[], unverifiedFields: [] as string[],
    create: vi.fn(async () => { signUp.status = missing ? "missing_requirements" : "complete";
      signUp.missingFields = missing ? ["firstName"] : [];
      signUp.createdSessionId = missing ? null : "synthetic-new-session"; }) };
  const setActive = vi.fn(async () => {});
  const apple = { isAvailableAsync: vi.fn(async () => true),
    signInAsync: vi.fn(async (_params: unknown) => ({ identityToken: "synthetic-token", email: null, fullName: null })),
    AppleAuthenticationScope: { EMAIL: 1, FULL_NAME: 0 } };
  const source = readFileSync(join(app, "node_modules/@clerk/expo/dist/hooks/useSignInWithApple.ios.js"), "utf8")
    .replace('import("expo-apple-authentication")', "Promise.resolve(apple)")
    .replace('import("expo-crypto")', "Promise.resolve(crypto)");
  const module = { exports: {} as any };
  runInNewContext(source, { module, exports: module.exports, apple, crypto: { randomUUID: () => "synthetic-nonce" },
    require: (id: string) => id === "@clerk/react/legacy" ? {
      useSignIn: () => ({ signIn, setActive, isLoaded: loaded }), useSignUp: () => ({ signUp, isLoaded: loaded }),
    } : { errorThrower: { throw: (message: string) => { throw new Error(message); } } },
  });
  return { ...module.exports.useSignInWithApple(), signIn, signUp, setActive, apple };
}
describe("installed SDK iOS Apple path with synthetic native/Clerk boundaries", () => {
  it("can return null before resources are ready without opening the native sheet", async () => {
    const f = nativeSDK(false, false, false);
    expect((await f.startAppleAuthenticationFlow()).createdSessionId).toBeNull();
    expect(f.apple.signInAsync).not.toHaveBeenCalled();
    expect(f.signIn.create).not.toHaveBeenCalled();
  });
  it.each(["needs_identifier", "needs_first_factor", "needs_second_factor", "needs_client_trust", "needs_new_password"])(
    "the actual pinned hook propagates %s without manufacturing a session or transfer", async status => {
      const f = nativeSDK();
      f.signIn.create.mockImplementationOnce(async () => {
        f.signIn.status = status; f.signIn.createdSessionId = null;
      });
      const result = await f.startAppleAuthenticationFlow();
      expect(result.createdSessionId).toBeNull();
      expect(result.signIn.status).toBe(status);
      expect(f.signUp.create).not.toHaveBeenCalled();
      expect(appleIncompleteMessage(result)).not.toBe("");
    });
  it.each([false, true])("forwards nonce and token, correctly transfers firstTime=%s without requiring Apple name/email again", async firstTime => {
    const f = nativeSDK(firstTime);
    const result = await f.startAppleAuthenticationFlow();
    expect(f.apple.signInAsync).toHaveBeenCalledWith(expect.objectContaining({ nonce: "synthetic-nonce" }));
    expect(f.signIn.create).toHaveBeenCalledWith({ strategy: "oauth_token_apple", token: "synthetic-token" });
    expect(f.signUp.create).toHaveBeenCalledTimes(firstTime ? 1 : 0);
    expect(await activateAppleSession(result)).toBe(firstTime ? "sign_up" : "login");
    expect(f.setActive).toHaveBeenCalledOnce();
  });
  it("returns missing required profile fields rather than pretending to have a session", async () => {
    const result = await nativeSDK(true, true).startAppleAuthenticationFlow();
    expect(appleMissingProfile(result)).toEqual(["firstName"]);
    expect(await activateAppleSession(result)).toBeNull();
  });
  it("native cancellation has no session and makes no token/provider request", async () => {
    const f = nativeSDK(); f.apple.signInAsync.mockRejectedValueOnce({ code: "ERR_REQUEST_CANCELED" });
    expect((await f.startAppleAuthenticationFlow()).createdSessionId).toBeNull();
    expect(f.signIn.create).not.toHaveBeenCalled();
  });
  it("private relay email remains opaque to our app: only the Apple token is forwarded", async () => {
    const f = nativeSDK(true);
    f.apple.signInAsync.mockResolvedValueOnce({ identityToken: "synthetic-relay-token",
      email: "synthetic@privaterelay.appleid.com", fullName: null } as any);
    await f.startAppleAuthenticationFlow();
    expect(f.signIn.create).toHaveBeenCalledExactlyOnceWith({ strategy: "oauth_token_apple", token: "synthetic-relay-token" });
    expect(f.signUp.create).toHaveBeenCalledWith({ transfer: true, unsafeMetadata: undefined });
  });
  it("proves why the former new-account status check misses a transferable Apple attempt", async () => {
    const source = readFileSync(join(app, "app/(auth)/sign-in.tsx"), "utf8");
    const file = ts.createSourceFile("screen.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    let callback = "";
    function visit(node: ts.Node) {
      if (ts.isVariableDeclaration(node) && node.name.getText(file) === "handleApple" &&
          node.initializer && ts.isCallExpression(node.initializer))
        callback = node.initializer.arguments[0].getText(file);
      ts.forEachChild(node, visit);
    }
    visit(file); expect(callback).not.toBe("");
    const signUp = { create: vi.fn(), finalize: vi.fn() }, setError = vi.fn();
    const compiled = ts.transpileModule(`const oldApple = ${callback}; oldApple`, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
    }).outputText;
    const oldApple = runInNewContext(compiled, {
      AppleAuthentication: { signInAsync: async () => ({ identityToken: "synthetic" }),
        AppleAuthenticationScope: { FULL_NAME: 0, EMAIL: 1 } },
      signIn: { status: "needs_first_factor", isTransferable: true, create: async () => ({ error: null }) },
      signUp, setError, setAppleLoading: vi.fn(), logLogin: vi.fn(), logSignUp: vi.fn(),
      finishAuthentication: vi.fn(), withTimeout: (p: unknown) => p,
      prepareRegistrationMeasurement: () => async () => false,
    });
    await oldApple();
    expect(signUp.create).not.toHaveBeenCalled();
    expect(setError).toHaveBeenCalledWith("Apple sign-in didn't complete — please try again.");
    const fixed = nativeSDK(true);
    expect(await activateAppleSession(await fixed.startAppleAuthenticationFlow())).toBe("sign_up");
  });
});
describe("session activation, missing requirements and safe error boundaries", () => {
  it.each(["login", "sign_up"] as const)("does not complete %s after activation rejects", async kind => {
    const result: AppleFlowResult = { createdSessionId: "synthetic",
      [kind === "login" ? "signIn" : "signUp"]: { status: "complete", createdSessionId: "synthetic" },
      setActive: vi.fn(async () => { throw new Error("synthetic provider failure"); }) };
    await expect(activateAppleSession(result)).rejects.toThrow();
  });
  it("rejects stale/ambiguous session evidence and pending session tasks", async () => {
    const attempt = { status: "complete", createdSessionId: "synthetic" };
    const setActive = vi.fn(async () => {});
    expect(await activateAppleSession({ createdSessionId: "different", signIn: attempt, setActive })).toBeNull();
    expect(await activateAppleSession({ createdSessionId: "synthetic", signIn: attempt, signUp: attempt, setActive })).toBeNull();
    expect(setActive).not.toHaveBeenCalled();
    await expect(activateAppleSession({ createdSessionId: "synthetic", signIn: attempt,
      setActive: async ({ navigate }) => { await navigate({ session: { currentTask: {} } }); },
    })).rejects.toThrow("needs attention");
  });
  it("only offers supported profile fields; never fabricates email, legal consent or verification", () => {
    for (const missingFields of [["email_address"], ["legal_accepted"], ["phone_number"]]) {
      expect(appleMissingProfile({ createdSessionId: null, signUp: { status: "missing_requirements", missingFields } })).toBeNull();
    }
    expect(appleMissingProfile({ createdSessionId: null, signUp: { status: "missing_requirements",
      missingFields: ["firstName"], unverifiedFields: ["email_address"] } })).toBeNull();
    expect(appleFailureMessage({ code: "ERR_REQUEST_CANCELED" })).toBe("");
    expect(appleFailureMessage({ message: "secret nested provider details" })).not.toContain("secret");
  });
  it("maps only safe codes and never renders raw/nested provider error details", () => {
    const privateError = { code: "unknown-personal-value", message: "synthetic-private-token",
      errors: [{ longMessage: "synthetic-private-email", code: "unknown" }] };
    for (const stage of ["native", "profile", "activation", "navigation"] as const) {
      const message = appleFailureMessage(privateError, stage);
      expect(message).not.toMatch(/synthetic-private|unknown-personal/);
      expect(message).toContain("AP-");
    }
    expect(appleFailureMessage({ code: "network_error" })).toContain("AP-NETWORK");
  });
});

// Execute the actual iOS component; no native renderer or network.
function componentFixture(loaded = true) {
  const f = nativeSDK();
  const source = readFileSync(join(app, "components/IOSAppleSignIn.ios.tsx"), "utf8");
  const js = ts.transpileModule(source, { compilerOptions: { jsx: ts.JsxEmit.ReactJSX,
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const module = { exports: {} as any };
  const start = vi.fn(async (): Promise<AppleFlowResult> => ({
    createdSessionId: "synthetic-session", signIn: { status: "complete", createdSessionId: "synthetic-session" },
    setActive: vi.fn(async () => {}),
  }));
  const events = { logLogin: vi.fn(), logSignUp: vi.fn() };
  const model = { activateAppleSession, appleFailureMessage, appleIncompleteMessage, appleMissingProfile };
  runInNewContext(js, { module, exports: module.exports, require: (id: string) => {
    if (id === "react" || id === "react/jsx-runtime") return require(id);
    if (id === "@clerk/expo/apple") return { useSignInWithApple: () => ({ startAppleAuthenticationFlow: start }) };
    if (id === "@clerk/expo") return { useAuth: () => ({ isLoaded: true }) };
    if (id === "@clerk/expo/legacy") return {
      useSignIn: () => ({ isLoaded: loaded }), useSignUp: () => ({ isLoaded: loaded }),
    };
    if (id === "expo-apple-authentication") return { ...f.apple, AppleAuthenticationButton: "AppleButton",
      AppleAuthenticationButtonType: { SIGN_IN: 0, SIGN_UP: 1 }, AppleAuthenticationButtonStyle: { BLACK: 0 } };
    if (id === "react-native") return { View: "View", Text: "Text", TextInput: "TextInput", TouchableOpacity: "Button",
      ActivityIndicator: "Spinner", StyleSheet: { create: (v: unknown) => v } };
    if (id.endsWith("/iosAppleFlow")) return model;
    if (id.endsWith("/analytics")) return {
      logAnalyticsEvent: vi.fn(async () => {}),
      prepareAuthenticationUsage: (_session: string) =>
        (event: string, method: string) => event === "sign_up" ? events.logSignUp(method) : events.logLogin(method),
    };
    if (id.endsWith("/withTimeout")) return { withTimeout: (p: unknown) => p };
    if (id.endsWith("/theme")) return { T: {} };
    throw new Error("Unexpected import");
  } });
  return { start, events, Component: module.exports.default };
}
describe("actual iOS component success/recovery, no live analytics", () => {
  it.each([
    [{ createdSessionId: null, signIn: { status: "needs_second_factor" } }, "AP-VERIFICATION"],
    [{ createdSessionId: null, signIn: { status: "needs_client_trust" } }, "AP-VERIFICATION"],
    [{ createdSessionId: null, signIn: { status: "needs_new_password" } }, "AP-PASSWORD"],
    [{ createdSessionId: null, signUp: { status: "missing_requirements", missingFields: ["email_address"] } }, "AP-PROFILE"],
    [{ createdSessionId: null, signUp: { status: "missing_requirements", missingFields: ["firstName"], unverifiedFields: ["email_address"] } }, "AP-VERIFICATION"],
  ] as const)("gives bounded recovery without navigating or bypassing requirements: %j", async (result, reference) => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    const f = componentFixture(), onError = vi.fn(), onSuccess = vi.fn(), onBusy = vi.fn();
    f.start.mockResolvedValueOnce(result as unknown as AppleFlowResult);
    let tree!: ReturnType<typeof create>;
    await act(async () => { tree = create(React.createElement(f.Component, {
      mode: "sign_in", disabled: false, onBusy, onError, onSuccess,
    })); });
    await act(async () => tree.root.findByType("AppleButton").props.onPress());
    expect(onError).toHaveBeenLastCalledWith(expect.stringContaining(reference));
    expect(onBusy).toHaveBeenLastCalledWith(false);
    expect(onSuccess).not.toHaveBeenCalled();
    expect(f.events.logSignUp).not.toHaveBeenCalled();
    expect(f.events.logLogin).not.toHaveBeenCalled();
    expect(tree.root.findAllByType("TextInput")).toHaveLength(0);
    await act(async () => tree.root.findByType("AppleButton").props.onPress());
    expect(onSuccess).toHaveBeenCalledOnce();
    await act(async () => tree.unmount());
  });
  it("does not navigate or report success for pending session tasks, and retry stays usable", async () => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    const f = componentFixture(), onError = vi.fn(), onSuccess = vi.fn();
    f.start.mockResolvedValueOnce({ createdSessionId: "synthetic-session",
      signIn: { status: "complete", createdSessionId: "synthetic-session" },
      setActive: async ({ navigate }: any) => { await navigate({ session: { currentTask: { key: "reset_password" } } }); },
    });
    let tree!: ReturnType<typeof create>;
    await act(async () => { tree = create(React.createElement(f.Component, {
      mode: "sign_in", disabled: false, onBusy: vi.fn(), onError, onSuccess,
    })); });
    await act(async () => tree.root.findByType("AppleButton").props.onPress());
    expect(onError).toHaveBeenLastCalledWith(expect.stringContaining("AP-SESSION-TASK"));
    expect(onSuccess).not.toHaveBeenCalled();
    expect(f.events.logLogin).not.toHaveBeenCalled();
    await act(async () => tree.root.findByType("AppleButton").props.onPress());
    expect(onSuccess).toHaveBeenCalledOnce();
    await act(async () => tree.unmount());
  });
  it("ignores a second simultaneous tap while activation is pending and navigates once", async () => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    const f = componentFixture(), onSuccess = vi.fn();
    let resolve!: () => void;
    const activation = new Promise<void>(done => { resolve = done; });
    f.start.mockResolvedValueOnce({ createdSessionId: "synthetic-session",
      signIn: { status: "complete", createdSessionId: "synthetic-session" }, setActive: async () => activation });
    let tree!: ReturnType<typeof create>;
    await act(async () => { tree = create(React.createElement(f.Component, {
      mode: "sign_in", disabled: false, onBusy: vi.fn(), onError: vi.fn(), onSuccess,
    })); });
    const press = tree.root.findByType("AppleButton").props.onPress;
    await act(async () => { press(); press(); });
    expect(f.start).toHaveBeenCalledOnce();
    expect(onSuccess).not.toHaveBeenCalled();
    await act(async () => { resolve(); await activation; });
    expect(onSuccess).toHaveBeenCalledOnce();
    expect(f.events.logLogin).toHaveBeenCalledOnce();
    await act(async () => tree.unmount());
  });
  it.each([
    { createdSessionId: null, signIn: { status: "needs_new_password" } },
    { createdSessionId: null, signIn: { status: "needs_first_factor" } },
    { createdSessionId: null, signIn: { status: "needs_identifier" } },
    { createdSessionId: null },
  ])("does not silently discard an incomplete SDK result: %j", async result => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    const f = componentFixture(), onError = vi.fn(), onSuccess = vi.fn();
    f.start.mockResolvedValueOnce(result);
    let tree!: ReturnType<typeof create>;
    await act(async () => { tree = create(React.createElement(f.Component, {
      mode: "sign_in", disabled: false, onBusy: vi.fn(), onError, onSuccess,
    })); });
    await act(async () => tree.root.findByType("AppleButton").props.onPress());
    expect(onError.mock.calls.at(-1)?.[0]).toMatch(/Apple|password|sign-in/i);
    expect(onSuccess).not.toHaveBeenCalled();
    expect(f.events.logLogin).not.toHaveBeenCalled();
    await act(async () => tree.unmount());
  });
  it("does not start Apple until both pinned legacy resources are ready", async () => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    const f = componentFixture(false);
    let tree!: ReturnType<typeof create>;
    await act(async () => { tree = create(React.createElement(f.Component, {
      mode: "sign_in", disabled: false, onBusy: vi.fn(), onError: vi.fn(), onSuccess: vi.fn(),
    })); });
    expect(tree.root.findAllByType("AppleButton")).toHaveLength(0);
    expect(f.start).not.toHaveBeenCalled();
    await act(async () => tree.unmount());
  });
  it("retains successful activation usage if the auth transition unmounts the screen", async () => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    const f = componentFixture(), onSuccess = vi.fn();
    let resolve!: () => void;
    const pending = new Promise<void>(done => { resolve = done; });
    const setActive = vi.fn(() => pending);
    f.start.mockResolvedValueOnce({ createdSessionId: "synthetic-session",
      signIn: { status: "complete", createdSessionId: "synthetic-session" }, setActive });
    let tree!: ReturnType<typeof create>;
    await act(async () => { tree = create(React.createElement(f.Component, {
      mode: "sign_in", disabled: false, onBusy: vi.fn(), onError: vi.fn(), onSuccess,
    })); });
    await act(async () => tree.root.findByType("AppleButton").props.onPress());
    expect(setActive).toHaveBeenCalledOnce();
    await act(async () => tree.unmount());
    await act(async () => { resolve(); await pending; });
    expect(f.events.logLogin).toHaveBeenCalledExactlyOnceWith("apple");
    expect(onSuccess).not.toHaveBeenCalled();
  });
  it("does not report failed activation or cancellation; permits a subsequent successful retry", async () => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    const f = componentFixture(), onError = vi.fn(), onSuccess = vi.fn();
    f.start.mockResolvedValueOnce({ createdSessionId: null });
    let tree!: ReturnType<typeof create>;
    await act(async () => { tree = create(React.createElement(f.Component, {
      mode: "sign_in", disabled: false, onBusy: vi.fn(), onError, onSuccess,
    })); });
    await act(async () => tree.root.findByType("AppleButton").props.onPress());
    expect(onError).toHaveBeenCalledWith(null); expect(onSuccess).not.toHaveBeenCalled();
    await act(async () => tree.root.findByType("AppleButton").props.onPress());
    expect(onSuccess).toHaveBeenCalledOnce(); expect(f.events.logLogin).toHaveBeenCalledWith("apple");
    await act(async () => tree.unmount());
  });
  it("collects required profile information and only reports signup after actual session activation", async () => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    const f = componentFixture(), onSuccess = vi.fn();
    const update = vi.fn(async () => ({ status: "complete", createdSessionId: "synthetic-new-session" }));
    f.start.mockResolvedValueOnce({ createdSessionId: null, signUp: { status: "missing_requirements",
      missingFields: ["firstName"], update }, setActive: vi.fn(async () => {}) });
    let tree!: ReturnType<typeof create>;
    await act(async () => { tree = create(React.createElement(f.Component, {
      mode: "sign_up", disabled: false, onBusy: vi.fn(), onError: vi.fn(), onSuccess,
    })); });
    await act(async () => tree.root.findByType("AppleButton").props.onPress());
    expect(onSuccess).not.toHaveBeenCalled();
    await act(async () => tree.root.findByProps({ testID: "apple-profile-firstName" }).props.onChangeText("Synthetic"));
    await act(async () => tree.root.findByProps({ testID: "apple-profile-continue" }).props.onPress());
    expect(update).toHaveBeenCalledWith({ firstName: "Synthetic" });
    expect(onSuccess).toHaveBeenCalledOnce(); expect(f.events.logSignUp).toHaveBeenCalledWith("apple");
    await act(async () => tree.unmount());
  });
  it("keeps failed profile updates recoverable and permits cancelling without inventing a session", async () => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    const f = componentFixture(), onSuccess = vi.fn(), onError = vi.fn();
    const update = vi.fn(async () => { throw { message: "synthetic-private-detail" }; });
    f.start.mockResolvedValueOnce({ createdSessionId: null, signUp: { status: "missing_requirements",
      missingFields: ["firstName"], update }, setActive: vi.fn(async () => {}) });
    let tree!: ReturnType<typeof create>;
    await act(async () => { tree = create(React.createElement(f.Component, {
      mode: "sign_up", disabled: false, onBusy: vi.fn(), onError, onSuccess,
    })); });
    await act(async () => tree.root.findByType("AppleButton").props.onPress());
    await act(async () => tree.root.findByProps({ testID: "apple-profile-firstName" }).props.onChangeText("Synthetic"));
    await act(async () => tree.root.findByProps({ testID: "apple-profile-continue" }).props.onPress());
    expect(onError).toHaveBeenLastCalledWith(expect.stringContaining("AP-PROFILE-SAVE"));
    expect(onSuccess).not.toHaveBeenCalled();
    expect(f.events.logSignUp).not.toHaveBeenCalled();
    await act(async () => tree.root.findByProps({ testID: "apple-profile-cancel" }).props.onPress());
    expect(tree.root.findAllByType("TextInput")).toHaveLength(0);
    expect(tree.root.findByType("AppleButton")).toBeTruthy();
    expect(onError).toHaveBeenLastCalledWith(null);
    await act(async () => tree.unmount());
  });
  it("reports navigation failure distinctly, without undoing a genuinely activated session", async () => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    const f = componentFixture(), onError = vi.fn();
    let tree!: ReturnType<typeof create>;
    await act(async () => { tree = create(React.createElement(f.Component, {
      mode: "sign_in", disabled: false, onBusy: vi.fn(), onError,
      onSuccess: () => { throw new Error("synthetic navigation failure"); },
    })); });
    await act(async () => tree.root.findByType("AppleButton").props.onPress());
    expect(onError).toHaveBeenLastCalledWith(expect.stringContaining("AP-NAVIGATION"));
    expect(f.events.logLogin).toHaveBeenCalledOnce();
    await act(async () => tree.unmount());
  });
  it("activation failure leaves retry/email usable and emits no success events", async () => {
    (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
    const f = componentFixture(), onSuccess = vi.fn(), onError = vi.fn();
    f.start.mockResolvedValueOnce({ createdSessionId: "synthetic", signIn: { status: "complete", createdSessionId: "synthetic" },
      setActive: async () => { throw new Error("Never display provider/PII details"); } });
    let tree!: ReturnType<typeof create>;
    await act(async () => { tree = create(React.createElement(f.Component, {
      mode: "sign_in", disabled: false, onBusy: vi.fn(), onError, onSuccess,
    })); });
    await act(async () => tree.root.findByType("AppleButton").props.onPress());
    expect(onSuccess).not.toHaveBeenCalled();
    expect(f.events.logLogin).not.toHaveBeenCalled(); expect(f.events.logSignUp).not.toHaveBeenCalled();
    expect(onError).toHaveBeenLastCalledWith(expect.stringContaining("AP-ACTIVATE"));
    expect(tree.root.findByType("AppleButton")).toBeTruthy();
    await act(async () => tree.unmount());
  });
});
describe("Apple fixes remain preserved outside explicitly authorized measurement changes", () => {
  const base = "df3dd0b0ff5f10052446996487be47de3f3ace14";
  const original = (path: string) => execFileSync("git", ["show", `${base}:artifacts/summit-ready/${path}`], { encoding: "utf8" });
  it.each(["sign-in", "sign-up"])("preserves %s Apple token authentication while allowing reviewed email recovery and post-auth destinations", screen => {
    function withoutIOS(source: string) {
      // The previous whole-screen freeze predates the explicitly requested
      // signup/recovery revision. Keep the actual Apple authentication body
      // frozen, not the unrelated email form/copy. Executed Apple tests above
      // still cover first/returning, missing profile, cancellation/activation.
      const ast = ts.createSourceFile("auth.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
      let apple = "";
      function visit(node: ts.Node) {
        if (ts.isVariableDeclaration(node) && node.name.getText(ast) === "handleApple")
          apple = node.getText(ast);
        ts.forEachChild(node, visit);
      }
      visit(ast);
      expect(apple).not.toBe("");
      return apple
        .replace(/finishAuthentication\([^)]*\)/g, "finishAuthentication()")
        // This repair deliberately changes usage capture/handoff, not auth.
        .split("\n").filter(line => !line.includes('from "@/lib/analytics"')
          && !line.includes("RegistrationMeasurement")
          && !line.includes("registrationAttempt")
          && !line.includes("registrationSession")
          && !line.includes("completeRegistration")
          && !line.includes("// Preserve the existing usage handoff")
          && !line.includes("// (a privacy save intentionally")
          && !line.includes("const completeUsage =")
          && !line.includes("void completeUsage(")
          && !line.includes("void logSignUp(")
          && !line.includes("void logLogin(")
          && !line.includes('void logAnalyticsEvent("registration_attempt"')).join("\n");
    }
    const before = original(`app/(auth)/${screen}.tsx`);
    const after = readFileSync(join(app, `app/(auth)/${screen}.tsx`), "utf8");
    expect(after).toContain("<IOSAppleSignIn");
    expect(withoutIOS(after)).toBe(withoutIOS(before));
    const fallback = readFileSync(join(app, "components/IOSAppleSignIn.tsx"), "utf8");
    expect(fallback).toContain("return null"); expect(fallback).not.toMatch(/^import /m);
  });
  it("preserves photo wording, versions, signing and dependencies, allowing only the named Android screen plugin", () => {
    const before = JSON.parse(original("app.json")), after = JSON.parse(readFileSync(join(app, "app.json"), "utf8"));
    const text = after.expo.ios.infoPlist.NSPhotoLibraryUsageDescription;
    expect(text).toMatch(/profile or cover photo/); expect(text).toMatch(/community post/);
    expect(text).toMatch(/expedition journal/); expect(text).toMatch(/For example/);
    delete after.expo.ios.infoPlist.NSPhotoLibraryUsageDescription;
    after.expo.plugins = after.expo.plugins.filter((plugin: unknown) => plugin !== "./plugins/withManualAndroidScreens.js");
    expect(after).toEqual(before);
    for (const file of ["eas.json", "package.json", "react-native.config.js"]) {
      // Preserve the current reviewed build102 configuration, including its
      // later internal-only selectors; do not demand the older iOS repair's EAS.
      const current = readFileSync(join(app, file), "utf8");
      const preserved = execFileSync("git", [
        "show", `b08bc4c3fcd0f80faf7d427225c94dc47f21c3ce:artifacts/summit-ready/${file}`,
      ], { encoding: "utf8" });
      if (file === "package.json") {
        const actual = JSON.parse(current);
        // The approved Legacy workspace library is JS-only. Continue asserting
        // exact equality for every pre-existing dependency/native setting.
        expect(actual.devDependencies["@workspace/mountain-legacy"]).toBe("workspace:*");
        delete actual.devDependencies["@workspace/mountain-legacy"];
        // Unsaved Legacy forms use the navigator's supported removal guard.
        // This declares the exact same JS package already shipped by Router;
        // it must not upgrade or introduce a different navigation runtime.
        const routerRequire = createRequire(require.resolve("expo-router/package.json"));
        const shippedNavigation = routerRequire("@react-navigation/native/package.json");
        expect(actual.dependencies["@react-navigation/native"]).toBe("7.2.2");
        expect(shippedNavigation.version).toBe(actual.dependencies["@react-navigation/native"]);
        delete actual.dependencies["@react-navigation/native"];
        expect(actual).toEqual(JSON.parse(preserved));
      } else expect(current).toBe(preserved);
    }
    expect(execFileSync("git", ["rev-parse", "review/android-native-68d2fc00"], { encoding: "utf8" }).trim())
      .toBe("de508f6a051494dacb7a55cf89426bbb2c285bce");
  });
});
