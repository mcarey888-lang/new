vi.mock("expo-router", () => ({ useFocusEffect: (callback: () => () => void) => { wire.focus = callback; } }));
vi.mock("react", () => ({ useCallback: (callback: unknown) => callback }));
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { beforeEach, describe, expect, it, vi } from "vitest";

const wire = vi.hoisted(() => ({
  store: new Map<string, string>(), sent: [] as Record<string, unknown>[],
  focus: null as null | (() => () => void),
  state: null as null | ((state: string) => void),
  sdk: { setAnalyticsCollectionEnabled: vi.fn(async (_value: boolean) => {}),
    setConsent: vi.fn(async (_value: unknown) => {}), resetAnalyticsData: vi.fn(async () => {}),
    logEvent: vi.fn(async (_name: string, _params: unknown) => {}),
    logScreenView: vi.fn(async (_params: unknown) => {}) },
}));
vi.mock("react-native", () => ({ Platform: { OS: "android" }, AppState: {
  currentState: "active",
  addEventListener: (_event: string, callback: (state: string) => void) => {
    wire.state = callback; return { remove: vi.fn() };
  },
} }));
vi.mock("expo-constants", () => ({ default: { executionEnvironment: "standalone", appOwnership: null } }));
vi.mock("expo-crypto", () => ({ randomUUID: () => "synthetic-generation" }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: {
  getItem: async (key: string) => wire.store.get(key) ?? null,
  setItem: async (key: string, value: string) => { wire.store.set(key, value); },
  removeItem: async (key: string) => { wire.store.delete(key); },
  multiRemove: async (keys: string[]) => keys.forEach(key => wire.store.delete(key)),
} }));
vi.mock("@react-native-firebase/analytics", () => ({ default: () => wire.sdk }));
const app = join(import.meta.dirname, "..");
const sdkRoot = join(app, "node_modules/@react-native-firebase/analytics");
const javaSource = readFileSync(join(sdkRoot, "android/src/main/java/io/invertase/firebase/analytics/UniversalFirebaseAnalyticsModule.java"), "utf8");
const javaConsentKeys = [...javaSource.matchAll(/consentSettings\.getBoolean\("([^"]+)"\)/g)].map(match => match[1]);
// Bundle.getBoolean(key) returns false for an absent key. This is an explicit
// source-derived model, NOT execution of Java, Firebase, Android or a provider.
function nativeConsentRead(payload: Record<string, unknown>) {
  return Object.fromEntries(javaConsentKeys.map(key => [key, payload[key] === true]));
}
function installedSDKSetConsent() {
  const source = readFileSync(join(sdkRoot, "lib/namespaced.ts"), "utf8");
  const file = ts.createSourceFile("sdk.ts", source, ts.ScriptTarget.Latest, true);
  let method = "";
  function visit(node: ts.Node) {
    if (ts.isMethodDeclaration(node) && node.name.getText(file) === "setConsent") method = node.getText(file);
    ts.forEachChild(node, visit);
  }
  visit(file);
  if (!method) throw new Error("Pinned SDK setConsent method missing");
  const compiled = ts.transpileModule(`const owner = { ${method} }; owner.setConsent`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
  }).outputText;
  const actual = runInNewContext(compiled, {
    isObject: (value: unknown) => !!value && typeof value === "object",
    isBoolean: (value: unknown) => typeof value === "boolean",
    isOneOf: (value: unknown, values: unknown[]) => values.includes(value),
  });
  return (value: unknown) => actual.call({ native: { setConsent: async (payload: Record<string, unknown>) => {
    wire.sent.push(payload);
  } } }, value);
}
beforeEach(() => {
  vi.resetModules(); vi.clearAllMocks(); wire.store.clear(); wire.sent = [];
  wire.focus = null; wire.state = null;
  wire.sdk.setConsent.mockImplementation(installedSDKSetConsent());
  vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("No external traffic is permitted"); }));
});
describe("Firebase25.1.0 actual JS consent method and source-derived Android bridge contract", () => {
  it("reproduces the old permanently rejected initialization promise after a transient failure", async () => {
    const old = execFileSync("git", ["show", "de508f6a051494dacb7a55cf89426bbb2c285bce:artifacts/summit-ready/lib/privacy.ts"], { encoding: "utf8" });
    const source = ts.createSourceFile("old.ts", old, ts.ScriptTarget.Latest, true);
    const declaration = source.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === "initialiseNativePrivacy");
    if (!declaration) throw new Error("Original initialization function absent");
    const queueNative = vi.fn().mockRejectedValueOnce(new Error("Synthetic transient failure")).mockResolvedValue(undefined);
    const compiled = ts.transpileModule(`let nativeInitialisation;\n${declaration.getText(source).replace("export function", "function")}\ninitialiseNativePrivacy;`, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
    }).outputText;
    const initialise = runInNewContext(compiled, { privacyReady: Promise.resolve(), queueNative, exports: {} });
    await expect(initialise()).rejects.toThrow("transient");
    await expect(initialise()).rejects.toThrow("transient");
    expect(queueNative).toHaveBeenCalledTimes(1);
  });
  it("reproduces build99's accepted camelCase payload leaving native analytics_storage denied", async () => {
    expect(JSON.parse(readFileSync(join(sdkRoot, "package.json"), "utf8")).version).toBe("25.1.0");
    expect(javaConsentKeys).toEqual(["analytics_storage", "ad_storage", "ad_user_data", "ad_personalization"]);
    const old = execFileSync("git", ["show", "de508f6a051494dacb7a55cf89426bbb2c285bce:artifacts/summit-ready/lib/privacy.ts"], { encoding: "utf8" });
    const source = ts.createSourceFile("old.ts", old, ts.ScriptTarget.Latest, true);
    let literal = "";
    function visit(node: ts.Node) {
      if (ts.isCallExpression(node) && node.expression.getText(source) === "sdk.setConsent")
        literal = node.arguments[0].getText(source);
      ts.forEachChild(node, visit);
    }
    visit(source);
    const payload = runInNewContext(`(${literal})`, { optionalAllowed: () => true });
    await wire.sdk.setConsent(payload);
    expect(wire.sent[0]).toHaveProperty("analyticsStorage", true);
    expect(nativeConsentRead(wire.sent[0]).analytics_storage).toBe(false);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("grants analytics only after opt-in, preserves every denied ad purpose, and denies/reset on withdrawal", async () => {
    const privacy = await import("../lib/privacy");
    await privacy.initialiseNativePrivacy();
    expect(nativeConsentRead(wire.sent.at(-1)!)).toEqual({
      analytics_storage: false, ad_storage: false, ad_user_data: false, ad_personalization: false,
    });
    await privacy.saveUsagePrivacyChoice(true);
    expect(nativeConsentRead(wire.sent.at(-1)!)).toEqual({
      analytics_storage: true, ad_storage: false, ad_user_data: false, ad_personalization: false,
    });
    expect(wire.sdk.setAnalyticsCollectionEnabled).toHaveBeenLastCalledWith(true);
    await privacy.saveUsagePrivacyChoice(false);
    expect(nativeConsentRead(wire.sent.at(-1)!).analytics_storage).toBe(false);
    expect(wire.sdk.setAnalyticsCollectionEnabled).toHaveBeenLastCalledWith(false);
    expect(wire.sdk.resetAnalyticsData).toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });
  it("restores the grant after a cold JS restart without replaying any earlier app actions", async () => {
    let privacy = await import("../lib/privacy");
    await privacy.saveUsagePrivacyChoice(true);
    vi.resetModules();
    privacy = await import("../lib/privacy"); await privacy.privacyReady;
    const analytics = await import("../lib/analytics");
    await analytics.logAnalyticsEvent("membership_options_viewed");
    expect(nativeConsentRead(wire.sent.at(-1)!).analytics_storage).toBe(true);
    expect(wire.sdk.logEvent).toHaveBeenCalledExactlyOnceWith("membership_options_viewed", {});
    await privacy.saveUsagePrivacyChoice(false);
    vi.resetModules();
    privacy = await import("../lib/privacy"); await privacy.privacyReady;
    const declined = await import("../lib/analytics");
    await declined.logAnalyticsEvent("paywall_viewed", { tier: "pro" });
    expect(wire.sdk.logEvent).toHaveBeenCalledTimes(1);
    expect(fetch).not.toHaveBeenCalled();
  });
  it.each([
    ["subscription.tsx", "membership_options_viewed"],
    ["paywall.tsx", "paywall_viewed"],
  ])("executes the actual %s event only on a new post-consent visit", async (screen, eventName) => {
    const file = ts.createSourceFile(screen, readFileSync(join(app, "app", screen), "utf8"),
      ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    let callback = "";
    let focusCall = "";
    function visit(node: ts.Node) {
      if (ts.isCallExpression(node) && node.expression.getText(file) === "useEffect" &&
          node.arguments[0]?.getText(file).includes(`logAnalyticsEvent("${eventName}"`))
        callback = node.arguments[0].getText(file);
      if (ts.isCallExpression(node) && node.expression.getText(file) === "useUsageVisit" &&
          ts.isStringLiteral(node.arguments[0]) && node.arguments[0].text === eventName)
        focusCall = node.getText(file);
      ts.forEachChild(node, visit);
    }
    visit(file); expect(callback || focusCall).not.toBe("");
    const privacy = await import("../lib/privacy"); await privacy.privacyReady;
    const analytics = await import("../lib/analytics");
    const calls: Promise<void>[] = [];
    const compiled = ts.transpileModule(focusCall
      ? `${focusCall};` : `const visit = ${callback}; visit`, {
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
    }).outputText;
    const actualVisit = runInNewContext(compiled, { tier: "pro", trigger: "synthetic",
      useUsageVisit: analytics.useUsageVisit,
      logAnalyticsEvent: (...args: Parameters<typeof analytics.logAnalyticsEvent>) => {
        const pending = analytics.logAnalyticsEvent(...args); calls.push(pending); return pending;
      } });
    // Execute the real focus hook, not a rewritten approximation of its event.
    let cleanup: (() => void) | undefined;
    const mounted = focusCall ? () => { cleanup?.(); cleanup = wire.focus!(); } : actualVisit;
    mounted(); await Promise.all(calls); await new Promise(resolve => setTimeout(resolve, 0)); calls.length = 0;
    expect(wire.sdk.logEvent).not.toHaveBeenCalled();
    await privacy.saveUsagePrivacyChoice(true);
    expect(wire.sdk.logEvent).not.toHaveBeenCalled(); // No retroactive replay.
    mounted(); await Promise.all(calls);
    await vi.waitFor(() => expect(wire.sdk.logEvent).toHaveBeenCalledTimes(1));
    expect(wire.sdk.logEvent.mock.calls[0][0]).toBe(eventName);
    expect(nativeConsentRead(wire.sent.at(-1)!).analytics_storage).toBe(true);
    if (focusCall) {
      wire.state!("background"); expect(wire.sdk.logEvent).toHaveBeenCalledTimes(1);
      wire.state!("active");
      await vi.waitFor(() => expect(wire.sdk.logEvent).toHaveBeenCalledTimes(2));
      wire.state!("active"); expect(wire.sdk.logEvent).toHaveBeenCalledTimes(2);
      cleanup?.();
    }
    expect(fetch).not.toHaveBeenCalled();
  });
});
