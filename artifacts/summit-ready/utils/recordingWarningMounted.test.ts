import React from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createBackgroundGpsDiagnostics, GPS_WARNING_TEXT } from "./backgroundGpsDiagnostics";

// Mount the EXACT warning hook and both JSX branches extracted from the actual
// recorder source, not a hand-copied approximation. The whole map/GPS screen is
// intentionally not mounted. Native AppState/storage are synthetic.
const source = readFileSync(new URL("../app/hike-tracking.tsx", import.meta.url), "utf8");
const ast = ts.createSourceFile("hike-tracking.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const expressions: ts.JsxExpression[] = [];
function visit(node: ts.Node) {
  if (ts.isJsxExpression(node) && node.expression &&
      node.expression.getText(ast).startsWith("backgroundWarning &&")) expressions.push(node);
  ts.forEachChild(node, visit);
}
visit(ast);
if (expressions.length !== 2) throw Error("Recorder warning source changed: update extraction explicitly");
const start = source.indexOf("  const [backgroundWarning,");
const end = source.indexOf("  const stageSnapshotRef", start);
if (start < 0 || end < 0) throw Error("Recorder warning hook boundary missing");
const hook = source.slice(start, end);
function compile(expression: ts.JsxExpression, gps: any, appState: any, readActive: any) {
  const compiled = ts.transpileModule(`
    function Warning({ owner, route }) {
      const userId = owner;
      const routeIdRef = useRef(route); routeIdRef.current = route;
      const mapTopInset = 0, permDenied = false;
      const T = { card: "#111111", orange: "#ff9900", text: "#ffffff" };
      ${hook}
      return <Root>${expression.getText(ast)}</Root>;
    }
    return Warning;
  `, { compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.React } }).outputText;
  return new Function("React", "useState", "useRef", "useEffect", "backgroundGps",
    "AppState", "readBackgroundActiveHike", "GPS_WARNING_TEXT",
    "View", "Text", "TouchableOpacity", "Root", compiled)(
    React, React.useState, React.useRef, React.useEffect, gps, appState, readActive,
    GPS_WARNING_TEXT, "View", "Text", "Touch", "Root");
}
function deferred<T>() {
  let resolve!: (value: T) => void;
  return { promise: new Promise<T>(r => { resolve = r; }), resolve: (value: T) => resolve(value) };
}

