import React from "react";
import TestRenderer, { act } from "react-test-renderer";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CACHE_WINDOW_MS, tileKey, tilesForRoute } from "../../utils/dayCache";
const f = vi.hoisted(() => ({
  lease: null as any, error: null as string | null,
  app: null as null | ((state: string) => void),
}));
vi.mock("../../hooks/useOsDayMap.native", () => ({ useOsDayMap: () => ({ lease: f.lease, error: f.error }) }));
vi.mock("react-native", () => ({
  AppState: { currentState: "active", addEventListener: (_: string, fn: typeof f.app) => { f.app = fn; return { remove() {} }; } },
  Image: "Image", Text: "Text", TouchableOpacity: "Button", View: "View",
  StyleSheet: { create: (value: any) => value, absoluteFill: {} },
  PanResponder: { create: () => ({ panHandlers: {} }) },
}));
vi.mock("react-native-svg", () => ({ default: "Svg", Circle: "Circle", Polyline: "Polyline" }));
import { OfflineRasterMap } from "./OfflineRasterMap";
const route = [{ latitude: 54.55, longitude: -3.1 }, { latitude: 54.551, longitude: -3.101 }];
const time = 1_800_000_000_000;
let renderer: TestRenderer.ReactTestRenderer;
beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers(); vi.setSystemTime(time);
  f.error = null;
  f.lease = { path: "file:///synthetic-local/lease/", createdAt: time, expiresAt: time + CACHE_WINDOW_MS,
    cache: new Map(tilesForRoute(route).map(t => [tileKey(t.z, t.x, t.y), { ...t, bytes: 100, fetchedAt: time }])) };
});
afterEach(async () => {
  if (renderer) await act(async () => renderer.unmount());
  vi.useRealTimers();
});
const mount = async () => act(async () => {
  renderer = TestRenderer.create(<OfflineRasterMap route={route} position={route[0]} recorded={route} />);
});
describe("actual native 2D renderer source", () => {
  it("renders only local file images plus route and measured GPS overlays without a WebView or remote source", async () => {
    await mount();
    const images = renderer.root.findAllByType("Image");
    expect(images.length).toBeGreaterThan(0);
    images.forEach(image => expect(image.props.source.uri).toMatch(/^file:\/\/\/synthetic-local\/lease\/\d+\/\d+\/\d+$/));
    expect(renderer.root.findAllByType("Polyline")).toHaveLength(2);
    expect(renderer.root.findAllByType("Circle")).toHaveLength(1);
    expect(renderer.root.findAllByType("WebView")).toHaveLength(0);
  });
  it("has no online fallback for a missing tile", async () => {
    f.lease.cache = new Map(); await mount();
    expect(renderer.root.findAllByType("Image")).toHaveLength(0);
    expect(JSON.stringify(renderer.toJSON())).toContain("Outside downloaded coverage");
  });
  it("removes images before expiry while retaining route/GPS drawing", async () => {
    await mount();
    await act(async () => { vi.setSystemTime(time + CACHE_WINDOW_MS - 1000); vi.advanceTimersByTime(1000); });
    expect(renderer.root.findAllByType("Image")).toHaveLength(0);
    expect(renderer.root.findAllByType("Polyline")).toHaveLength(2);
  });
  it("hides tiles on clock rollback and on backgrounding", async () => {
    await mount();
    await act(async () => { vi.setSystemTime(time - 5000); vi.advanceTimersByTime(1000); });
    expect(renderer.root.findAllByType("Image")).toHaveLength(0);
    await act(async () => { vi.setSystemTime(time + 1000); vi.advanceTimersByTime(1000); f.app?.("background"); });
    expect(renderer.root.findAllByType("Image")).toHaveLength(0);
  });
  it("offers honest failure and route-only UI when storage has failed", async () => {
    f.lease = null; f.error = "synthetic failure"; await mount();
    expect(renderer.root.findAllByType("Image")).toHaveLength(0);
    expect(JSON.stringify(renderer.toJSON())).toContain("Map storage unavailable");
  });
  it("shows decode failures without claiming that the map recovered", async () => {
    await mount();
    await act(async () => renderer.root.findAllByType("Image")[0].props.onError());
    expect(JSON.stringify(renderer.toJSON())).toContain("Map file unreadable");
  });
});
