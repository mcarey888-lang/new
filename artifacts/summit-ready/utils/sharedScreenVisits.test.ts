import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { primaryTabTarget } from "./navigationTargets";

const f = vi.hoisted(() => ({
  state: "active", path: "/(expedition)/base-camp", nav: null as any,
  listeners: new Set<(state: string) => void>(),
  sdk: { setConsent: vi.fn(), setAnalyticsCollectionEnabled: vi.fn(), resetAnalyticsData: vi.fn(),
    logScreenView: vi.fn(), logEvent: vi.fn() },
}));
vi.mock("react-native", () => ({ Platform: { OS: "android" }, AppState: {
  get currentState() { return f.state; },
  addEventListener: (_: string, listener: (state: string) => void) => {
    f.listeners.add(listener); return { remove: () => f.listeners.delete(listener) };
  },
} }));
// Execute installed Expo Router useFocusEffect, not a replacement effect.
// Only the navigation object is synthetic; this is not a native navigator test.
vi.mock("expo-router", async () => {
  const React = await import("react");
  const { readFileSync } = await import("node:fs");
  const { createRequire } = await import("node:module");
  const { runInNewContext } = await import("node:vm");
  const require = createRequire(import.meta.url);
  const module = { exports: {} };
  runInNewContext(readFileSync(require.resolve("expo-router/build/useFocusEffect"), "utf8"), {
    exports: module.exports, module, process: { env: { NODE_ENV: "production" } }, console,
    require: (id: string) => {
      if (id === "react") return React;
      if (id === "./link/useLoadedNavigation") return { useOptionalNavigation: () => f.nav };
      if (id === "./useNavigation") return { useNavigation: () => f.nav };
      throw new Error(`Unexpected Expo hook dependency ${id}`);
    },
  });
  return module.exports;
});
vi.mock("expo-constants", () => ({ default: { executionEnvironment: "standalone" } }));
vi.mock("expo-crypto", () => ({ randomUUID: () => "synthetic" }));
vi.mock("@react-native-firebase/analytics", () => ({ default: () => f.sdk }));
vi.mock("@react-native-async-storage/async-storage", () => ({ default: {
  getItem: async () => JSON.stringify({ version: 1, analytics: true, advertising: false }),
} }));
const source = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const screenName = (path: string) => {
  const name = source(path).match(/useScreenView\("([^"]+)"\)/)?.[1];
  if (!name) throw new Error(`Missing actual screen hook in ${path}`);
  return name;
};
let tree: ReactTestRenderer | undefined;
beforeEach(() => {
  vi.resetModules(); vi.clearAllMocks();
  f.state = "active"; f.path = "/(expedition)/base-camp"; f.listeners.clear();
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal("fetch", vi.fn(() => { throw new Error("Network forbidden"); }));
});
afterEach(async () => {
  if (tree) await act(async () => tree!.unmount());
  tree = undefined; expect(fetch).not.toHaveBeenCalled(); vi.unstubAllGlobals();
});

describe("shared route screen ownership", () => {
  it("runs installed focus logic over actual Explore/Expeditions targets without redraw/nested-wrapper duplication", async () => {
    const analytics = await import("../lib/analytics");
    const entries = [
      ["/(expedition)/base-camp", screenName("app/(expedition)/base-camp.tsx")],
      [primaryTabTarget("explore", "expedition", "synthetic"), screenName("app/(tabs)/explore.tsx")],
      [primaryTabTarget("expeditions", "expedition", "synthetic"), screenName("components/ExpeditionMountainsScreen.tsx")],
      [primaryTabTarget("you", "expedition", "synthetic"), "expedition_profile"],
    ];
    expect(source("app/(expedition)/mountains.tsx")).not.toContain("useScreenView");
    expect(source("app/(expedition)/profile.tsx")).toContain('screenName="expedition_profile"');
    expect(source("app/(expedition)/profile.tsx")).not.toContain("useScreenView");
    expect(source("app/(tabs)/account.tsx").match(/useScreenView\(/g)).toHaveLength(1);
    const navs = entries.map(([path]) => {
      const events = { focus: new Set<() => void>(), blur: new Set<() => void>() };
      return { isFocused: () => f.path === path, events,
        addListener: (event: "focus" | "blur", callback: () => void) => {
          events[event].add(callback); return () => events[event].delete(callback);
        } };
    });
    function Screen({ index }: { index: number }) {
      f.nav = navs[index];
      analytics.useScreenView(entries[index][1]);
      return null;
    }
    const view = () => React.createElement(React.Fragment, null,
      entries.map((_, index) => React.createElement(Screen, { index, key: index })));
    await act(async () => { tree = create(view()); });
    async function visit(index: number) {
      await act(async () => {
        const previous = entries.findIndex(([path]) => path === f.path);
        f.path = entries[index][0];
        navs[previous].events.blur.forEach(listener => listener());
        navs[index].events.focus.forEach(listener => listener());
        // A second nested/initial focus notification must not rerun the hook.
        navs[index].events.focus.forEach(listener => listener());
        tree!.update(view());
      });
    }
    await visit(1); await visit(2); await visit(3); await visit(1);
    for (const state of ["background", "active"]) await act(async () => {
      f.state = state; f.listeners.forEach(listener => listener(state));
    });
    expect(f.sdk.logScreenView.mock.calls.map(([payload]) => payload.screen_name)).toEqual([
      "expedition_base_camp", "explore", "virtual_tab", "expedition_profile", "explore", "explore",
    ]);
  });

  it("writes one Android-only manual-screen manifest override, retaining other settings", () => {
    const module = { exports: {} as any };
    const config = { ios: { supportsTablet: false }, android: { package: "synthetic.package" } };
    let manifestMod: any;
    runInNewContext(source("plugins/withManualAndroidScreens.js"), {
      module, require: () => ({ withAndroidManifest: (value: unknown, mod: unknown) => {
        manifestMod = mod; return value;
      } }),
    });
    expect(module.exports(config)).toBe(config);
    const manifest = { $: {}, application: [{ "meta-data": [
      { $: { "android:name": "google_analytics_automatic_screen_reporting_enabled", "android:value": "true" } },
      { $: { "android:name": "unrelated", "android:value": "preserved" } },
    ] }] };
    manifestMod({ modResults: { manifest } });
    module.exports.applyManualAndroidScreens(manifest);
    expect(manifest.application[0]["meta-data"]).toEqual([
      { $: { "android:name": "unrelated", "android:value": "preserved" } },
      { $: { "android:name": "google_analytics_automatic_screen_reporting_enabled",
        "android:value": "false", "tools:replace": "android:value" } },
    ]);
    expect(config.ios).toEqual({ supportsTablet: false });
    const app = JSON.parse(source("app.json"));
    expect(app.expo.plugins).toContain("./plugins/withManualAndroidScreens.js");
    const require = createRequire(import.meta.url);
    const gradle = readFileSync(require.resolve("@react-native-firebase/analytics/package.json")
      .replace("package.json", "android/build.gradle"), "utf8");
    expect(gradle).toContain("isFlagEnabled('google_analytics_automatic_screen_reporting_enabled', true)");
  });
});