describe.each(expressions.map((expression, i) => [i === 0 ? "finished" : "recording", expression] as const))(
  "mounted recorder warning: %s", (_branch, expression) => {
    let tree: ReactTestRenderer, gps: ReturnType<typeof createBackgroundGpsDiagnostics>;
    let current: { userId: string; routeId: string };
    let Warning: React.ComponentType<any>, appState: any;
    let failPoints = false;
    const events = new Set<(state: string) => void>();
    const reports: string[] = [];
    const mounted = () => JSON.stringify(tree.toJSON());
    async function fail(code: "point-storage-error" | "background-task-error") {
      failPoints = code === "point-storage-error";
      await gps.handle(code === "background-task-error" ? { error: {} } : {
        data: { locations: [{ timestamp: 1, coords: {
          latitude: 1, longitude: 1, altitude: 1, speed: null, accuracy: 1,
        } }] },
      }, async () => ({ ...current, status: "tracking" }), () => "synthetic-points");
    }
    async function update(owner: string | null, route: string) {
      await act(async () => { tree.update(React.createElement(Warning, { owner, route })); });
    }
    beforeEach(async () => {
      vi.useFakeTimers(); (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
      reports.length = 0; events.clear();
      failPoints = false;
      const storage = new Map<string, string>();
      gps = createBackgroundGpsDiagnostics({
        getItem: async key => storage.get(key) ?? null,
        setItem: async (key, value) => {
          if (failPoints && key === "synthetic-points") throw Error("synthetic point storage failure");
          storage.set(key, value);
        },
        removeItem: async key => { storage.delete(key); },
      }, code => reports.push(code));
      current = { userId: "warning-a", routeId: "route-a" };
      appState = {
        currentState: "active",
        addEventListener: (_: string, fn: (state: string) => void) => {
          events.add(fn); return { remove: () => events.delete(fn) };
        },
      };
      Warning = compile(expression, gps, appState, async () => current);
      await act(async () => {
        tree = create(React.createElement(Warning, { owner: "warning-a", route: "route-a" }));
      });
    });
    afterEach(async () => { await act(async () => tree.unmount()); vi.useRealTimers(); });

    it("shows a fixed warning only for its recording owner and route", async () => {
      await fail("point-storage-error");
      await act(async () => { await vi.advanceTimersByTimeAsync(5_000); });
      expect(mounted()).toContain(GPS_WARNING_TEXT);
      current = { userId: "warning-b", routeId: "route-b" };
      await update("warning-b", "route-b");
      expect(mounted()).not.toContain(GPS_WARNING_TEXT);
      await update(null, "route-b");
      expect(mounted()).not.toContain(GPS_WARNING_TEXT);
      expect(reports).toEqual(["point-storage-error"]);
    });

    it("does not show a warning read that resolves after account switch", async () => {
      const delayed = deferred<any>();
      const read = vi.spyOn(gps, "read").mockReturnValueOnce(delayed.promise);
      await act(async () => { await vi.advanceTimersByTimeAsync(5_000); });
      expect(read).toHaveBeenCalled();
      current = { userId: "warning-b", routeId: "route-b" };
      await update("warning-b", "route-b");
      await act(async () => { delayed.resolve({
        codes: ["point-storage-error"], firstAt: 1, dismissed: false,
      }); });
      expect(mounted()).not.toContain(GPS_WARNING_TEXT);
    });

    it("does not show a warning from the prior route for the same account", async () => {
      await fail("point-storage-error");
      await act(async () => { await vi.advanceTimersByTimeAsync(5_000); });
      expect(mounted()).toContain(GPS_WARNING_TEXT);
      current = { userId: "warning-a", routeId: "route-b" };
      await update("warning-a", "route-b");
      expect(mounted()).not.toContain(GPS_WARNING_TEXT);
      await act(async () => { await vi.advanceTimersByTimeAsync(5_000); });
      expect(mounted()).not.toContain(GPS_WARNING_TEXT);
    });

    it("does not let a delayed dismissal clear another owner's warning", async () => {
      await fail("point-storage-error");
      await act(async () => { await vi.advanceTimersByTimeAsync(5_000); });
      const delayed = deferred<void>();
      vi.spyOn(gps, "dismiss").mockReturnValueOnce(delayed.promise);
      const buttons = tree.root.findAllByType("Touch" as any);
      // The finished branch has no dismissal control; exercise its actual
      // visibility gate while the other recording owns an outstanding dismiss.
      if (buttons.length) await act(async () => { buttons[0].props.onPress(); });
      current = { userId: "warning-b", routeId: "route-b" };
      await update("warning-b", "route-b");
      await fail("background-task-error");
      await act(async () => { await vi.advanceTimersByTimeAsync(5_000); });
      expect(mounted()).toContain(GPS_WARNING_TEXT);
      await act(async () => { delayed.resolve(); });
      expect(mounted()).toContain(GPS_WARNING_TEXT);
    });

    it("defers visibility while backgrounded and refreshes on foreground without repeated reports", async () => {
      appState.currentState = "background";
      await fail("background-task-error");
      await fail("background-task-error");
      await act(async () => { await vi.advanceTimersByTimeAsync(10_000); });
      expect(mounted()).not.toContain(GPS_WARNING_TEXT);
      await act(async () => {
        appState.currentState = "active";
        for (const callback of events) callback("active");
      });
      expect(mounted()).toContain(GPS_WARNING_TEXT);
      expect(reports).toEqual(["background-task-error"]);
      expect(mounted()).not.toContain("warning-a");
      expect(mounted()).not.toContain("route-a");
    });

    it("keeps dismissal scoped and does not resurrect it on polling", async () => {
      await fail("point-storage-error");
      await act(async () => { await vi.advanceTimersByTimeAsync(5_000); });
      const buttons = tree.root.findAllByType("Touch" as any);
      if (buttons.length) await act(async () => { buttons[0].props.onPress(); });
      else await act(async () => { await gps.dismiss("warning-a", "route-a"); });
      await act(async () => { await vi.advanceTimersByTimeAsync(5_000); });
      expect(mounted()).not.toContain(GPS_WARNING_TEXT);
      await fail("background-task-error");
      await act(async () => { await vi.advanceTimersByTimeAsync(5_000); });
      expect(mounted()).toContain(GPS_WARNING_TEXT);
    });
  },
);
