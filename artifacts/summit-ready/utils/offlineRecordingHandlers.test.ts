import { readFileSync } from "node:fs";
import ts from "typescript";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { serializeRecordedHikeWrite } from "./recordedHikeWrites";
import { upsertByActivityId } from "./activityReliability";
import { accessFromEntitlements } from "@workspace/membership";
const disk = vi.hoisted(() => new Map<string, string>());
vi.mock("@react-native-async-storage/async-storage", () => ({ default: {
  getItem: async (key: string) => disk.get(key) ?? null,
  setItem: async (key: string, value: string) => { disk.set(key, value); },
} }));
import { queueRecordedHikeSync } from "./recordedHikeSync";
import { readOutbox, retrySyncOutbox } from "./syncOutbox";

/** Execute the actual callback, not a reimplementation of the save algorithm. */
function callback(path: string, name: string, scope: Record<string, unknown>) {
  const text = readFileSync(new URL(path, import.meta.url), "utf8");
  const ast = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  let expression: ts.Node | undefined;
  function visit(node: ts.Node) {
    if (ts.isFunctionDeclaration(node) && node.name?.text === name) expression = node;
    if (ts.isVariableDeclaration(node) && node.name.getText(ast) === name &&
      node.initializer && ts.isCallExpression(node.initializer))
      expression = node.initializer.arguments[0];
    ts.forEachChild(node, visit);
  }
  visit(ast);
  if (!expression) throw new Error(`Actual callback not found: ${name}`);
  const js = ts.transpileModule(`const actual = ${expression.getText(ast).replace(/^export /, "")};`, {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
  return new Function("scope", `with (scope) { ${js}; return actual; }`)(scope);
}
beforeEach(() => {
  disk.clear();
  vi.stubGlobal("fetch", vi.fn(() => { throw Error("Unexpected network access"); }));
});

describe("actual local recording callbacks with disposable storage", () => {
  function saveFixture() {
    const items = { current: [] as any[] };
    const storage = { setItem: vi.fn(async (key: string, raw: string) => { disk.set(key, raw); }) };
    const owner = { current: "user_A" };
    const save = callback("../context/AppContext.tsx", "logExploreHike", {
      serializeRecordedHikeWrite, upsertByActivityId, queueRecordedHikeSync, retrySyncOutbox,
      EXPLORE_HIKES_KEY: "summitready_explore_hikes_user_A",
      hikeStorageOwnerRef: owner, _uid: "user_A", userId: "user_A",
      exploreHikesRef: items, AsyncStorage: storage, getToken: async () => null,
      deletedRecordingIds: async () => new Set(),
      setExploreHikes: vi.fn(), readinessScore: 0, summitGoal: null,
      sessions: [], submittedPlanSessions: {}, unlockedAchievements: [],
      checkAndNotifyAchievements: vi.fn(),
    });
    return { save, items, storage, owner };
  }
  const hike = {
    activityId: "offline-hike-A", audience: "private", sharingIntentConfirmed: true,
    name: "Offline fixture", date: "2026-11-09T00:00:00Z", distance: 1,
    elevationGain: 10, timeTaken: 20, recordingDurationSeconds: 1200,
    trackPoints: [{ lat: 1, lon: 2, ts: 100 }], rawGPSFixes: [], recordingEvents: [],
  };
  it("saves points durably and queues the original owner without any bearer token or network response", async () => {
    const { save } = saveFixture();
    expect(await save(hike)).toBe(hike.activityId);
    const stored = JSON.parse(disk.get("summitready_explore_hikes_user_A")!);
    expect(stored[0].trackPoints).toEqual(hike.trackPoints);
    expect((await readOutbox("user_A"))[0].ownerUserId).toBe("user_A");
    expect(await readOutbox("user_B")).toEqual([]);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("does not create a duplicate on a repeated local save", async () => {
    const { save } = saveFixture();
    await save(hike); await save(hike);
    expect(JSON.parse(disk.get("summitready_explore_hikes_user_A")!)).toHaveLength(1);
    expect((await readOutbox("user_A")).filter(item => item.kind === "private-hike")).toHaveLength(1);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("does not advertise success or enqueue a backup when local storage fails", async () => {
    const { save, storage, items } = saveFixture();
    storage.setItem.mockRejectedValue(Error("synthetic disk full"));
    await expect(save(hike)).rejects.toThrow("synthetic disk full");
    expect(items.current).toEqual([]);
    expect(await readOutbox("user_A")).toEqual([]);
  });
  it("refuses the old account's save before writing anything after an identity switch", async () => {
    const { save, storage, owner } = saveFixture();
    owner.current = "user_B";
    await expect(save(hike)).rejects.toThrow("Your account changed");
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(await readOutbox("user_A")).toEqual([]);
  });
  it("refuses a free hike start if the recovery checkpoint cannot be written", async () => {
    const alert = vi.fn(), setStatus = vi.fn();
    const scope = {
      statusRef: { current: "idle" }, personalRoute: { ready: true },
      canonicalRouteIntent: false, routeName: "", localActivityTitle: () => "Offline fixture",
      setRouteName: vi.fn(), setNameLocked: vi.fn(), setNameError: vi.fn(),
      Haptics: { impactAsync: vi.fn(), ImpactFeedbackStyle: { Medium: "medium" } },
      setStatus, trackStartMsRef: { current: 0 }, recordingEvents: { current: [] },
      totalPausedMsRef: { current: 0 }, saveActiveSession: async () => false,
      Alert: { alert },
    };
    const start = callback("../app/hike-tracking.tsx", "startTrackingImpl", scope);
    await start();
    expect(alert).toHaveBeenCalledWith("Cannot start safely", expect.any(String));
    expect(scope.statusRef.current).toBe("idle");
    expect(fetch).not.toHaveBeenCalled();
  });
  it.each(["android", "ios"])("starts the actual %s GPS task and watcher after a durable checkpoint without maps, tokens or route requests", async platform => {
    const order: string[] = [];
    const scope = {
      statusRef: { current: "idle" }, personalRoute: { ready: true },
      canonicalRouteIntent: false, routeName: "", localActivityTitle: () => "Offline fixture",
      setRouteName: vi.fn(), setNameLocked: vi.fn(), setNameError: vi.fn(),
      Haptics: { impactAsync: vi.fn(), ImpactFeedbackStyle: { Medium: "medium" } },
      setStatus: vi.fn(), trackStartMsRef: { current: 0 }, recordingEvents: { current: [] },
      totalPausedMsRef: { current: 0 }, saveActiveSession: async () => { order.push("checkpoint"); return true; },
      Alert: { alert: vi.fn() }, timerRef: { current: null }, setInterval: vi.fn(() => 1),
      setElapsedSecs: vi.fn(), stageSnapshotRef: { current: null }, initialPosRef: { current: null },
      Platform: { OS: platform }, setPermDenied: vi.fn(), requestBackgroundLocation: async () => ({ granted: true }),
      backgroundAllowedRef: { current: false }, hillMeta: {}, HIKE_LOCATION_TASK: "fixture-gps-task",
      LOCATION_UPDATES_CONFIG: {}, locationSubRef: { current: null },
      Location: {
        getForegroundPermissionsAsync: async () => ({ status: "granted" }),
        hasStartedLocationUpdatesAsync: async () => false,
        startLocationUpdatesAsync: vi.fn(async () => { order.push("background"); }),
        watchPositionAsync: vi.fn(async () => { order.push("foreground"); return { remove: vi.fn() }; }),
        Accuracy: { High: "high" },
      },
    };
    await callback("../app/hike-tracking.tsx", "startTrackingImpl", scope)();
    expect(order).toEqual(["checkpoint", "background", "foreground"]);
    expect(scope.statusRef.current).toBe("tracking");
    expect(fetch).not.toHaveBeenCalled();
  });
  it("forces free-only access in local mode even when a paid subscription context exists", () => {
    const access = callback("../lib/revenuecat.tsx", "useRecordingMembership", {
      Context: {}, useContext: () => ({ access: accessFromEntitlements(["pro"]) }),
      useLocalRecording: () => ({ owner: "user_A" }), accessFromEntitlements,
    })().access;
    expect(access.training).toBe(false);
    expect(access.fullExpeditions).toBe(false);
  });
});
